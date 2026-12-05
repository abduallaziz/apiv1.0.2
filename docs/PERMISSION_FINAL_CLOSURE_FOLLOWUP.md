# SEFAY — Permission Final Closure: Follow-up (2026-12-03 / 2026-12-05)

Status: implemented and verified on isolated local databases only. **Nothing was deployed.** No shared, staging or production database was touched.
Approval used: "Approved – Proceed with Implementation" (2026-12-03), limited to the three items below, no deployment.
Parent report: `docs/PERMISSION_SECURITY_FINAL_CLOSURE.md` (§11 listed these as remaining risks / optional items).

## 1. What was done

| # | Item | Result |
|---|---|---|
| 1 | JWT window (a deactivated / deleted user kept working for up to 15 minutes) | closed for every route that goes through the permission decision |
| 2 | One revision token per request (guard check 3 -> 2 DB round trips on a warm cache) | done, same fence guarantee |
| 3 | Reserve system role names against custom roles | done in the database by migration 324 (WP-A); my own 361 was withdrawn, see section 10 |
| – | Renumbering the inventory migrations (350–352 -> 358–360) | **not done on purpose**: it touches the inventory track; the closure forbade it; no real conflict (migrations are tracked by file NAME, the two sets have different names) |

## 2. Item 1 — JWT window

- `PermissionsService.isUserActive(userId, tenantId, token?)`: reads `users (id, tenant_id, is_active, deleted_at)` and answers true only if the user exists, is active, not soft-deleted, and its `tenant_id` equals the tenant in the token.
- Called from `resolveUserPermission` (the single decision used by `PermissionGuard` on every `@RequirePermission` route and by `ActionExecutorService`), **before** the superadmin / QA bypass: a deactivated superadmin is refused too.
- Cached only when ACTIVE, under a revision-fenced key (`permissions:v2:rev:<token>:active:<userId>`). The users trigger of migration 357 bumps the revision on `is_active`, `deleted_at`, `tenant_id`, `role`, `branch_id` changes, so a change is effective on the very next request on every server, with a warm cache, and an in-flight "active" read can never be cached over a deactivation (proved by the race test).
- Read as an array (`strictRows`), not `maybeSingle`: "no such user" (`[]`) is distinguishable from an unreadable/garbled answer. Unreadable = `PermissionUnavailableError` (503), never an allow.
- Revision unreadable = cache bypassed, decided from the DB.
- Refused users get the normal 403 from the guard (`false`), not a new error type.

## 3. Item 2 — one token per request

- `PermissionsService.revisionToken()` is now public. `resolveUserPermission` reads it ONCE, before any permission data, and passes it to `isUserActive`, `hasPermission` (legacy) and `hasPermissionForUser` (hybrid) through an optional trailing parameter (`undefined` = the method reads its own, so every other caller is unchanged).
- Fence invariant kept: the token is read before any data of that request; a token older than the data is the safe direction.
- Measured in the new integration test: a warm guard check = **1 token read + 0 users read** (the closure round without this item would have been 3 token reads + the new users read).

## 4. Item 3 — reserved role names (SUPERSEDED: 361 withdrawn, 324 adopted — see section 10)

- `361_reserve_system_role_names.sql` (in `src/database/migrations_pending/`, NOT applied anywhere): trigger `trg_roles_reserve_system_names` BEFORE INSERT / UPDATE OF name, tenant_id on `roles`. A tenant role (tenant_id not null) whose name equals a system role name (tenant_id null), case-insensitive and ignoring surrounding spaces, is refused with SQLSTATE 23514, constraint `roles_reserved_system_name`, message `reserved_role_name: ...`.
- Existing rows are not touched. If an existing tenant role already shares a system name, the migration only prints a NOTICE (it keeps working as before; the owner decides).
- API: `AccessControlRepository.createRole` maps the error to `RESERVED_ROLE_NAME`; `AccessControlService.createRole` returns **409 Conflict** ("reserved for a system role").
- Number 361 was chosen to leave 358–360 free for the planned inventory renumbering.
- The permission-revision trigger on `roles` still fires (verified).

## 5. Files

Code: `src/core/permissions/permissions.service.ts`, `src/core/permissions/permission-resolution.util.ts`, `src/modules/access-control/access-control.repository.ts`, `src/modules/access-control/access-control.service.ts`.
Migration: none of mine (361 withdrawn; 324 comes from WP-A).
New tests: `permissions-jwt-window.integration.spec.ts` (8), `access-control.reserved-role.spec.ts` (3). (The 361 integration spec was deleted with 361.)
Test infrastructure change: `booking-api-compat.integration.spec.ts` (optional `POSTGREST_BIN`, Docker stays the default).
Tests whose expectations changed because of these items (intended, documented in the specs):
- `permissions-hardening.integration.spec.ts`: the single path now refuses inactive / deleted users (differential no longer compares those two with the baseline) and answers 503 when `users` is unreadable (was "unchanged vs baseline, it never read users").
- Unit mocks got `isUserActive` / `revisionToken`: `permission.guard.spec.ts`, `booking.unit.spec.ts`, `action-executor.unit.spec.ts`, `whatsapp.unit.spec.ts`, `qa-exemption.spec.ts`; the call-argument expectations of `permission.guard.spec.ts` and `action-executor.unit.spec.ts` now include the shared token as 4th argument; the fake of `customers-permissions.spec.ts` got a `users` table (active members of tenant A).

## 6. Test results (actual)

| Suite | Result |
|---|---|
| Unit (all) | 1271/1271 (118 suites) |
| tsc | clean |
| ESLint, new/changed files | clean on every changed line (`access-control.repository.ts` reports 37 findings, all on lines 66–286 outside the edited region 110–135, pre-existing) |
| JWT window (new) | 8/8 |
| Access-control unit | 24/24 (3 new) |
| Permission cache races | 15/15 |
| Hardening | 34/34 |
| P1 batch | 25/25 |
| Notification batch (P2) | 31/31 |
| Unified notifications | 59/59 |
| WhatsApp B (financial) | 46/46 |
| WhatsApp C (messaging) | 41/41 |
| Booking engine | 45/45 |
| Booking API compat | 9/9 (Docker-free, see below) |

Environment note (Docker-free runs): Docker Desktop froze the owner's machine, so the second half of the integration suites ran without Docker, with the owner's approval of two downloads, both kept in a scratch folder OUTSIDE the project and stopped afterwards:
- npm `embedded-postgres` (real PostgreSQL, one process, UTF8, port 54332, ~114 MB),
- the official PostgREST 12.2.3 Windows binary (`postgrest-v12.2.3-windows-x64.zip`, 14.8 MB, from the PostgREST GitHub releases; same version as the docker image the test used). It needs `libpq.dll`, taken from the embedded-postgres folder through PATH (nothing copied).
Same harness (isolated throw-away databases, loopback only). `booking-api-compat.integration.spec.ts` started a PostgREST docker container from inside the test; it now supports `POSTGREST_BIN=<path to postgrest.exe>` to run the native binary instead (default unchanged = Docker). Its "stage B" test also needs a base `sefay_test` database (created with `node test/local-db/apply.js`, 301 migrations, no booking objects) and a second PostgREST on port 54331. Result: 9/9.

### 6b. Full integration sweep (all 72 DB spec files, Docker-free, 2026-12-05)

Fresh local `sefay_test` (301 base migrations, `seed.sql`, role/permission seed) + embedded PostgreSQL + native PostgREST. 64 of 72 files pass; 8 do not, none because of this work:

| Finding | Action |
|---|---|
| `permissions-cache-race` (mine) had 1 failure on this PostgreSQL: deleting a role that is still referenced answers SQLSTATE `23001` (restrict_violation) here and `23503` on the Docker version | test now accepts both codes (same meaning); 15/15 |
| `scanner-action-authorization-13.21-phase7-patch` used a synthetic actor (`sub: 'user-x'`, no `users` row), which the new active-user check rejects (503, invalid uuid) — intended | the spec stubs ONLY `isUserActive` (that check has its own spec on real users); the permission decision stays real; 4/4 |
| `wms-13.20` | passes once the role/permission seed is present (14/14) |
| 8 files still failing: `accounting-posting-engine`, `inventory-rules-13.6-fix`, `pending-258-265`, `unified-lead-time`, `warehouse-branch-required`, `agreements`, `amendments`, `releases` | **environment, not this work**: they select pre-existing rows of the test tenant (supplier, accounting owner, items, warehouses) that existed in the old Docker database and are absent in the fresh one (`Cannot read properties of null (reading 'id')`, "multiple (or no) rows"). None references permissions, roles or `user_roles` (grep 0), and this database has neither migration 357 nor 361. Not fixed: recreating that fixture data is separate work. Re-run them on the original Docker database to confirm. |

Result of the sweep after the fixes above: every file touched by this work passes; the 8 above need their fixture data.

## 7. Remaining risks (after this follow-up)

1. **Routes without `@RequirePermission`** are covered only by `JwtAuthGuard`, which is synchronous and does not read the database. For those routes the 15-minute JWT window still exists (login and refresh already check `is_active`). Closing it there means a database read on every request in a global guard: not done, needs a separate decision.
2. A rolling deploy still has old instances (they do not know `isUserActive`); a rollback still brings back the cache race (parent report §11).
3. Users who held a custom role with a system name before 361 keep resolving to the system role's grants until the owner renames them (361 only reports them).
4. Full database outage = 503 (unchanged from the closure round; now also for the active check).
5. Triggers disabled in an admin session are not covered (unchanged).

## 8. Deployment notes (no deployment done) — sentences about 361 are superseded by section 10 (use 324, already numbered, no rollback of mine needed)

- 361 only needs `roles`; independent of 357. The code of item 1/2 needs 357 (revision) for its cache, and degrades safely (cache bypassed, still correct) if the revision is unreadable.
- Order: apply 357, apply 361, deploy the API, flush `permissions:*` v1 keys (old instances only). Apply 361 to an isolated copy first (idempotency was tested: applied twice, no row rewritten).
- Rollback of 361: `DROP TRIGGER trg_roles_reserve_system_names ON roles; DROP FUNCTION fn_roles_reserve_system_names();` (no data change to undo).

## 9. Pending

- Owner decision on risk 1 (JWT window on routes without a permission requirement) — postponed by the owner on 2026-12-05.
- Re-run the 8 fixture-dependent regression specs (6b) on the original Docker database, or recreate their fixture data in the local one.
- Renumbering of the inventory migrations to 358–360 (separate, with the inventory track).

## 10. Addendum (2026-12-05, later): migration 324 adopted, 361 withdrawn, all 72 files

- **361 withdrawn** (file and its integration spec deleted, README row removed). Migration **324** (WP-A, `C:\sefay-wp-a`, trigger `trg_roles_reserved_name_guard`, SQLSTATE 23514, "Role name ... is reserved for system roles") is adopted instead. API: `AccessControlRepository.createRole` maps 23514 + "reserved for system roles" to `RESERVED_ROLE_NAME`; the service answers 409. Unit test `access-control.reserved-role.spec.ts` (3) uses 324's real message; access-control unit 24/24. Sections 4 and 8 above describe 361 and are superseded. 324 is not deployed.
- **Docker DB moved to the light stack**: dumped once from the Docker `sefay_test` and restored into embedded PostgreSQL (`C:\Users\GAMER2026\sefay-test-db-backup\`, tool `tools\light-db.mjs`). Restore gotchas: recreate roles `anon/authenticated/service_role/authenticator`; `service_role` needs BYPASSRLS (otherwise every PostgREST read returns `[]`); grants are lost with `--no-privileges`; `SET search_path TO public`.
- **The 8 "fixture" failures were environment, fixed locally only (disposable DB)**: the server ran in UTC+3 (lead time 5.125 = 5 + 3h; fix `ALTER DATABASE sefay_test SET timezone='UTC'`, as in Docker); the test tenant's branch was named "Main" while specs look up "Main Branch" (renamed in the local DB); a supplier row for the test tenant. After this: unified-lead-time 6/6, warehouse-branch-required 5/5, inventory-rules-13.6-fix 8/8, agreements 7/7, amendments 7/7, releases 9/9; accounting-posting-engine 28/28, pending-258-265 17/17, scanner 4/4, wms-13.20 14/14. No code change was needed for them.

## 11. Final verification (2026-12-05, light stack, no Docker)

- Integration, all DB specs, `--runInBand`: **71 suites / 784 tests, all passed**. (Two more local-DB gaps were fixed on the way: migrations 320-323 were missing from the Docker-derived DB, applied with `node test/local-db/apply.js`; PostgREST must be restarted after applying migrations because its schema cache is loaded at start.)
- `tsc --noEmit`: clean.
- After a `light-db.mjs restore`, run `node test/local-db/apply.js` (applies 320-323) and restart PostgREST. The restore script now also sets timezone UTC, the "Main Branch" name and the fixture supplier.
- Run recipe: start `node light-db.mjs start`, start `postgrest.exe` (env: PGRST_DB_URI authenticator@54332/sefay_test, PGRST_SERVER_PORT=54331, PGRST_JWT_SECRET=local-test-only-jwt-secret-0123456789abcdef, PATH with embedded-postgres bin), then `POSTGREST_BIN=<postgrest.exe> node test/local-db/run-integration.js --runInBand`.

## 12. Addendum (2026-12-05, evening): JWT window closed on every route, inventory renumbered, deployment plan

Approval: "Approved – Proceed with Implementation" (owner, 2026-12-05) for the three follow-ups; deployment explicitly NOT executed (plan only).

### 12.1 Risk 1 closed — routes without `@RequirePermission`
- `JwtAuthGuard` now refuses a user that the API flagged as cut off: **one Redis GET per request, no database**. First tried a database/revision check in the guard (works, but adds one DB round trip per request — the revision token is an RPC, not a cache read); replaced on the owner's request for a zero-cost solution.
- `SessionRevocationService` (`src/core/auth/session-revocation.service.ts`): key `auth:revoked:<userId>`, TTL 1 h (> JWT lifetime 15 m). Written by `UsersService.revokeAccess` (disable and soft delete, both employee and user update paths) and `AuthControlService.toggleActive` (superadmin); cleared on re-enable.
- Redis unreachable: the flag cannot be read -> request not blocked at this layer (best effort). Routes with `@RequirePermission` still get the exact database check (`isUserActive`), unchanged.
- Not covered: a user disabled by a direct database edit (not through the API) on a route WITHOUT `@RequirePermission`: still bounded by the token lifetime (15 m).
- Tests: `jwt-auth.guard.spec.ts` (7: one Redis read, 401 when flagged, re-enable, TTL, public routes, bad token), `session-revocation.service.spec.ts` (3, over the real `RedisCacheService` with a fake ioredis incl. TTL expiry and Redis-down), `users.session-revocation.spec.ts` (4: delete, disable, re-enable, untouched update, superadmin toggle). Unit total now 121 suites / 1285 tests.

### 12.2 Inventory migrations renumbered (branch `feat/inventory-rewaa`, worktree `C:\sefay-wp-a\wt\feat-inventory`)
- Found FOUR files (350–353), not three, and 360/361 already belong to the integration branch (sales-return event, webhooks). Owner chose **365–368**: 350_purchase_returns -> 365, 351_item_bundles -> 366, 352_bundle_sales_return -> 367, 353_inventory_alerts -> 368 (migrations, rollback files, the four regression specs, the in-code comments, the `/*352*/` marker -> `/*367*/` in the live-function patch and its rollback). `git mv`, staged, **not committed**.
- 367 patches `fn_create_sales_return`, which the integration track's 360 re-creates: 367 now sorts AFTER 360, so no re-run of `fn_apply_bundle_return_patch()` is needed for it.
- Verified: fresh scratch database built with `apply.js --with-pending` from that branch (319 migrations, 365–368 applied in order) + the 4 specs = **57/57**, tsc clean.

### 12.3 Test infrastructure
- Windows reserved the TCP range 54320–54419, so the old defaults (54331/54332/54341) could not be bound any more. `LOCAL_DB_PORT`, `LOCAL_REST_PORT`, `BOOKING_REST_PORT`, `LIGHT_DB_PORT` now override them (defaults unchanged). Used 56432 / 56431 / 56451.

### 12.4 Deployment
- Plan only: `docs/DEPLOYMENT_PLAN_324_357.md`. Key finding: 357 needs 354–356, which sit on the WhatsApp (347–353) and booking (340–346) chain, so a real rollout of 357 is a rollout of 340–357.
