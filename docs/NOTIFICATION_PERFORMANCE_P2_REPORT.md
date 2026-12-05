# Notification Performance P2: batched in-app delivery

**Date:** 2026-12-01
**Status:** implemented and tested on throw-away local databases only, not applied to sefay_test, staging or production.
**Switch:** `NOTIFY_BATCH_DISPATCH_ENABLED`, OFF by default.
**Test spec:** `src/core/notification/__tests__/notification-batch.integration.spec.ts`

## 1. Final architecture

```
outbox notify.* ─► fn_notify_fanout (unchanged)
                     │
   in_app ◄──────────┴──────────► other channels (WhatsApp / Web Push / later SMS)
     │                               └─ existing single path, unchanged (begin/finish, unknown, money)
     ▼
 fn_notify_batch_claim   (lease + fencing token, per-tenant quota, one live batch per tenant — in SQL)
     ▼
 fn_notify_perm_revision (tenant token read BEFORE the decision)
     ▼
 PermissionsService.resolveForUsers(tenant, users, key, {freshness:'fresh'})   ← the only permission engine
     ▼
 fn_notify_batch_inapp_deliver (one transaction per ≤500 items)
     · revision row FOR SHARE + compare     · fencing: token + live lease, rows FOR UPDATE
     · membership / active / branch in SQL   · INSERT notifications ON CONFLICT DO NOTHING
     · each dispatch closed individually (sent / skipped + reason)
```

**How the batch path works:**

- **Permissions:**
  - The permission engine stays in TypeScript.
  - The SQL only compares the revision and checks membership (the same rule as the existing `fn_notify_member_state`).
  - No new permission cache is added.
- **Failure handling is fail-closed.** When the engine cannot decide, the rows go back to `retry` with no grant (`permission_unresolved`).
- **Locks are short.** No database lock is held between two statements, and nothing here calls an external provider. In-app is a database insert. WhatsApp and Web Push stay on their existing path.
- **Concurrency is bounded:**
  - `NOTIFY_BATCH_CONCURRENCY` sets the number of tenant groups each worker processes at once (default 4). This is the most connections it uses at the same time.
  - The other settings are `NOTIFY_BATCH_PER_TENANT` (500), `NOTIFY_BATCH_MAX_TENANTS` (16), `NOTIFY_BATCH_LEASE_SECONDS` (60), `NOTIFY_BATCH_DELIVER_CHUNK` (500) and `NOTIFY_BATCH_MAX_ROUNDS` (20).
- **When the switch is ON:**
  - `handleEvent` sends only the non-in_app dispatches inline, exactly as before.
  - `processTick` runs `tick`, then the batch drain, then the single path for every channel except in_app.

## 2. Files and migrations

| File | Change |
|---|---|
| `src/database/migrations_pending/357_notification_batch_dispatch.sql` | **New.** Revision table + triggers, claim/renew/release/deliver functions, 2 indexes, 3 columns, `fn_notify_tick` redefined with the **same signature** (no new overload), grants in the 354/355 style. |
| `src/core/notification/orchestrator/notification-batch-dispatcher.service.ts` | **New.** The batch dispatcher. |
| `orchestrator/notify.types.ts` | Added `NotifyBatchDb`, `ClaimedDispatch`, `BatchInAppItem`, `batchDispatchEnabled`. |
| `orchestrator/notify.repository.ts` | Added the batch RPC methods. |
| `orchestrator/channel-adapters.ts` | Added `inAppMessage()`: the same notification row for both paths. The single path's output is unchanged. |
| `orchestrator/notification-orchestrator.service.ts` | Optional batch wiring, used only when the switch is ON. |
| `notification.module.ts` | `NOTIFY_DB` / `NOTIFY_BATCH_DB` both use the same `NotifyRepository`, plus the dispatcher. |
| `__tests__/notification-batch.integration.spec.ts` | **New.** 29 tests: 21 functional/security tests and 8 measurement tests. |
| `docs/SECURITY_FINDING_PERMISSION_OVERRIDE_READ.md` | **New.** Standalone security report. |
| `migrations_pending/README.md`, `STATUS.md`, `DESIGN_NOTIFICATION_PERFORMANCE.md` §11 | Updated. |

**Not touched:**

- the old migrations, and the wash session's files;
- the WhatsApp engine, the financial engine, and the Guards/JWT;
- `PermissionsService` (P2 did not change it).

**Migration number 357:**

- Not used anywhere in `C:\Fp`, and no other session is running.
- `C:\sefay-wp-a` was not checked, under the rule that it must not be touched. Recorded as a risk in §9.

## 3. Permission Revision: the guarantee point and its limits

**Coverage.** The triggers cover every table the engine reads:

- `users`: tenant, role, active, deleted, branch
- `user_roles`
- `roles`: custom roles at tenant scope; system roles bump the global counter
- `role_permissions`, `permissions` (global)
- `tenant_role_permissions`
- `user_permissions_override`
- `TRUNCATE` on any of the above bumps the global counter

A test checks all 14 sources and that each bumps the correct scope (tenant or global, with no spill into another tenant).

**Guarantee point.**

- `fn_notify_batch_inapp_deliver` takes the revision rows (tenant + global) **FOR SHARE**, then compares.
- Each permission change takes the **same rows' lock** through its trigger, in the same transaction as the change.
- The result is two cases, both verified with independent connections:
  1. **A change not yet committed when delivery starts:** the delivery waits for it. After the commit, READ COMMITTED reads the latest version of the locked row, sees the new number, and returns `revision_changed` with nothing inserted. Measured: waited 632 ms with 1 waiter, then refused. The dispatcher then re-resolved and applied the DENY (`no_permission`).
  2. **A change that arrives while delivery is in progress:** the change waits until the delivery commits. That is a clean serial order: the notification was decided before the change.
- So comparing the number alone was not relied on under MVCC. The real guarantee comes from the **row lock**.

**Limits:**

1. Changes that bypass triggers are not covered: `session_replication_role=replica`, direct changes from outside the database, or `ALTER TABLE … DISABLE TRIGGER`.
2. A permission change waits for an in-flight delivery for the duration of one transaction (≤500 rows, milliseconds locally). This is the cost of the guarantee.
3. QA tenant / superadmin bypasses come from env and the role list, so they do not need the revision.
4. A permission change after the notification was inserted does not delete it. This matches the single path.
5. While the switch is OFF, the triggers still cost one counter update per permission change.

**Bounded re-resolution.** On `revision_changed` the chunk is re-resolved, up to 3 attempts. After that the rows are released to `retry` with `permission_revision_changed` and no grant. Tested.

## 4. Claim, ownership and fencing

**Claim and fencing:**

- `claim_token` is the fencing token: one per claim call.
- `lease_until` is the lease, and `claimed_by` names the worker.
- Delivery, renewal and release all require `claim_token = token AND lease_until > now() AND status='sending'`.
- The delivery holds `FOR UPDATE` on its rows. The reaper in `tick` uses `SKIP LOCKED`, so a row being delivered cannot be reaped mid-transaction.

**Tested:**

- Two workers claiming at the same moment never share a row or a tenant.
- **Lease expires mid-processing, the batch moves to another worker, then the old worker returns:**
  - The old worker's `renew` returns 0 and its `release` returns 0.
  - Its `deliver` returns `sent:0` with all 40 rows `lost`, both before and after the new worker finishes.
  - No duplicates.
- **Renewal** keeps ownership beyond the original lease.
- **Worker crash:**
  - A second worker can do nothing for that tenant while the dead worker's batch is live.
  - After the lease ends, `tick` returns the rows and the batch is delivered once.
  - 200 rows recovered in 2.18 s with a 2 s lease.
- **Invalid rows at claim time** become `expired` (the same rule as `begin`).

**Unknown states:**

- Web Push is not batched, so its unknown rule is unchanged: a stuck dispatch becomes `unknown` with `worker_lost` (tested).
- In-app has no unknown state: it is protected by the unique index.

**Money:** WhatsApp is not batched, and no wallet reservation is created or released in the batch path (`wa_messages` unchanged, tested).

## 5. Fairness between tenants

**Quota:** `p_per_tenant` rows per tenant per claim call, enforced in SQL.

**No monopolising:**

- A tenant with a live batch from any worker or server gets no second batch.
- This is enforced by `pg_try_advisory_xact_lock(tenant)` plus a live-lease check in a separate statement after the lock, so it sees a fresh snapshot.

**No starvation:**

- Tenants are ordered by their oldest due row, not by size.
- In the test, a large tenant with 5,000 rows one hour older than the rest got exactly 500 rows, and all 9 small tenants got their full share in **the same round**.

**Measured small-tenant delay:**

| Notifications | Current path | P2 |
|---|---|---|
| 10,000 | 49–54 s | 0.41 s |
| 50,000 | 417–641 s (p50) | 2.8 s (p50), 4.7 s max |

**Horizontal scaling:**

- Two workers handled 10,000 in 4.7 s, against 2.5 s for one.
- The reason: 80% of the load belongs to one tenant, and fairness allows only one live batch per tenant. The second worker cannot speed up that tenant, and only adds claim contention.
- **Scaling helps when the load is spread over several tenants, not for a single dominant tenant.** That is a deliberate consequence of the anti-monopoly rule. If more throughput per tenant is needed, the lever is `NOTIFY_BATCH_PER_TENANT`, not a looser rule.

## 6. Isolation and security (tested)

- **Tenant isolation:** another tenant's token or tenant id cannot touch the rows (`sent:0`).
- **No forged decision passes:**
  - recipient swapped → `in_app_is_staff_only`
  - foreign user with `allowed=true` → `not_an_active_member`
  - forged payload or key → `payload_mismatch`
  - all with zero notifications
- **Membership, active state and branch** are re-checked in SQL in the same delivery transaction.
- **Equivalence with the single path:** the same rows (owner, manager, cashier, worker, none, inactive, deleted, other branch, same branch, DENY, GRANT, custom role, another tenant's user) were processed by both paths in legacy mode and in hybrid mode. **Status and reason were identical** for every recipient.
- **Read failure** in the engine: 20/20 rows released for retry, zero notifications.
- **Privileges:** the new table is SELECT-only for `service_role`, and the internal functions (`fn_notify__perm_*`) are callable by nobody.

## 7. Test results (actual run, 2026-12-01)

| Suite | Result |
|---|---|
| P2 functional + concurrency + security (sections 1–6, including the finding reproduction) | 21/21 |
| P2 performance (section 7) | 8/8 (measurements, plus asserting every row completed with no duplicate at every size) |
| P1 differential | 25/25 (0 mismatches) |
| Unified notifications (now running with 357 applied) | 59/59 |
| WhatsApp B | 46/46 |
| WhatsApp C | 41/41 |
| Booking (engine + compat) | 54/54 |
| Full unit tests (permissions, Guards, roles, tenant isolation) | 1268/1268 |
| tsc | clean |
| lint on new and changed files | clean |

- No new failures, so there was nothing to compare against an isolated baseline.
- No old test was modified.
- The unified notifications spec now runs on 357, because its migration filter includes `35x_notification_*`. That confirms the redefined `fn_notify_tick` did not change the single path.

## 8. Performance comparison

**Setup:**

- One machine, local Postgres in Docker, a throw-away database.
- 80% of the rows belong to a large tenant (1,000 users) and 20% to 9 small tenants (50 users each).
- Cold permission cache, 4 lanes for the single path, and concurrency 4 for P2.
- **Baseline** = the single path with a frozen copy of the engine from before P1.
- **P1** = the single path with the current engine. P1 did not wire notifications, so its path is the same as Baseline.
- Fan-out is excluded, because it is the same SQL function in every path.

| Size | Path | Queries / notification | Total time | Throughput / s | P50 | P95 | P99 | Peak heap | Max connections |
|---|---|---|---|---|---|---|---|---|---|
| 100 | Baseline | 7.32 | 0.63 s | 159 | 339 ms | 605 ms | 628 ms | 1.0 MB | 4 |
| 100 | P1 | 7.36 | 0.59 s | 171 | 303 ms | 551 ms | 575 ms | 1.8 MB | 4 |
| 100 | **P2** | **0.94** | **0.12 s** | **833** | 53 ms | 101 ms | 106 ms | 0.2 MB | 3 |
| 1,000 | Baseline | 6.88 | 5.6 s | 178 | 2.6 s | 5.2 s | 5.5 s | 6.5 MB | 4 |
| 1,000 | P1 | 6.87 | 6.2 s | 160 | 3.1 s | 5.9 s | 6.2 s | 4.5 MB | 4 |
| 1,000 | **P2** | **0.133** | **0.40 s** | **2,488** | 166 ms | 324 ms | 324 ms | 2.1 MB | 3 |
| 5,000 | Baseline | 6.11 | 26.0 s | 193 | 12.6 s | 24.9 s | 25.8 s | 9.4 MB | 4 |
| 5,000 | P1 | 6.11 | 25.0 s | 200 | 13.4 s | 23.8 s | 24.7 s | 10.9 MB | 5 |
| 5,000 | **P2** | **0.049** | **1.28 s** | **3,894** | 0.58 s | 1.23 s | 1.23 s | 5.8 MB | 4 |
| 10,000 | Baseline | 5.95 | 54.6 s | 183 | 26.8 s | 52.1 s | 54.1 s | 12.1 MB | 5 |
| 10,000 | P1 | 5.95 | 59.2 s | 169 | 29.7 s | 56.4 s | 58.7 s | 10.9 MB | 5 |
| 10,000 | **P2** | **0.037** | **2.50 s** | **3,994** | 1.09 s | 2.32 s | 2.45 s | 7.5 MB | 5 |
| 50,000 (10 tenants) | Baseline | 5.83 | 462 s | 108 | 223 s | 439 s | 457 s | 5.8 MB | 5 |
| 50,000 (10 tenants) | P1 | 5.83 | 717 s | 70 | 270 s | 681 s | 709 s | 25.8 MB | 5 |
| 50,000 (10 tenants) | **P2** | **0.031** | **24.0 s** | **2,088** | 13.1 s | 22.8 s | 23.7 s | 54.5 MB | 4 |

**Simulated network latency** (a delay before every query, 1,000 notifications):

| Delay per query | P1 | P2 |
|---|---|---|
| 2 ms | 36.5 s (27/s) | 0.67 s (1,504/s) |
| 10 ms | 49.9 s (20/s) | 0.85 s (1,175/s) |

**Horizontal scaling and a worker crash** (10,000 notifications): two workers took 4.7 s with 8 connections. A run with a dead worker took 5.9 s, including a 2 s lease, with no duplicate. See §5 for why two workers did not speed this up.

**Locks:**

- Lock waiters in `pg_stat_activity` were 0 in every run.
- Sampling was every 25 ms, so a wait shorter than that may have been missed. "Zero" means none was observed, not none existed.
- In the dedicated concurrency test a real 632 ms wait was measured and recorded (§3).

**Measurement caveats:**

- **Baseline vs P1 at 50,000:** the gap (462 s vs 717 s) is not an engine difference. The path is identical, and query counts match exactly (5.83). It is the variability of a single machine over a 12-minute run. The reliable comparison is the query count.
- **Simulated latency** is a delay on the Node client side. It shows the effect of the number of round trips, but it is not a measurement of real Supabase.
- **Memory:** P2 peaks at 54 MB at 50,000, because claimed rows are kept as JSON during a round. It is bounded by `per_tenant × max_tenants` per round, not by the total.
- **Not measured reliably:** database CPU and load per query on real Supabase, the pool's behaviour under a real API load, and real network latency.

## 9. Remaining risks

1. **Fairness limits per-tenant throughput.** One live batch per tenant means a single large tenant does not speed up with more workers (§5). Tunable via `NOTIFY_BATCH_PER_TENANT`.
2. **Trigger cost.** Every permission change updates a counter row. Under very high concurrent role/user changes within the same tenant, they serialise on that row for milliseconds. Not measured at production scale.
3. **Changes that bypass triggers** are not covered (§3, limit 1).
4. **`fn_notify_batch_claim` cost** grows with the number of due rows across all tenants (grouping all due in_app rows), on the partial index. Fine at 50,000; not measured beyond that.
5. **Migration number 357** was not checked in `C:\sefay-wp-a` (no-touch rule). It must be checked when merging.
6. **The single-path security finding is still open.** See `docs/SECURITY_FINDING_PERMISSION_OVERRIDE_READ.md` (reproduced; separate approval).
7. **Wash binding** still waits for confirmation from the wash session (unchanged since 356).
8. **All measurements are local.** A staging measurement is needed before production, after approval.

## 10. Switching ON, OFF and rolling back

- **OFF (default):** behaviour is the same as before. The single path ignores claimed rows (they stay `sending`) until their lease ends, then `tick` returns them to the single path. The unique key prevents a second notification.
- **OFF with a batch in flight** (tested):
  - 15 rows had been delivered by their owner and 15 were still claimed when the switch went OFF.
  - The single path left them alone until the lease ended, then delivered them.
  - The old worker's later delivery: `sent:0`, no duplicates, and nothing lost or deleted.
- **ON** (tested): no in_app row goes through the single path, and the other channels stay on it.
- **Schema rollback:** documented at the end of migration 357.
