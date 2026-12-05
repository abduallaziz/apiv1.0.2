import {
  Injectable,
  Inject,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_CLIENT } from '../../shared/supabase/supabase.module';
import { RedisCacheService } from '../cache/redis-cache.service';
import {
  combinePermissionDecision,
  mergeRoleGrants,
  mergeUserGrants,
  permissionBypass,
  type TenantRoleOverride,
  type UserPermissionOverride,
} from './permission-decision';

// S5 Stage B — tenant-aware permission resolution.
// Base grants still come from the global, permanent role_permissions table
// (unchanged). tenant_role_permissions applies a PER-PERMISSION-KEY merge on
// top of that base, not a wholesale replacement:
//   is_granted = true  -> add that key to the granted set
//   is_granted = false -> remove that key from the granted set
// A tenant with zero override rows resolves to exactly the same set as
// before this change — that's what makes this additive-safe.
//
// Cache key now encodes the tenant so two tenants never share a cache entry
// for the same role. When tenantId is null/undefined (superadmin context,
// or any caller that genuinely has none), behavior and the cache key format
// are byte-identical to pre-Stage-B code — tenant_role_permissions is never
// queried in that case.
const PERMISSIONS_TTL = 600;
const cacheKey = (role: string, tenantId?: string | null) =>
  tenantId
    ? `permissions:tenant:${tenantId}:role:${role}`
    : `permissions:role:${role}`;

// Phase 2 of the multi-role migration (see STATUS.md) — deliberately a
// separate key namespace from cacheKey() above (permissions:user:* vs
// permissions:role:*), so caching a user's merged multi-role result can
// never collide with or invalidate a single-role cache entry used by the
// still-untouched hasPermission()/getGrantedSet() path.
const userCacheKey = (userId: string, tenantId?: string | null) =>
  tenantId
    ? `permissions:user:${userId}:tenant:${tenantId}`
    : `permissions:user:${userId}`;

// Final Closure (2026-12-01) — revision-fenced cache keys. Every key the engine
// READS or WRITES embeds the permission revision token of migration 357
// (fn_notify_perm_revision = '<global rev>:<tenant rev>', bumped by triggers in
// the SAME transaction as any change to users / user_roles / roles /
// role_permissions / tenant_role_permissions / user_permissions_override /
// permissions). The token is read BEFORE any permission data, so:
//   - a request that read old data can only write it under the OLD token,
//     which no request reads again once the change committed (no stale
//     write-back after invalidation, on any server or worker),
//   - a lost Redis delete (Redis down while invalidating) cannot resurrect an
//     old entry: the DB already moved the token,
//   - keys written by an older app version (pre-'v2' namespace) are never read.
// Token unreadable => the cache is bypassed for that call (read from the DB,
// write nothing): correct, just slower. invalidateRole/invalidateUserPermissions
// keep deleting the pre-v2 keys so instances still on the old version (rolling
// deploy) are invalidated too.
const FENCED_NS = 'permissions:v2';
const fenced = (token: string, key: string) =>
  `${FENCED_NS}:rev:${token}:${key.slice('permissions:'.length)}`;
const fenceLogger = new Logger('PermissionsService.cacheFence');

// Batch path (resolveForUsers): ids per round trip. Bounded so the PostgREST
// `in.(...)` filter stays far below URL limits (200 uuids ~ 7.4 KB).
const RESOLVE_BATCH_MAX = 200;
const batchLogger = new Logger('PermissionsService.resolveForUsers');

export type BatchPermissionDecision = {
  allowed: boolean;
  reason: 'granted' | 'denied' | 'not_a_member' | 'inactive' | 'unresolved';
};
type BatchUserRow = {
  id: string;
  tenant_id: string | null;
  role: string;
  is_active: boolean;
  deleted_at: string | null;
};

// Permission Security Hardening (2026-12-01): a permission read that FAILED
// (DB error, timeout, connection reset, missing/invalid payload) is never
// treated as "no rows". It throws this error instead, so:
//   - no decision is computed from data that could not be verified (an
//     unreadable DENY can never become an ALLOW),
//   - nothing is cached (every cache.set runs after all reads succeeded), so a
//     technical failure is neither a cached ALLOW nor a 10-minute cached DENY,
//   - HTTP callers get 503 (a ServiceUnavailableException), never 403 and
//     never 401: the session is untouched and the client may retry.
// The client-facing body is generic; the table name and driver message go to
// the server log only (never the user's permission data).
const failLogger = new Logger('PermissionsService.readFailure');
export class PermissionUnavailableError extends ServiceUnavailableException {
  constructor(readonly table: string) {
    super({
      code: 'PERMISSION_CHECK_UNAVAILABLE',
      message: 'Permission check is temporarily unavailable. Please retry.',
    });
  }
}
export const isPermissionUnavailable = (
  e: unknown,
): e is PermissionUnavailableError => e instanceof PermissionUnavailableError;

function unavailable(
  table: string,
  error: { message?: string },
): PermissionUnavailableError {
  failLogger.warn(
    `permission read failed (fail-closed): table=${table} error=${error.message ?? 'invalid or missing response'}`,
  );
  return new PermissionUnavailableError(table);
}
type ReadResult = { data: unknown; error: { message?: string } | null };
// A read that REJECTS (connection reset, socket error, driver throw) is a failed
// read as well — normalised here so it fails closed as 503 like any other.
async function settle<R extends ReadResult>(
  query: PromiseLike<R>,
): Promise<R | { data: null; error: { message: string } }> {
  try {
    return await query;
  } catch (e) {
    return {
      data: null,
      error: { message: e instanceof Error ? e.message : 'read rejected' },
    };
  }
}
async function strictRows<T>(
  query: PromiseLike<ReadResult>,
  table: string,
): Promise<T[]> {
  const { data, error } = await settle(query);
  if (error || !Array.isArray(data)) throw unavailable(table, error ?? {});
  return data as T[];
}
// maybeSingle(): null is a valid "no such row"; anything else must carry an id.
async function strictMaybeId(
  query: PromiseLike<ReadResult>,
  table: string,
): Promise<string | null> {
  const res = await settle(query);
  if (res.error) throw unavailable(table, res.error);
  if (res.data === null || res.data === undefined) return null;
  const id = (res.data as { id?: unknown }).id;
  if (typeof id !== 'string' || !id) throw unavailable(table, {});
  return id;
}

// INTERMEDIATE API — hasPermission(role, permissionKey, tenantId) is Stage B
// of the tenant-aware authorization migration. It intentionally does NOT yet
// support multiple roles per user, user-level exceptions, data scope, or
// policies — those require a richer context than (role, key, tenantId) can
// express. Target future API: hasAccess(userId, permissionKey, context),
// which will resolve the user's full role set, apply this same per-key merge
// per role, union across roles, then apply scope/policy/exception layers per
// the approved decision order. hasPermission will become an internal helper
// called by hasAccess once that stage ships, not a public entry point.
@Injectable()
export class PermissionsService {
  constructor(
    @Inject(SUPABASE_CLIENT) private readonly supabase: SupabaseClient,
    private readonly cache: RedisCacheService,
  ) {}

  async hasPermission(
    role: string,
    permissionKey: string,
    tenantId?: string | null,
    token?: string | null,
  ): Promise<boolean> {
    // 'owner' is forced true for every permission, unconditionally — not a
    // cosmetic UI lock, this is the actual enforcement path PermissionGuard
    // calls on every request. Short-circuits before any cache/DB round trip
    // so it can never depend on role_permissions seed data being complete,
    // and can never be affected by a stray tenant_role_permissions row.
    if (role === 'owner') return true;

    const granted = await this.getGrantedSet(role, tenantId, token);
    return granted.has(permissionKey);
  }

  // The fence token for this tenant; null = unreadable (cache bypassed).
  // Public so ONE request can read it once and hand the same token to every
  // check it makes (resolveUserPermission): it must be read BEFORE any
  // permission data of that request, which that caller guarantees.
  async revisionToken(tenantId?: string | null): Promise<string | null> {
    // async wrapper: a synchronous throw from the client is a failed read too
    const res = await settle(
      (async () =>
        (await this.supabase.rpc('fn_notify_perm_revision', {
          p_tenant: tenantId ?? null,
        })) as unknown as ReadResult)(),
    );
    if (res.error || typeof res.data !== 'string' || !res.data) {
      fenceLogger.warn(
        `permission revision unavailable, cache bypassed: ${res.error?.message ?? 'invalid response'}`,
      );
      return null;
    }
    return res.data;
  }

  async getRolePermissions(
    role: string,
    tenantId?: string | null,
  ): Promise<string[]> {
    const granted = await this.getGrantedSet(role, tenantId);
    return Array.from(granted);
  }

  // Final Closure: correctness no longer depends on these deletes (the fenced
  // v2 keys move with the DB revision). They still delete the pre-v2 keys so
  // instances on the previous version are invalidated during a rolling deploy.
  async invalidateRole(role: string, tenantId?: string | null): Promise<void> {
    await this.cache.del(cacheKey(role, tenantId));
    // Hardening: every user's merged set (permissions:user:<id>:tenant:<t>)
    // embeds this role's tenant grants too; without this a tenant-level
    // revocation stayed ALLOWED in the hybrid cache for up to PERMISSIONS_TTL.
    if (tenantId)
      await this.cache.delByPrefix(`permissions:user:*:tenant:${tenantId}`);
  }

  // Phase 2 of the multi-role migration — not called from anywhere yet (no
  // write path assigns/revokes user_roles rows until Phase 3), but the cache
  // it invalidates already exists via hasPermissionForUser below, so this is
  // added now rather than left as a gap to remember later.
  async invalidateUserPermissions(
    userId: string,
    tenantId?: string | null,
  ): Promise<void> {
    await this.cache.del(userCacheKey(userId, tenantId));
  }

  // Phase 2 of the multi-role migration — union of every role a user holds
  // via user_roles, replacing the single-role assumption hasPermission()
  // above still makes. hasPermission() itself is untouched; this is a fully
  // separate entry point existing guards do not call yet.
  async hasPermissionForUser(
    userId: string,
    permissionKey: string,
    tenantId?: string | null,
    sharedToken?: string | null,
  ): Promise<boolean> {
    // fence token BEFORE the held roles are read: the cached set is derived
    // from them, so they must not be older than the token it is stored under.
    // (undefined = read it here; a caller-supplied token was read even earlier.)
    const token =
      sharedToken === undefined
        ? await this.revisionToken(tenantId)
        : sharedToken;
    const roles = await this.fetchUserRoleNames(userId);

    // Same force-true rule hasPermission() applies to 'owner' — if any role
    // held by this user is 'owner', every permission resolves true,
    // regardless of what the other held roles grant or deny.
    if (roles.includes('owner')) return true;

    const granted = await this.getGrantedSetForUser(
      userId,
      roles,
      tenantId,
      token,
    );
    return granted.has(permissionKey);
  }

  // Final Closure follow-up (JWT window): "is this user still an active,
  // non-deleted member of the tenant in the token". The JWT stays valid for up to
  // 15 minutes after a deactivation/delete; this closes that window for every
  // route that goes through the permission decision. Cached only when ACTIVE, under
  // the revision-fenced key (the users trigger bumps the revision on is_active /
  // deleted_at / tenant_id changes), so a warm check costs no extra query and a
  // change takes effect on the next request. Unreadable => 503 (fail closed).
  async isUserActive(
    userId: string,
    tenantId?: string | null,
    token?: string | null,
  ): Promise<boolean> {
    const t = token === undefined ? await this.revisionToken(tenantId) : token;
    const key = t ? fenced(t, `permissions:active:${userId}`) : null;
    if (key && (await this.cache.get<string[]>(key))) return true;

    // array read (not maybeSingle): [] = no such user; anything unreadable throws
    const rows = await strictRows<{
      id?: string;
      tenant_id?: string | null;
      is_active?: boolean;
      deleted_at?: string | null;
    }>(
      this.supabase
        .from('users')
        .select('id, tenant_id, is_active, deleted_at')
        .eq('id', userId),
      'users',
    );
    const u = rows[0];
    if (!u) return false;
    if (typeof u.is_active !== 'boolean') throw unavailable('users', {});
    const active =
      u.is_active &&
      !u.deleted_at &&
      (u.tenant_id ?? null) === (tenantId ?? null);
    if (active && key) await this.cache.set(key, ['1'], PERMISSIONS_TTL);
    return active;
  }

  // Phase B of the Hybrid RBAC+ABAC model — merges per-user
  // GRANT/DENY overrides on top of the role-based union, the same way
  // resolveGrantedKeys() already merges tenant_role_permissions on top of
  // role_permissions. Merged INSIDE this cached function (not applied
  // after a cache hit) so invalidateUserPermissions() — already called by
  // the override write path below — correctly busts the exact entry that
  // needs recomputing; there's no second, separately-cached layer to
  // forget about.
  private async getGrantedSetForUser(
    userId: string,
    roles: string[],
    tenantId: string | null | undefined,
    token: string | null,
  ): Promise<Set<string>> {
    const key = token ? fenced(token, userCacheKey(userId, tenantId)) : null;

    const cached = key ? await this.cache.get<string[]>(key) : null;
    if (cached) return new Set(cached);

    const roleGrantLists: string[][] = [];
    for (const role of roles) {
      roleGrantLists.push(await this.resolveGrantedKeys(role, tenantId));
    }

    const overrides = await this.fetchUserOverrides(userId);
    const merged = mergeUserGrants(roleGrantLists, overrides);

    if (key) await this.cache.set(key, Array.from(merged), PERMISSIONS_TTL);
    return merged;
  }

  // ── Batch effective permission resolution (Notification Performance P1) ──
  //
  // "Which of these users may <permissionKey> in <tenantId>?" in a CONSTANT
  // number of queries per chunk instead of 2–3 per user. Not a second engine:
  // every rule comes from ./permission-decision (the same functions the
  // single-user path above and resolveUserPermission use) and every role grant
  // set from resolveGrantedKeys / the role cache, exactly as the single path.
  //
  // Identity is NEVER taken from the caller: only user ids are accepted; the
  // primary role, held roles (user_roles) and overrides are read from the DB,
  // the same way auth.service builds the JWT (roles = user_roles names, or
  // [users.role] when the user holds none).
  //
  // Fail closed: a user is allowed only when the decision could be fully
  // computed. Any failed read => 'unresolved' (false) for the users it affects
  // (since the 2026-12-01 hardening the single-user path is fail-closed too:
  // it throws PermissionUnavailableError).
  //
  // freshness:
  //   'cached' — the same role cache (permissions:tenant:*:role:*) and user
  //              cache (permissions:user:*) as the single path: same answer as
  //              the API gives at this moment. Cache entries are written the
  //              same way the single path writes them.
  //   'fresh'  — reads NOTHING from (and writes nothing to) the permission
  //              caches: role grants, custom-role tenant overrides, user roles,
  //              user overrides, membership and active status are all read from
  //              the DB for this call. Only the in-process system-role-id map
  //              is used (7 fixed seed rows, never change).
  //
  // Not handled here (the permission engine has no such concept): branch
  // scope. Callers that need it (notifications) check it themselves.
  async resolveForUsers(
    tenantId: string,
    userIds: readonly string[],
    permissionKey: string,
    options: { freshness?: 'cached' | 'fresh'; logger?: Logger } = {},
  ): Promise<Map<string, BatchPermissionDecision>> {
    if (!tenantId) throw new Error('resolveForUsers: tenantId is required');
    if (!permissionKey)
      throw new Error('resolveForUsers: permissionKey is required');
    const fresh = options.freshness === 'fresh';
    const logger = options.logger ?? batchLogger;
    const ids = [...new Set(userIds.filter((id) => !!id))];
    const out = new Map<string, BatchPermissionDecision>();
    // fence token read before ANY permission data of this call (cached mode)
    const token = fresh ? null : await this.revisionToken(tenantId);
    // one memo per call: each distinct role is resolved once for the whole batch
    const roleKeys = new Map<string, Promise<string[]>>();
    const resolveRole = (role: string) => {
      let p = roleKeys.get(role);
      if (p === undefined) {
        p = this.resolveGrantedKeys(role, tenantId);
        roleKeys.set(role, p);
      }
      return p;
    };
    const legacyRole = new Map<string, Promise<Set<string>>>();
    const legacyRoleSet = (role: string) => {
      let p = legacyRole.get(role);
      if (p === undefined) {
        p = fresh
          ? resolveRole(role).then((k) => new Set(k))
          : this.cachedRoleSetStrict(role, tenantId, token, resolveRole);
        legacyRole.set(role, p);
      }
      return p;
    };

    for (let i = 0; i < ids.length; i += RESOLVE_BATCH_MAX) {
      const chunk = ids.slice(i, i + RESOLVE_BATCH_MAX);
      let users: BatchUserRow[];
      let roleRows: { user_id: string; role: { name?: string } | null }[];
      let overrideRows: (UserPermissionOverride & { user_id: string })[];
      try {
        [users, roleRows, overrideRows] = await Promise.all([
          strictRows<BatchUserRow>(
            this.supabase
              .from('users')
              .select('id, tenant_id, role, is_active, deleted_at')
              .in('id', chunk),
            'users',
          ),
          strictRows<{ user_id: string; role: { name?: string } | null }>(
            this.supabase
              .from('user_roles')
              .select('user_id, role:roles!user_roles_role_id_fkey(name)')
              .in('user_id', chunk),
            'user_roles',
          ),
          strictRows<UserPermissionOverride & { user_id: string }>(
            this.supabase
              .from('user_permissions_override')
              .select('user_id, permission_key, action')
              .in('user_id', chunk)
              .eq('is_active', true),
            'user_permissions_override',
          ),
        ]);
      } catch {
        for (const id of chunk)
          out.set(id, { allowed: false, reason: 'unresolved' });
        continue;
      }
      const byId = new Map(users.map((u) => [u.id, u]));
      const heldRoles = new Map<string, string[]>();
      for (const r of roleRows) {
        const name = r.role?.name;
        if (!name) continue;
        const list = heldRoles.get(r.user_id) ?? [];
        list.push(name);
        heldRoles.set(r.user_id, list);
      }
      const overridesOf = new Map<string, UserPermissionOverride[]>();
      for (const o of overrideRows) {
        const list = overridesOf.get(o.user_id) ?? [];
        list.push({ permission_key: o.permission_key, action: o.action });
        overridesOf.set(o.user_id, list);
      }

      await Promise.all(
        chunk.map(async (id) => {
          const u = byId.get(id);
          // tenant isolation + membership: a user of another tenant, a deleted
          // or unknown user never resolves to anything but false
          if (!u || u.tenant_id !== tenantId || u.deleted_at) {
            out.set(id, { allowed: false, reason: 'not_a_member' });
            return;
          }
          if (!u.is_active) {
            out.set(id, { allowed: false, reason: 'inactive' });
            return;
          }
          const held = heldRoles.get(id) ?? [];
          const jwtRoles = held.length > 0 ? held : [u.role];
          if (permissionBypass(jwtRoles, tenantId)) {
            out.set(id, { allowed: true, reason: 'granted' });
            return;
          }
          try {
            const legacy =
              u.role === 'owner'
                ? true
                : (await legacyRoleSet(u.role)).has(permissionKey);
            let hybrid: boolean;
            if (held.includes('owner')) hybrid = true;
            else {
              const userKey = token
                ? fenced(token, userCacheKey(id, tenantId))
                : null;
              const cached = userKey
                ? await this.cache.get<string[]>(userKey)
                : null;
              let set: Set<string>;
              if (cached) set = new Set(cached);
              else {
                const lists: string[][] = [];
                for (const r of held) lists.push(await resolveRole(r));
                set = mergeUserGrants(lists, overridesOf.get(id) ?? []);
                if (userKey)
                  await this.cache.set(
                    userKey,
                    Array.from(set),
                    PERMISSIONS_TTL,
                  );
              }
              hybrid = set.has(permissionKey);
            }
            const allowed = combinePermissionDecision(
              logger,
              id,
              permissionKey,
              tenantId,
              legacy,
              hybrid,
            );
            out.set(id, { allowed, reason: allowed ? 'granted' : 'denied' });
          } catch {
            out.set(id, { allowed: false, reason: 'unresolved' });
          }
        }),
      );
    }
    return out;
  }

  // getGrantedSet() for the batch path: same cache key, TTL and value; only the
  // miss path is strict (a failed read is never cached as an empty grant set).
  private async cachedRoleSetStrict(
    role: string,
    tenantId: string,
    token: string | null,
    resolveRole: (role: string) => Promise<string[]>,
  ): Promise<Set<string>> {
    const key = token ? fenced(token, cacheKey(role, tenantId)) : null;
    const cached = key ? await this.cache.get<string[]>(key) : null;
    if (cached) return new Set(cached);
    const permissions = await resolveRole(role);
    if (key) await this.cache.set(key, permissions, PERMISSIONS_TTL);
    return new Set(permissions);
  }

  // Reads via idx_user_permissions_override_user_id (partial index, WHERE
  // is_active) — this is the exact access pattern that index was added for:
  // "every active override for one user," not a single (user_id,
  // permission_key) lookup.
  private async fetchUserOverrides(
    userId: string,
  ): Promise<UserPermissionOverride[]> {
    const { data, error } = await settle(
      this.supabase
        .from('user_permissions_override')
        .select('permission_key, action')
        .eq('user_id', userId)
        .eq('is_active', true),
    );

    if (error || !Array.isArray(data))
      throw unavailable('user_permissions_override', error ?? {});
    return data;
  }

  // Public read for the GET /users/:id/permissions/overrides endpoint —
  // thin wrapper so the controller/service layer doesn't reach into the
  // private fetchUserOverrides() directly.
  async getOverridesForUser(
    userId: string,
  ): Promise<{ permission_key: string; action: 'GRANT' | 'DENY' }[]> {
    return this.fetchUserOverrides(userId);
  }

  // "Reset to Defaults" — audit-friendly disable of every active override
  // for this user (is_active = false), not a hard DELETE, same reasoning as
  // removeOverride() below. A single UPDATE rather than N individual
  // removeOverride() calls, so this is one round trip regardless of how
  // many overrides the user has.
  async resetAllOverrides(
    userId: string,
    tenantId?: string | null,
  ): Promise<void> {
    const { error } = await this.supabase
      .from('user_permissions_override')
      .update({ is_active: false })
      .eq('user_id', userId)
      .eq('is_active', true);
    if (error) throw error;

    await this.invalidateUserPermissions(userId, tenantId);
  }

  // Write path for the override endpoints. NOT a real .upsert() —
  // idx_user_permission is a PARTIAL unique index (WHERE is_active = TRUE),
  // and Postgres's ON CONFLICT (columns) inference cannot match a partial
  // index unless the WHERE predicate is also specified in the ON CONFLICT
  // clause, which supabase-js's upsert() has no way to express. Confirmed
  // live: .upsert({ onConflict: 'user_id,permission_key' }) 500ed with "no
  // unique or exclusion constraint matching the ON CONFLICT specification"
  // on every real call. Same manual update-then-insert pattern
  // UsersRepository.syncPrimaryRole() already uses for the same reason.
  // Invalidates the merged cache immediately so the next
  // hasPermissionForUser() call reflects it, not up to PERMISSIONS_TTL
  // seconds later.
  async setOverride(
    userId: string,
    permissionKey: string,
    action: 'GRANT' | 'DENY',
    tenantId?: string | null,
  ): Promise<void> {
    const { data: updated, error: updateError } = await this.supabase
      .from('user_permissions_override')
      .update({ action })
      .eq('user_id', userId)
      .eq('permission_key', permissionKey)
      .eq('is_active', true)
      .select('id');
    if (updateError) throw updateError;

    if (!updated || updated.length === 0) {
      const { error: insertError } = await this.supabase
        .from('user_permissions_override')
        .insert({
          user_id: userId,
          permission_key: permissionKey,
          action,
          is_active: true,
        });
      if (insertError) throw insertError;
    }

    await this.invalidateUserPermissions(userId, tenantId);
  }

  // Audit-friendly disable (is_active = false), not a hard DELETE — matches
  // the schema's stated intent (see 090_create_user_permissions_override.sql)
  // of keeping a revoked override's history instead of erasing it.
  async removeOverride(
    userId: string,
    permissionKey: string,
    tenantId?: string | null,
  ): Promise<void> {
    const { error } = await this.supabase
      .from('user_permissions_override')
      .update({ is_active: false })
      .eq('user_id', userId)
      .eq('permission_key', permissionKey)
      .eq('is_active', true);
    if (error) throw error;

    await this.invalidateUserPermissions(userId, tenantId);
  }

  private async fetchUserRoleNames(userId: string): Promise<string[]> {
    const { data, error } = await settle(
      this.supabase
        .from('user_roles')
        .select('role:roles!user_roles_role_id_fkey(name)')
        .eq('user_id', userId),
    );

    if (error || !Array.isArray(data))
      throw unavailable('user_roles', error ?? {});
    return (data as { role: { name?: string } | null }[])
      .map((row) => row.role?.name)
      .filter((name): name is string => !!name);
  }

  // S5 Stage C — shared resolution detail for the access-control admin API.
  // Reuses the exact same merge logic as hasPermission/getGrantedSet (not a
  // parallel implementation), so the admin "what does this role have and
  // why" view can never disagree with what PermissionGuard actually enforces.
  // Deliberately bypasses the cache (admin screens need up-to-the-second
  // accuracy right after a write, not a up-to-10-minutes-stale cached view).
  async getResolutionDetail(
    role: string,
    tenantId?: string | null,
  ): Promise<{ grantedKeys: Set<string>; overrides: Map<string, boolean> }> {
    // Same force-true rule as hasPermission — empty overrides map on purpose:
    // this bypasses tenant_role_permissions entirely for 'owner', it doesn't
    // just happen to agree with it. Even a stray override row can never
    // change what's displayed or enforced for this role.
    if (role === 'owner') {
      const allKeys = await this.fetchAllTenantPermissionKeys();
      return { grantedKeys: new Set(allKeys), overrides: new Map() };
    }

    const globalKeys = await this.fetchGlobalGrants(role);
    const overrides = new Map<string, boolean>();

    if (!tenantId) {
      return { grantedKeys: new Set(globalKeys), overrides };
    }

    const roleId = await this.lookupRoleId(role, tenantId);
    if (!roleId) {
      return { grantedKeys: new Set(globalKeys), overrides };
    }

    const overrideRows = await this.fetchTenantOverrides(tenantId, roleId);
    const merged = new Set(globalKeys);
    for (const row of overrideRows) {
      overrides.set(row.permission_key, row.is_granted);
      if (row.is_granted) merged.add(row.permission_key);
      else merged.delete(row.permission_key);
    }

    return { grantedKeys: merged, overrides };
  }

  private async getGrantedSet(
    role: string,
    tenantId?: string | null,
    sharedToken?: string | null,
  ): Promise<Set<string>> {
    const token =
      sharedToken === undefined
        ? await this.revisionToken(tenantId)
        : sharedToken;
    const key = token ? fenced(token, cacheKey(role, tenantId)) : null;

    const cached = key ? await this.cache.get<string[]>(key) : null;
    if (cached) return new Set(cached);

    const permissions = await this.resolveGrantedKeys(role, tenantId);
    if (key) await this.cache.set(key, permissions, PERMISSIONS_TTL);
    return new Set(permissions);
  }

  // Every read below is strict for EVERY path (single and batch): a failed read
  // throws PermissionUnavailableError instead of resolving to "no rows", so an
  // unreadable tenant revocation can never become a grant (hardening 2026-12-01).
  private async resolveGrantedKeys(
    role: string,
    tenantId?: string | null,
  ): Promise<string[]> {
    // getRolePermissions() (used by getEditableRoleOrThrow's caller chain and
    // anywhere else that lists rather than checks a single key) goes through
    // here — same force-true rule, kept consistent with hasPermission and
    // getResolutionDetail rather than re-special-cased at every call site.
    if (role === 'owner') return this.fetchAllTenantPermissionKeys();

    const globalKeys = await this.fetchGlobalGrants(role);

    if (!tenantId) return globalKeys;

    const roleId = await this.lookupRoleId(role, tenantId);
    // "no row" (null without error) is a valid answer: no tenant layer. A read
    // ERROR or an invalid payload throws inside lookupRoleId (fail closed).
    if (!roleId) return globalKeys;

    const overrides = await this.fetchTenantOverrides(tenantId, roleId);
    return mergeRoleGrants(globalKeys, overrides);
  }

  private async fetchGlobalGrants(role: string): Promise<string[]> {
    const { data, error } = await settle(
      this.supabase
        .from('role_permissions')
        .select('permission_key')
        .eq('role', role)
        .eq('is_granted', true),
    );

    if (error || !Array.isArray(data))
      throw unavailable('role_permissions', error ?? {});
    return (data as { permission_key: string }[]).map(
      (row) => row.permission_key,
    );
  }

  // Every non-platform permission key that exists — the actual definition of
  // "owner always has everything." Excludes resource='superadmin' the same
  // way AccessControlRepository.listPermissionsCatalog(false) does: owner
  // has full access within their own tenant, not platform-level access.
  private async fetchAllTenantPermissionKeys(): Promise<string[]> {
    const { data, error } = await settle(
      this.supabase
        .from('permissions')
        .select('name')
        .neq('resource', 'superadmin'),
    );

    if (error || !Array.isArray(data))
      throw unavailable('permissions', error ?? {});
    return (data as { name: string }[]).map((row) => row.name);
  }

  private async fetchTenantOverrides(
    tenantId: string,
    roleId: string,
  ): Promise<TenantRoleOverride[]> {
    const { data, error } = await settle(
      this.supabase
        .from('tenant_role_permissions')
        .select('permission_key, is_granted')
        .eq('tenant_id', tenantId)
        .eq('role_id', roleId),
    );

    if (error || !Array.isArray(data))
      throw unavailable('tenant_role_permissions', error ?? {});
    return data;
  }

  // System roles never change (7 fixed rows, seeded once in migration 059),
  // so this is cached indefinitely per-process rather than re-queried on
  // every permission check. Returns null if no matching system role exists
  // (should not happen given the seed) — callers fall back to the global
  // grant set exactly as if no tenant existed, never throw.
  private systemRoleIdCache = new Map<string, string>();

  private async lookupSystemRoleId(role: string): Promise<string | null> {
    const cached = this.systemRoleIdCache.get(role);
    if (cached) return cached;

    const id = await strictMaybeId(
      this.supabase
        .from('roles')
        .select('id')
        .eq('name', role)
        .is('tenant_id', null)
        .maybeSingle(),
      'roles',
    );
    if (!id) return null;
    this.systemRoleIdCache.set(role, id);
    return id;
  }

  // Real bug found via live testing (user report: toggled permissions on a
  // custom role reverted to ungranted after closing and reopening the
  // sheet): resolveGrantedKeys/getResolutionDetail only ever called
  // lookupSystemRoleId, which filters `tenant_id IS NULL` — a custom role's
  // row always has tenant_id set, so the lookup silently returned null and
  // both callers fell back to "no matching role -> just return global
  // grants," meaning tenant_role_permissions overrides were never read back
  // for any custom role, ever. The write path (upsertOverride) was always
  // correct; only this read path ignored what it wrote.
  //
  // Deliberately NOT folded into systemRoleIdCache: that cache is keyed by
  // name only, which is safe for the 7 globally-unique system roles but
  // would be wrong for custom roles — two different tenants can each name a
  // role "Supervisor" (unique only per-tenant, via idx_roles_tenant_name_unique),
  // so caching by name alone here would leak tenant A's roleId into tenant
  // B's lookup for the same name.
  private async lookupRoleId(
    role: string,
    tenantId?: string | null,
  ): Promise<string | null> {
    const systemId = await this.lookupSystemRoleId(role);
    if (systemId) return systemId;
    if (!tenantId) return null;

    return strictMaybeId(
      this.supabase
        .from('roles')
        .select('id')
        .eq('name', role)
        .eq('tenant_id', tenantId)
        .maybeSingle(),
      'roles',
    );
  }
}
