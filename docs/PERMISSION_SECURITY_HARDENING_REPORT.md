# Permission Security Hardening — fail-closed permission engine

**Date:** 2026-12-01.
**Approval:** "SEFAY — Permission Security Hardening. Approved – Proceed with Security Fix."
**Scope:** isolated dev/test only. Nothing was applied to sefay_test, staging or production. No real Meta, no real payment, no external cost. The financial engine and the wash files are untouched, P2 is not extended, and phase D is not started.
**Closes:** `docs/SECURITY_FINDING_PERMISSION_OVERRIDE_READ.md`.

## 1. Fail-open paths found (root-cause audit)

Audited every decision path of `PermissionsService` and the data it reads:
- `hasPermission` (legacy, PermissionGuard);
- `hasPermissionForUser` (hybrid);
- `getRolePermissions` / `getResolutionDetail` (admin);
- `resolveForUsers` (P1 batch);
- `resolveUserPermission` (shared by the Guard, booking, WhatsApp billing, the scanner and the notification single path);
- direct callers: price resolution and MRP.

| # | Where | Failure treated as… | Effect | Direction |
|---|---|---|---|---|
| F1 | `fetchUserOverrides` | error / no data → `[]` | User **DENY** ignored, so the role grant comes back. Cached 10 min. | **Over-grant** (the reported finding) |
| F2 | `fetchTenantOverrides` | error → `[]` | Tenant revocation (`tenant_role_permissions.is_granted=false`) ignored. Cached in the role key **and** in the merged user key. | **Over-grant** (legacy and hybrid) |
| F3 | `lookupSystemRoleId` / `lookupRoleId` | error → `null` → global keys | Same as F2, by skipping the tenant layer. | **Over-grant** |
| F3b | Same lookups, response `{data:null, error:null}` (`maybeSingle`) | "role has no row" | Same as F3 **if** such a response could come back for an existing row. | **Not changed, documented residual** (§10) |
| F4 | `safeHasPermissionForUser` | **any** hybrid error → `null` → `combinePermissionDecision` falls back to legacy | With `ENFORCE_HYBRID_PERMISSIONS=true`, legacy (which never reads user overrides) decided. Every user DENY was ignored whenever the hybrid read failed. | **Over-grant** (enforced mode) |
| F5 | `fetchUserRoleNames` | error → `[]` | Fewer roles. The **technical DENY was cached 10 min** in the merged user key. | Wrong deny, cached |
| F6 | `fetchGlobalGrants` | error → `[]` | Empty role set, **cached 10 min**. | Wrong deny, cached |
| F7 | `fetchAllTenantPermissionKeys` (owner listing) | error → `[]` | `getRolePermissions('owner')` cached as empty. | Wrong deny, cached |
| F8 | Every read | **rejected** promise (socket reset / driver throw) | Unhandled: a raw 500, not distinguishable from a bug. | Blocked, but wrong code |
| F9 | Every list read | `data` not an array (partial / invalid payload) with no error | Treated as "no rows" (F1–F7). | As above |
| C1 | `invalidateRole(role, tenant)` | Cleared only `permissions:tenant:T:role:R` | The merged user caches `permissions:user:*:tenant:T` kept the old grants. In enforced hybrid mode a **tenant role revocation stayed allowed up to 10 min**. Not a read failure, but a stale ALLOW (§3 asked to verify invalidation). | **Over-grant**, cache |

**Audited and not fail-open:**
- **Membership / user status (`users`).** The single path never reads `users`: identity comes from the verified JWT. A failure there cannot change a decision. The batch path reads it strictly.
- **Redis.** `get` errors return `null`, so the decision is recomputed from the DB (correct). `set` errors are swallowed, so there is simply no cache entry (correct).
- **MRP.** Calls `hasPermission` and therefore inherits the fix.

## 2. Fix (no new engine, no rule changes)

**File:** `src/core/permissions/permissions.service.ts`.

- **New error.** `PermissionUnavailableError extends ServiceUnavailableException`, exported with `isPermissionUnavailable`. The client body is generic: `{code:'PERMISSION_CHECK_UNAVAILABLE', message:'Permission check is temporarily unavailable. Please retry.'}`. The table name and driver message go to a **warn** log only, never the user's permission data.
- **Every read is strict, for every path.**
  - The optional `strict` flag from P1 is removed, and each read throws on error.
  - List reads also throw on a non-array `data` (F9).
  - `maybeSingle` reads throw on a payload without a string `id`.
  - `settle()` turns a rejected promise into a read error (F8).
- **"No role row" (F3b) is deliberately left as before.**
  - A first version made a missing role row fail closed whenever the role had global grants, or was held through `user_roles`.
  - The full regression proved this unsafe as a general rule: existing unit tests (`customers-permissions.spec.ts`, 7 cases) legitimately model an empty `roles` table, and those users received 503.
  - Without proof that production `roles` always contains every role, the rule risks 503s for valid users. It was **removed**; the old tests were not touched.
  - A role lookup that ERRORS, or returns an invalid payload (an object without an id), still fails closed.
- **Enforced hybrid fails closed (F4).** In `permission-resolution.util.ts`, `safeHasPermissionForUser` re-throws when `ENFORCE_HYBRID_PERMISSIONS=true`. In shadow mode legacy stays authoritative, as before, and is itself strict now.
- **Invalidation (C1).** `invalidateRole(role, tenant)` also clears `permissions:user:*:tenant:<tenant>` (Redis `SCAN MATCH`, via the existing `delByPrefix`). It only touches that tenant's keys.
- **Unchanged:**
  - `permission-decision.ts`;
  - precedence (role union → user GRANT/DENY, DENY last);
  - owner force-true;
  - the superadmin and QA bypasses;
  - legacy vs hybrid selection;
  - cache keys and TTL;
  - the JWT, Guards and decorators;
  - API routes and DTOs;
  - every write method.

## 3. Read-failure policy

| Situation | Decision | HTTP |
|---|---|---|
| Read OK, no rows (no overrides, no tenant rows) | Normal decision | 200 / 403 |
| Read failed (error, timeout, connection reset, partial or invalid payload, missing row that must exist) | **No decision.** `PermissionUnavailableError`. | **503** + generic body |
| Real deny | Unchanged | 403 |
| Shadow mode, hybrid failed, legacy OK | Legacy (authoritative in shadow) | 200 / 403 |
| Enforced hybrid, hybrid failed | **503** (previously: legacy, F4) | 503 |

- **The session is never touched.** 503 is not 401, so the web client's logout-on-401 never fires.
- **The operation never runs** in either the deny or the unavailable case.
- **Retries:** the client may retry. The notification single path turns the throw into `retry` (orchestrator `catch → status 'retry'`). The P2 batch path releases with `permission_unresolved`.
- **Price override.** `PriceResolutionService.resolvePrice` does not catch the error, so the whole price resolution fails with 503 and **no override is applied**. The financial engine was not modified.

## 4. Cache safety

- **No ALLOW, and no DENY, from a failed read is ever cached.** Every `cache.set` runs after all of its reads succeeded, and a failed read throws before it.
  - Verified: 0 wrong cache entries over 3,510 faulted calls, compared entry-by-entry with a healthy engine.
  - The first call after recovery always returns the real answer: 0 mismatches.
- **No technical deny lingers.** Before, F5–F7 cached it for 10 min. Now the cache stays empty and recovery is immediate.
- **Normal cache performance is unchanged.**
  - The healthy path issues exactly the same reads as before: no new query or round trip.
  - Warm-cache hits are unchanged.
  - During a full DB outage, shadow mode keeps serving from the warm cache.
  - Enforced hybrid returns 503 during an outage, because `user_roles` is read on every call, as before. This is a deliberate availability trade-off.
- **Freshness.** Paths that need fresh data (P2 notifications) use `resolveForUsers(fresh)`, which neither reads nor writes the cache. The single path keeps its cache and invalidation semantics.
- **Invalidation coverage (verified in code):**
  - user overrides: `setOverride` / `removeOverride` / `resetAllOverrides` → user key;
  - role and primary-role changes: `users.service` ×3 → user key;
  - tenant role permission changes: `access-control.service` ×4 → role key **+ now every user key of the tenant** (C1).
  - **Residual risk:** `RedisCacheService.del` is best-effort. If Redis rejects a `del`, the old entry lives up to its 10-min TTL. This is pre-existing and unchanged, since a cache rebuild needs approval.
- **Deploy plan for wrong ALLOWs cached before the fix.** Entries live at most 600 s (TTL, no refresh on read). On deploy:
  1. Deploy the new code.
  2. Immediately run a one-off flush of the permission namespace, from the API host against the same Redis:
     - `redis-cli --scan --pattern 'permissions:*' | xargs -r redis-cli del`
     - or call `RedisCacheService.delByPrefix('permissions:')` once.
  3. If the flush cannot be run, wait 10 min: every entry written by the old code is gone by then.

  The flush only costs one cold recompute per (role, tenant) and per user.

## 5. Tests actually run

**New spec:** `src/core/permissions/__tests__/permissions-hardening.integration.spec.ts`, 34/34 on an isolated throw-away DB.

**Fixtures:**
- **Keys:** a revoked cashier key, a normal cashier key, a manager key with a user DENY, a custom-role-only key, and `invoice.price_override` with a DENY.
- **Users:** cashier, cashier without `user_roles`, manager with DENYs, worker+custom `Host`, owner, a user with a GRANT override, inactive, soft-deleted, and a tenant-B user whose same-named custom `Host` role grants the key revoked in A.

**Results:**

| Area | Result |
|---|---|
| Healthy differential: baseline (pre-fix) == fixed single == P1 batch | **0 mismatches**, 80 + 80 checks (legacy and enforced hybrid, cold + warm cache, all keys) |
| **Fault matrix:** 8 targets × 5 modes × 2 permission modes × 9 users × 5 keys = 3,600 combinations; the 90 `roles/partial` ones are excluded as a valid "no row" (residual below) | **3,510 calls.** Over-grants after the fix: **0**. Baseline (pre-fix) over-grants in the same matrix: **65**. Unavailable (503): 1,970. Answered with the exact truth: 1,540 (the failed table was not needed). Wrong cache entries: **0**. Recovery mismatches: **0**. |
| `roles` lookup answering `{data:null,error:null}` | **Documented residual.** The legacy path still takes the global grants: the revoked key is ALLOWED, as before the fix. A dedicated test records it. |
| Reported finding | Enforced hybrid DENY + override read failure → 503. After recovery → DENY. The baseline in the same scenario: ALLOW, then a cached ALLOW. |
| Tenant revocation + `tenant_role_permissions` / `roles` failure (legacy and hybrid) | 503 (baseline: ALLOW) |
| Custom role + role lookup timeout | 503. After recovery: the correct ALLOW. |
| Cache: no technical DENY persisted | The cache stays empty during the failure; the first call after recovery is correct. |
| Revocation during processing: tenant revokes a role key while user sets are cached | Fixed → DENY on the next call (baseline still ALLOW). Tenant B keys untouched. |
| Override DENY + invalidation, and back | Correct both ways |
| Guard | Real deny 403; failure **503** with a generic body (no table name); never 401. Shadow-mode legacy failure → 503. |
| Price override | Healthy DENY → `rejected / permission_denied`. Read failure → throws `PermissionUnavailableError`, so no override applied. |
| Booking / WhatsApp billing / scanner / notification single path | All go through `resolveUserPermission`; partial response → throws, never `true` |
| Users read failure, inactive and deleted users | Single path identical to baseline (it never reads `users`). Batch → `unresolved`. |
| Tenant isolation | B's same-named role never leaks into A in any failure mode |
| No escalation | A forged JWT `roles` list (`+owner`) gains nothing under any table × mode |

**Fault matrix details:**
- **Targets:** each of `user_permissions_override`, `user_roles`, `role_permissions`, `tenant_role_permissions`, `roles`, `permissions` and `users`, plus a full DB outage.
- **Modes:** error, partial (null payload), invalid payload, timeout (25 ms then statement-timeout error), and connection reset (rejected promise).
- **Baseline over-grants by source** (65 in total):
  - `tenant_role_permissions` (error / partial / timeout);
  - `roles` (error / invalid / timeout);
  - `user_permissions_override` and `user_roles` (several modes, enforced hybrid).

**Changes to older tests:** no expectation was weakened.
- **P2 spec, "FINDING" case.** It asserted the **pre-fix** behaviour on purpose, and the finding report specified that the fix must flip its assertions 3 and 4. It now asserts `throws PermissionUnavailableError` and `false` after recovery.
- **Unified notifications spec (`notification-orchestrator.integration.spec.ts`).** Its fake Redis cache lacked `delByPrefix`, which the real `RedisCacheService` already has and `invalidateRole` now calls. Only that method was added to the fake; no assertion changed. The test (tenant revocation after the event, before the send) passes.

**Regression caught and corrected:** the first full run failed 7 cases in `customers-permissions.spec.ts` (unit) and 1 in the unified notifications spec. The customers failures came from the over-broad "no role row" rule (see §2). The rule was removed, not the tests.

## 6. Differential before / after

- **Healthy DB:** identical decisions (baseline == fixed == batch).
- **Under failure:** every intended difference is in the safe direction.

| Situation | Before | After |
|---|---|---|
| Override, tenant-revocation or role read failed | ALLOW possible, then cached 10 min | 503, nothing cached |
| Role lookup errored or returned an invalid payload | ALLOW possible (tenant layer skipped) | 503 |
| Role lookup answered `{data:null,error:null}` | Global grants | **Unchanged** (residual) |
| Enforced hybrid, hybrid read failed | Legacy decides (user DENY ignored) | 503 |
| `user_roles` / `role_permissions` / `permissions` read failed | DENY cached 10 min | 503, nothing cached; correct immediately after recovery |
| Connection reset during a read | Raw 500 | 503 |
| Tenant role revocation, users cached | Merged user cache stale up to 10 min | Cleared at once |

There is no case where the fixed engine grants something the baseline denies.

## 7. Performance impact

- **Healthy path:** no extra query. The same reads run in the same order. The added checks are in-memory (`Array.isArray`, the id type check, one comparison).
- **`invalidateRole`:** adds one Redis `SCAN MATCH permissions:user:*:tenant:<t>`. It only runs on admin role-permission edits (rare), and it is O(number of permission keys in Redis).
- **P1/P2 batch paths:** unchanged logic. See the regression numbers in §9.

## 8. P2 final safety review (P2 scope unchanged)

**Lock order:**
- **Delivery transaction:**
  1. Revision rows (`scope_id` order: global, then tenant) `FOR SHARE`.
  2. Dispatch rows `FOR UPDATE ORDER BY id`.
  3. `users` read (no lock).
  4. `INSERT notifications`, whose FK takes `KEY SHARE` on `users`.
- **Permission writes:** the row of the written table first, then the AFTER trigger updates the revision row(s).

**Measured on an isolated DB with independent connections** (scratch script `lockreview.js`):

| Concurrent writer during a delivery | Result |
|---|---|
| Soft-delete (`deleted_at`) of the recipient | Both commit; the writer waits for the delivery |
| Deactivation (`is_active`) | Both commit |
| DENY override insert | Both commit |
| Global `role_permissions` change | Both commit |
| **Hard `DELETE FROM users` of the recipient** (admin SQL only; the app soft-deletes) | Postgres reports a **deadlock (40P01)** after `deadlock_timeout` and aborts the **delivery**; the delete commits. The rows stay claimed and are retried after the lease; the user is gone, so they end `skipped`. No wrong or duplicate delivery, no hang. |
| Two tenant moves in opposite directions | Both commit |

The hard-delete deadlock is documented, not changed (it would be a P2 change). One possible mitigation for a separate approval: take `KEY SHARE` on the recipients before the revision lock.

**Other checks:**
- **No locks during external provider calls.** The batch path is in_app only and calls no provider. WhatsApp and Web Push keep the single path. Revision locks live only inside one deliver statement-transaction.
- **Fencing token.** Deliver, renew and release all require `claim_token = p_token AND lease_until > now()`, and the delivered rows are locked `FOR UPDATE` in the same transaction, so the reaper cannot take them mid-delivery. Covered by the P2 tests (re-run in §9).
- **ON/OFF during processing.** Covered by P2 §6 (re-run): no loss, no duplicate.
- **Coverage of permission-change sources.**
  - Triggers cover `user_roles`, `roles`, `role_permissions`, `permissions`, `tenant_role_permissions` and `user_permissions_override` (row and TRUNCATE).
  - On `users`, they fire on INSERT / DELETE / UPDATE OF `tenant_id`, `role`, `is_active`, `deleted_at`, `branch_id`.
  - Every app write path to these tables goes through PostgREST (`supabase.from(...).insert/update/delete`, checked in `users.*`, `access-control.*` and `permissions.service`), so the triggers fire.
  - No app code sets `session_replication_role` or disables these triggers. The only `DISABLE TRIGGER` in the codebase is an unrelated scanner migration, 173.
- **Limits of the guarantee (not absolute).** A DBA session that sets `session_replication_role = replica`, disables the triggers, uses logical replication apply, or restores data with triggers off bypasses the revision. Delivery decisions are then only as fresh as the next revision bump. Administrative changes of that kind must be followed by a manual `SELECT fn_notify__perm_bump(NULL)` (owner-only function).
- **Migration number 357** (read-only check of `C:\sefay-wp-a`, no file modified):
  - No 357 anywhere: not in `api/src/database/migrations[_pending]`, `api-baseline`, or any `wt/*` worktree. **No conflict.**
  - **Separate observation (outside scope, not changed):** `wt/feat-inventory/migrations_pending` has its own `350_purchase_returns`, `351_item_bundles` and `352_bundle_sales_return`. These collide with `C:\Fp`'s `350_whatsapp_*`, `351_whatsapp_*` and `352_whatsapp_*`, and need renumbering at merge time.
  - `wt/feat-integration` uses 360–364. No conflict with 357.

## 9. Regression

Final run after all corrections. Every suite runs on its own throw-away DB.

| Suite | Result |
|---|---|
| Hardening (new) | **34/34** |
| Permissions batch P1 (differential vs baseline) | **25/25** |
| Notification batch P2 | **29/29** (FINDING now `throws:PermissionUnavailableError` / `false`) |
| Unified notifications | **59/59** |
| WhatsApp B (financial) | **46/46** |
| WhatsApp C (messaging) | **41/41** |
| Booking engine | **45/45** |
| Booking API compat | **9/9** |
| **Unit (all)** | **1268/1268**, 117 suites |
| `tsc --noEmit` | Clean |
| ESLint on new/changed files | Clean: `permissions.service.ts`, `permission-resolution.util.ts`, the hardening spec, the P2 spec. The unified-notifications spec has only pre-existing findings, none on the changed lines. |

**Notes on scope and baseline:**
- **Booking:** 45 + 9 = 54, the same as the P2 baseline.
- **Permissions and Guards** are inside the unit run: `permissions.service.spec`, `permission.guard.spec`, `customers-permissions.spec` and others.
- **Tenant isolation:** `tenant.guard.spec` is in the unit run, plus the isolation tests in the hardening and P1 specs.
- **Scanner** (`adapter-lifecycle`) is a unit-config spec, so it is included in the unit run.

**Compared with the baseline:** the first full run failed **8** tests (7 customers unit cases + 1 unified notifications), all caused by this work. They were corrected in the code (customers) and the fake cache (notifications), without changing any expectation. The final run has **0** failures.

## 10. Remaining risks

- **Availability.** A flaky permission table now returns 503 instead of a guess. In enforced hybrid mode, a full DB outage returns 503 even with a warm cache, because `user_roles` is always read. Intended; monitor the `PermissionsService.readFailure` warn logs and 503 rates.
- **Best-effort cache invalidation.** A failed Redis `del` leaves an entry up to 10 min. Pre-existing; fixing it means changing the cache design, which needs approval.
- **Stateless JWT.** A deactivated or soft-deleted user keeps the JWT's roles on the single path until the token expires. This is pre-existing design (the single path never reads `users`), not a read failure. Out of scope.
- **F3b residual.** A role lookup that answers "no row" without an error is trusted, as before.
  - **Why it can't be told apart:** PostgREST/supabase-js only return that for a really absent row; a truncated body is a parse error, which fails closed.
  - **Hardening option, for approval:** verify in production that `roles` has a row for every role in `role_permissions` and every `users.role`, then enable the "missing row = 503" rule.
- **Trigger bypass** by admin sessions (§8). Documented, not absolute.
- **Hard-delete deadlock** in P2 delivery (§8): safe outcome, documented.
- **Migration numbers 350–352** collide with the wp-a `feat-inventory` worktree (§8).
- **Measurements are local** (Docker Postgres + shim). There are no production-scale numbers.

## 11. Files

| File | Change |
|---|---|
| `src/core/permissions/permissions.service.ts` | Modified: strict reads, `PermissionUnavailableError`, `settle`, `strictMaybeId`, `invalidateRole` clears tenant user caches |
| `src/core/permissions/permission-resolution.util.ts` | Modified: enforced hybrid re-throws |
| `src/core/permissions/__tests__/permissions-hardening.integration.spec.ts` | New (33 tests) |
| `src/core/notification/__tests__/notification-batch.integration.spec.ts` | "FINDING" case flipped to the fixed behaviour, as the finding report specified |
| `src/core/notification/__tests__/notification-orchestrator.integration.spec.ts` | `delByPrefix` added to its fake cache (no assertion changed) |
| `docs/PERMISSION_SECURITY_HARDENING_REPORT.md` | New (this report) |
| `docs/SECURITY_FINDING_PERMISSION_OVERRIDE_READ.md` | Status set to fixed |
| `STATUS.md` | New entry |

- **No migrations.** No schema, API, DTO or JWT change.
- **Not modified:** the `__tests__/baseline/` frozen copies (kept as the pre-fix reference), `permission-decision.ts`, financial code, and wash files.
