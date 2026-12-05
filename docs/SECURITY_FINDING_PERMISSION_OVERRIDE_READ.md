# Security finding: the single permission path fails open on read errors

**Status:** **fixed** on 2026-12-01 (isolated dev/test) by the approved Permission Security Hardening. See `docs/PERMISSION_SECURITY_HARDENING_REPORT.md`, which also lists further fail-open paths found by the audit (F4, C1, and the documented F3b residual). The text below is the original finding, kept as written.
**Found:** 2026-11-30 during Notification Performance P1.
**Reproduced:** 2026-12-01 by an automated test (§3). Actual output: `{"healthy":false,"singleOnFailure":true,"singleAfterRecovery":true,"batch":{"allowed":false,"reason":"unresolved"}}`.
**Severity (proposed):** medium. Exploiting it needs a partial database failure, not attacker input alone. Once it fires, though, it can grant a permission the business explicitly revoked, and the wrong decision is then cached for up to 10 minutes.

## 1. Cause

`PermissionsService` (`src/core/permissions/permissions.service.ts`), in the single-user path, turns a failed read into "no rows" in several places:

| Function | On error | Effect |
|---|---|---|
| `fetchUserOverrides(userId)` | `if (error \|\| !data) return []` | User **DENY** overrides are ignored, so a permission removed from this specific user is granted back by their role. |
| `fetchTenantOverrides(roleId, tenantId)` (non-strict) | returns `[]` | `tenant_role_permissions.is_granted=false` (the tenant revoked a key from a role) is ignored, so the global grant comes back. |
| `lookupRoleId` / `lookupSystemRoleId` (non-strict) | returns `null` | `resolveGrantedKeys` returns the **global** keys, which also ignores the tenant's revocations. |
| `fetchUserRoleNames`, `fetchGlobalGrants` | returns `[]` | Fails in the **deny** direction (fewer grants). Safe, so not part of this finding. |

Two things make it worse:

- **The wrong result is cached.**
  - `getGrantedSetForUser` caches the merged set under `permissions:user:*` for `PERMISSIONS_TTL = 600` s.
  - `resolveGrantedKeys` caches its result under the role cache for the same TTL.
  - So a single transient read error keeps the over-grant alive for up to 10 minutes after the database has recovered, unless invalidation runs.
- **The error is invisible.** Nothing is logged at warn level, so the over-grant cannot be detected.

## 2. Scope of impact

Every caller of the single path is affected:

- **`PermissionGuard`** (`permission.guard.ts`): every `@RequirePermission` HTTP route. It goes through `resolveUserPermission`.
  - The legacy (default) mode reads only the role grant set, so it is affected by the tenant-revocation rows of §1. User overrides are not enforced in legacy mode at all.
  - The hybrid mode (`ENFORCE_HYBRID_PERMISSIONS=true`) is affected by all three rows.
- **`resolveUserPermission` callers outside the Guard:**
  - `booking.service.ts`
  - `whatsapp-billing.service.ts` (money-adjacent: WhatsApp spend actions)
  - `scanner/actions/action-executor.service.ts`
  - the notification single path (`recipient-authorizer.ts`)
- **`price-resolution.service.ts`:** calls `hasPermissionForUser(…, 'invoice.price_override')` directly. This is money-relevant: a revoked price-override permission can come back.

**Trigger conditions:** a PostgREST/DB error on the specific table read is enough. Examples:

- statement timeout under load;
- connection reset;
- RLS or grant misconfiguration after a migration;
- the table temporarily missing during a deploy.

An external attacker cannot trigger it directly. An insider who knows a revoked key could take advantage during a degradation window.

**Not affected:** the batch path `resolveForUsers` (P1). Every read there is strict, and any failure gives `unresolved`, which means deny. The P2 notification batch path releases those rows for retry and never grants them. The unsafe behaviour was **not** carried into the batch path.

## 3. Reproduction

Automated test: `src/core/notification/__tests__/notification-batch.integration.spec.ts`, case "FINDING (separate task, NOT fixed in P2)…". It runs on an isolated DB with `ENFORCE_HYBRID_PERMISSIONS=true`.

**Steps:**

1. Create a manager who holds the system `manager` role in `user_roles`, plus a user `DENY` override on a key that role grants.
2. Healthy read: `hasPermissionForUser` returns **false**. Correct.
3. Inject a read failure on `user_permissions_override`: `hasPermissionForUser` returns **true**. This is the over-grant.
4. Remove the failure, keeping the cache: it still returns **true**. The cached over-grant survives the recovery.
5. Do the same on `resolveForUsers(fresh)`: it returns `{allowed:false, reason:'unresolved'}`.

The test asserts this current behaviour, so the finding stays visible. A fix must flip assertions 3 and 4.

## 4. Proposed fix (fail-closed), for separate approval

1. Reuse the `strict` mode added in P1, which already throws `unavailable(...)`, for every single-path read.
   - In `hasPermissionForUser`, `getGrantedSetForUser` and `hasPermission`, a failed read throws instead of returning `[]` / `null`.
2. **Never cache a result computed with an error.** Throwing before `cache.set` guarantees this.
3. `resolveUserPermission` / `safeHasPermissionForUser` already catch errors from the hybrid path and fall back to the legacy decision. Change it as follows:
   - In **enforced** hybrid mode, an error must produce **deny** (or 503 at the Guard), never the legacy result.
   - In shadow mode the legacy result stays authoritative. Its own reads become strict too, so the Guard returns **503 Service Unavailable**, not 403, telling the client to retry.
4. `price-resolution.service.ts`: a thrown permission error means `rejected` (`permission_unavailable`), never an override.
5. Log every such failure at warn level with the table name. Never log the user's permission data.

## 5. Effect of the fix on the current system

- **Behaviour change only during DB degradation.** Requests that were silently over-granted (or correctly decided by luck) get 503 or deny instead. There is no change when the database is healthy.
- **Availability trade-off.** A flaky `user_permissions_override` read would now block requests that need that permission. This is the intended fail-closed trade-off, and it should be monitored.
- **No schema change.** There is no API contract change except the new 503 code. The JWT is unchanged.
- **Tests needed:** the existing Guard, permissions and price-resolution tests must still pass on a healthy DB.

## 6. Required tests for the fix

1. Inject a failure into each single-path read: user overrides, tenant overrides, role id lookup, system role lookup, user roles, global grants. The expected result is deny or 503, never allow, in legacy, shadow and enforced modes.
2. No cache entry is written when a read fails. After recovery, the first request computes the correct result.
3. The Guard returns 503, not 403, on unavailability. Healthy denies still return 403.
4. Price override is rejected while the permission read fails.
5. Booking, WhatsApp billing and scanner callers deny on failure.
6. Run the full regression: unit tests, P1 differential (0 mismatches), Guards, Tenant Isolation, Booking, and WhatsApp B and C.
