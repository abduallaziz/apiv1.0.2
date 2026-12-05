# Deployment plan — migrations 324 and 357 (NOT executed)

Status: **plan only. Nothing was deployed.** The owner chose "prepare the plan, do not deploy" on 2026-12-05.
Everything below was verified on isolated local databases (embedded PostgreSQL, no Docker): 71 integration suites / 784 tests and 121 unit suites / 1285 tests pass.

## 1. What each migration is, and the finding that changes the size of the job

| Migration | What it does | Depends on |
|---|---|---|
| **324** `roles_reserved_name_guard` (from WP-A, `C:\sefay-wp-a\api\src\database\migrations_pending\324_roles_reserved_name_guard.sql`) | Three trigger guards: `roles` (tenant role named like a system/platform role or a look-alike), `user_roles` and `users` (platform identity). SQLSTATE 23514. Additive, existing rows untouched. | Only `roles`/`users`. Independent. The API already maps its error to HTTP 409. |
| **357** `notification_batch_dispatch` (`src/database/migrations_pending/`) | Permission revision counter + triggers on the 7 permission tables (`fn_notify_perm_revision`), batch dispatch for in-app notifications. | **`notification_dispatches` (created by 354)**, so 354, 355, 356 first. |

**Important:** 354 hooks `booking_events` / `wash_jobs` and uses the WhatsApp engine (347–353), which sit on the booking engine (340–346). So a real production rollout of 357 means applying the whole pending chain **340 -> 357** (booking engine, WhatsApp financial + messaging engine, unified notifications), none of which ever ran on a shared or production database. Every switch in that chain is OFF by default (`NOTIFY_BATCH_DISPATCH_ENABLED=false`, `emit_enabled=false`, WhatsApp off per tenant), but the schema changes are real. The owner must decide whether he wants all of 340–357 now. Alternative, if only the permission revision is wanted: split the "Permission Revision" section (1) out of 357 into its own migration (needs a separate approval).

## 2. Why 357 matters for the code just written
The JWT-window / permission-cache code reads the revision with `fn_notify_perm_revision`. Without 357 it degrades safely: revision unreadable -> cache bypassed, every check decided from the database (correct, slower). With 357: fenced caching, instant invalidation across servers.
The Redis revocation flag for JwtAuthGuard (disabled / deleted users) does **not** need any migration.

## 3. Before anything
1. Owner confirms the target database (the shared Supabase project in `.env`) and the API host that runs `migrate` at boot (`start:prod`).
2. **Backup** of the target: Supabase dashboard -> point-in-time recovery enabled, or `pg_dump --no-owner` to a file kept outside the repo. No backup, no deploy.
3. Rehearsal on a restored copy of that backup (local light DB: `light-db.mjs restore`, then apply the files below in order, then run the integration suites). Apply the whole set **twice** (idempotency).
4. Maintenance window; nobody editing roles/permissions during the 357 triggers creation (short row locks).

## 4. Order
1. Copy `324_roles_reserved_name_guard.sql` from WP-A into this repo (`migrations_pending/`).
2. Apply, in file-name order, on the target: `324`, then (only if 340–357 are approved) `340 ... 357`. Files move from `migrations_pending/` to `migrations/` in the release commit (`migrate.ts` only scans `migrations/`).
3. Deploy the API build that contains the new guards (one build; it works with or without 357 — without it the permission cache is simply bypassed).
4. Flush the old v1 permission cache keys (`permissions:*` without `:v2:`): `delByPrefix('permissions:role:')`, `permissions:user:` — only old instances still write them during a rolling deploy.
5. Keep `NOTIFY_BATCH_DISPATCH_ENABLED` unset/false. Enable per environment later, separately.

## 5. Smoke tests after the deploy (5 minutes)
- Login as owner, open Users and Roles.
- Create a role named `owner` / `c a s h i e r` -> expect 409 (324).
- Disable a test user from the Users screen, then call any authenticated route with that user's old token -> expect 401 immediately (Redis flag), re-enable -> 200.
- Change a role's permission, the next request on a second server sees it (357 revision).
- `SELECT count(*) FROM notification_permission_revision;` > 0 and the 7 triggers exist.

## 6. Rollback
- 324: the DROP TRIGGER / DROP FUNCTION list is at the end of the file (applied -> rolled back -> re-applied locally); no data change to undo.
- 357: runtime off first (`NOTIFY_BATCH_DISPATCH_ENABLED=false`); schema down is listed at the end of 357 (drop the `trg_notify_perm_rev*` triggers, the `fn_notify_batch_*` / `fn_notify_perm_revision` / `fn_notify__perm_*` functions, `notification_permission_revision`, two indexes, three columns; restore the 354 body of `fn_notify_tick`). The code keeps working (cache bypass).
- Code: redeploy the previous build. Old builds ignore the Redis flag, and the leftover `auth:revoked:*` keys expire by themselves in 1 hour.
- If a migration fails midway: restore the backup of step 3.2 (do not hand-edit).

## 7. What is NOT covered / decisions left to the owner
- Whether to roll out 340–357 in full (section 1).
- Existing tenant roles that already share a system name keep resolving as before (324 only blocks new ones; `v_role_identity_violations` lists them for a separate clean-up).
- Direct database edits that disable a user do not set the Redis flag; the exact check still applies on permission routes (`@RequirePermission`).
