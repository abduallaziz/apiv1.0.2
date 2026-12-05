# SEFAY — Permission Security Final Closure

Date: 2026-12-01. Environment: isolated dev/test only. Each integration suite ran on its own throw-away local Postgres, on loopback.

No production, staging, real Meta, real payment or external cost. No change to the financial engine, the wash files or the inventory files. No new migration. P2 was not expanded.

## 1. Summary

| # | Item | Result |
|---|---|---|
| 1 | Missing role record | **No vulnerability.** Database constraints make "no role row" a correct answer. Decision: keep the current behaviour. No code change. |
| 2 | Cache races | **Real vulnerability, proven.** Fixed with cache keys fenced by the existing P2 permission revision. |
| 3 | Deployment cache safety | Solved by the same fix: a new `permissions:v2` key namespace. Plan in §6. |
| 4 | Migration conflicts 350–352 | Documented, with a renumbering plan (§7). No inventory file touched. |
| 5 | Deadlock 40P01 | Real deadlock reproduced. It was already safe, but slow and without a retry limit. A small fix now releases the rows at once with the normal backoff and `max_attempts`. |
| 6 | Regression | Everything green (§9). |

## 2. Final decision: missing role record

**Where roles come from:**
- `users.role` is TEXT with a CHECK constraint. It only allows system role names.
- `user_roles.role_id` references `roles(id)` with `ON DELETE RESTRICT`.
- `role_permissions.role` is TEXT. These are the global grants, and they exist only for system roles.
- `tenant_role_permissions.role_id` references `roles(id)` with no cascade, so it is RESTRICT too (migration 064).
- The system roles are seeded once in migration 059.

**Proven on a real database (`permissions-cache-race` spec):**
- **A system role row cannot be deleted while any tenant layer references it.** The delete fails with 23503. So "role row missing" and "tenant revocations exist" cannot both be true at the same time.
  - When the role lookup succeeds and returns no row, the tenant layer is empty.
  - In that case, returning the global grants is exactly correct.
- **A custom role row cannot be deleted while a user still holds it.** This also fails with 23503.
- **The app's own delete flow is safe.** It removes the overrides first, then the row. After that, the role grants nothing: allowed before, denied after.

**Single, batch and hybrid paths:** all three use the same `resolveGrantedKeys` and `lookupRoleId`, so the behaviour is identical.

**Decision:** keep the current behaviour. The "no row" answer is legitimate, and the earlier F3b residual is closed by the database constraints.

Last round showed a fail-closed rule here breaks legitimate cases: 7 customer tests failed and were reverted. No production data review is needed.

**Observation, not changed** (it would need a change to the role structure): a tenant can create a custom role named like a system role, for example `cashier`.
- Name lookup resolves to the system role.
- This is not a hidden over-grant: the admin screen (`getResolutionDetail`) shows the same thing the guard enforces.
- Reserving system names for custom roles needs your separate approval.

## 3. Cache races: the proven vulnerability

**Test file:** `src/core/permissions/__tests__/permissions-cache-race.integration.spec.ts` (new, 15 tests). The race is forced deterministically, exactly as described in the brief:
1. Request A finishes reading the permission data and pauses **before** writing the cache.
2. The admin change commits.
3. The cache is invalidated.
4. A resumes and writes what it read.
5. Then a new request checks, on another server and on the same server.

The shared in-memory store has the semantics of `RedisCacheService`, where errors are swallowed.

**Before the fix (current code at the start of this round): 9 of 15 failed.** Each failure is a **stale ALLOW**, valid for up to 10 minutes:

| Scenario | Before the fix | After the fix |
|---|---|---|
| DENY override added during a check (2 servers) | ALLOW ❌ | DENY ✅ |
| Permission revoked from a system role (tenant layer), legacy role cache | ALLOW ❌ | DENY ✅ |
| Custom role edited (grant removed) | ALLOW ❌ | DENY ✅ |
| Membership removed (`user_roles` row deleted) | ALLOW ❌ | DENY ✅ |
| Redis down during invalidation, then Redis comes back with the old entry | ALLOW ❌ | DENY ✅ |
| Full guard decision after the race (enforced hybrid) | ALLOW ❌ | DENY ✅ |
| Batch path P1 (cached) after the race | ALLOW ❌ | DENY ✅ |
| ALLOW written by the old version (old key namespace) | used ❌ | ignored ✅ |
| Revision unreadable: answer from the DB, nothing cached | — | ✅ |

**User deactivation and soft delete:**
- The batch path reads `users` fresh on every call and is never cached. It returns `inactive` / `not_a_member` immediately (tested).
- The single path (guard) does not check `is_active`. That is an existing property of the auth layer: an access token stays valid for up to 15 minutes (`JWT_EXPIRES_IN`), and login checks `is_active`.
- This is unrelated to the permission cache, and changing it means a JWT/Guard change, which is outside this scope. See §10.

## 4. The fix: revision-fenced cache keys

**What it reuses:** the P2 permission revision (migration 357). It is not a parallel system.
- Triggers on `users`, `user_roles`, `roles`, `role_permissions`, `tenant_role_permissions`, `user_permissions_override` and `permissions` bump `notification_permission_revision`. The bump happens in the same transaction as the change.
- `fn_notify_perm_revision(tenant)` returns the token `global:tenant`.

**Change in `permissions.service.ts` only.** No engine change, and the decision rules are untouched.
- Every key the engine reads or writes has the form `permissions:v2:rev:<token>:...`.
- The token is read **before** any permission data. In `hasPermissionForUser` it is read before the held roles, because the cached set is derived from them.
- A request that read old data can therefore only write it under the old token. No request reads that token again once the change has committed. This holds on every server and every worker.
- A lost Redis delete (Redis down) can no longer bring back an old entry, because the database has already moved the token.
- If the token is unreadable, the cache is bypassed: the answer comes from the database and nothing is written. That is correct, just slower.
- `invalidateRole` and `invalidateUserPermissions` are kept unchanged. They still delete the pre-v2 keys, for instances still running the old version during deployment.

**Intended behaviour change: full DB outage**
- Before, shadow mode served a warm cache entry even during a full DB outage.
- Now the token cannot be read, so the entry cannot be proven current, and the answer is 503.
- This is safer, and has a small availability cost during a full outage (when most of the system is down anyway).
- The hardening test that asserted the old behaviour was updated to match, with an explanatory comment (§9).

## 5. Performance impact (actual measurement)

Warm guard check, 300 checks, local database:

| | DB round trips per check | ms per check |
|---|---|---|
| Before the fix | 1 (`user_roles`) | 2.36 |
| After the fix | 3 (+2 tiny revision reads by primary key) | 1.96 – 5.85 (two runs; noise from the local machine) |

- Redis traffic is unchanged.
- In the batch path (P1/P2) the token is read **once per call**, not per user, so the effect is negligible.
- Further reduction (optional, needs approval): share one token between the legacy and hybrid halves of the same request, which takes it from 3 round trips to 2.
- I deliberately did not cache the token in-process: that would reopen the race.

## 6. Deployment plan and old-cache invalidation (no deployment was performed)

**Hard precondition:** migration **357** is applied before the code.
- Without it, the token is unreadable and every check is correct but uncached. The result is a performance drop, not a vulnerability. A warning is logged (`PermissionsService.cacheFence`).

**Rolling deployment, old and new instances side by side:**
- New instances read and write only v2, which is fenced. They never read v1, so nothing the old version cached can affect them. There is no need to wait for the 10-minute TTL.
- Old instances keep their old behaviour until they are replaced. That is inherent to the old code.
- To limit their exposure, admin invalidations sent from new instances still delete the v1 keys.
- Recommendation: a short rollout window.
- At the end of the rollout, flush v1 once: `permissions:user:*`, `permissions:tenant:*`, `permissions:role:*` (SCAN + DEL). This is housekeeping, not security, for the new version.

**Server restart:** no impact. Keys are tied to the database revision, not to process state.

**Redis down during deployment:** no impact on correctness. The cache is bypassed, and the fence survives because it lives in the database.

**Safe rollback:**
- Roll back **only** to the hardening release, which is fail-closed. Never to an earlier one.
- Flush v1 right after the rollback, because the old version starts from a v1 cache that was not invalidated while the new version was running.
- **Honestly:** a rollback brings back the race vulnerability itself (it is old code), bounded by the 10-minute TTL. A rollback cannot be fully safe without this fix.

## 7. Migration conflicts 350–352 (documentation only)

| Number | `C:\Fp` (WhatsApp, `migrations_pending`) | `C:\sefay-wp-a\wt\feat-inventory` (`migrations_pending`) |
|---|---|---|
| 350 | `350_whatsapp_accounts_consents_catalog` | `350_purchase_returns` (+ rollback) |
| 351 | `351_whatsapp_messaging_engine` | `351_item_bundles` (+ rollback) |
| 352 | `352_whatsapp_permissions` | `352_bundle_sales_return` (+ rollback) |

**Facts:**
- Neither set has been applied to any shared database; both are still in `migrations_pending`.
- `migrate.ts` records applied migrations by **file name** in `schema_migrations` and applies them in alphabetical name order.
  - So identical numbers do not cause double execution.
  - They do interleave in order: 350_purchase, 350_whatsapp, 351_item, …
- From reading the files: the inventory set does not reference WhatsApp or notification objects, and the reverse is also true. There is no direct dependency.

**Plan** (needs separate approval and coordination with the inventory track):
1. Keep 347–357 as they are. They have more dependents (353–357 build on 350–352).
2. When the inventory track merges, renumber it to the first free numbers after the last pending one (currently **358–360**). Rename the rollback files the same way.
3. **Before any application:** check `schema_migrations` in each environment. If any inventory file was applied under its old name somewhere, record a name mapping instead of re-running it.
4. **Test on a fresh database:** apply everything in final order, then re-apply (idempotency).
5. **Test on a database that already has 347–357:** add 358–360 only, then re-apply.
6. Run the WhatsApp B/C, notification and inventory specs on both databases.

## 8. Deadlock 40P01 (hard user delete during delivery)

**Before:**
- A failed deliver was only logged.
- The rows stayed claimed until the lease expired (60 s default). The tick then returned them as `retry` immediately, with no backoff.
- That path does not check `max_attempts`, so a permanently failing row could retry forever.

**Fix:** a few lines in the existing catch of `notification-batch-dispatcher.service.ts`.
- The group is released immediately through the existing `fn_notify_batch_release`. That applies the backoff and moves the row to `failed` at `max_attempts`.
- It only touches rows still `sending` under the same token, so rows already delivered are untouched.
- If the release itself fails, the lease remains the fallback.
- There is no change to SQL or to the soft-delete policy.

**Real tests** (added to the P2 spec, no old test changed):
- **A real 40P01**, deterministic:
  - The deliver holds the revision row FOR SHARE.
  - An admin session deletes the recipient, and its trigger needs the revision row.
  - Result: `admin=committed first=batch_failed:40P01`.
  - All 3 rows were released at once; none is left `sending`.
  - The retry re-read the revision and re-decided permissions: 2 sent, the deleted user `skipped`.
  - No duplicates and nothing lost.
- **A deliver that always fails:** the row ends `failed` once `attempts = max_attempts`, and zero notifications are sent.

## 9. Actual test results (final run after all changes)

| Suite | Result |
|---|---|
| Permission cache races (new) | **15/15**. It was 9 failed / 6 passed before the fix. |
| Permission Security Hardening | **34/34**, after the intended change in §4 |
| P1 differential (baseline / single / batch) | **25/25** |
| P2 | **31/31** (29 old + 2 new deadlock tests) |
| Unified notifications | **59/59** |
| WhatsApp B | **46/46** |
| WhatsApp C | **41/41** |
| Booking engine + API compat | **45/45 + 9/9** |
| Unit (including Permissions/Guards and `tenant.guard`) | **1268/1268**, 117 suites |
| `tsc --noEmit` | Clean |
| ESLint on new and changed files | Clean. The remaining findings in `permissions.service.spec.ts` are pre-existing and unrelated to the changed lines. |

**Tenant isolation:** covered by the unit run (`tenant.guard.spec`) and by the isolation cases in the hardening and P1 specs.

**Old tests changed** (each is an intended change, not a hidden regression):
- **`permissions.service.spec.ts`, 2 tests:** they pinned the old key format.
  - The test fakes now get a revision `rpc`, and the expected key is v2.
  - What they check is unchanged: a tenant-scoped vs unscoped key, and a cache hit with no table read.
- **`permissions-hardening.integration.spec.ts`, the "warm cache during a full outage" test:** it now expects 503 instead of being served from the cache (§4).
  - The shim in that spec has no `rpc`, so its cases run without a cache.
  - The fenced cache is covered by the races spec.

## 10. Files

**Changed:**
- `src/core/permissions/permissions.service.ts`
- `src/core/notification/orchestrator/notification-batch-dispatcher.service.ts`

**New:**
- `src/core/permissions/__tests__/permissions-cache-race.integration.spec.ts`

**Tests changed:**
- `permissions.service.spec.ts` (2 tests)
- `permissions-hardening.integration.spec.ts` (1 test)
- `notification-batch.integration.spec.ts` (2 tests added)

**Migrations:** none new, none changed. The fix depends on the existing pending migration 357.

## 11. Remaining risks

| Risk | Status |
|---|---|
| Deactivated / deleted user holding a valid access token | Up to 15 minutes, a property of JWT/Auth. Fixing it means a Guard/JWT change, which needs approval. |
| Old instances during deployment | Old code, old behaviour. Limited by keeping the v1 deletes and by a short rollout. |
| Rollback | Brings the race back, by nature of the old code. |
| Revision fence | Does not cover changes made directly in an admin database session with triggers disabled. Same limit as P2. |
| Full DB outage | 503 instead of the warm cache, an intended availability cost. |
| Custom role named like a system role | Resolves to the system role. Consistent in the UI and enforcement. |

## 12. Conditions for production approval

1. Apply 357 before this code, after its own approval.
2. Approve the deployment and rollback plan in §6, including the v1 flush.
3. Approve the 350–352 renumbering plan in §7 separately.
4. Approve the decision on the remaining JWT risk (accept it, or a separate Guard/Auth phase).

## 13. Pending before Phase D

- Approval of this report.
- Moving the pending migrations (including 357) to their approved deployment.
- Merging and renumbering the inventory track.
- The optional performance item in §5.

---

## Addendum 2026-12-03 / 2026-12-05 — follow-up implemented
The JWT window (for routes that use the permission decision), the shared revision token (3 -> 2 round trips) and the reserved system role names (migration 361) were implemented after the owner's approval. Details, results and the new residual risks: `docs/PERMISSION_FINAL_CLOSURE_FOLLOWUP.md`. This report's own results (§9) are unchanged; a hardening expectation and several mock expectations were updated for these items and are listed there. Nothing was deployed.
