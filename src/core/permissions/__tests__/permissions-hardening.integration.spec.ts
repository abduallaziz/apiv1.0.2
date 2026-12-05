/* eslint-disable @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return -- raw pg rows / PostgREST shim in a DB test */
/**
 * Permission Security Hardening (2026-12-01) — fail-closed single path.
 * Real integration tests on an ISOLATED throw-away database (same harness as the P1 spec). Three engines on the
 * SAME data: BASELINE (frozen pre-P1 copy in ./baseline = the engine before this fix), SINGLE (fixed
 * PermissionsService + resolveUserPermission = PermissionGuard), BATCH (resolveForUsers, P1).
 * Fault injection per table and per failure mode: error, partial/invalid payload, timeout, connection drop,
 * plus a full DB outage. Loopback only.
 *
 * Run: node test/local-db/run-integration.js src/core/permissions/__tests__/permissions-hardening.integration.spec.ts
 */
import { ExecutionContext, HttpException, Logger } from '@nestjs/common';
import { Client, Pool } from 'pg';
import * as fs from 'fs';
import * as path from 'path';
import {
  PermissionsService,
  PermissionUnavailableError,
} from '../permissions.service';
import { resolveUserPermission } from '../permission-resolution.util';
import { PermissionGuard } from '../permission.guard';
import { PermissionsService as BaselineService } from './baseline/permissions.service.baseline';
import { resolveUserPermission as baselineResolve } from './baseline/permission-resolution.util.baseline';
import { PriceResolutionService } from '../../pricing/price-resolution.service';
import type { JwtPayload } from '../../../shared/types/jwt-payload.type';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const bdb = require('../../../../test/local-db/booking/booking-db.js');

const ROOT = path.resolve(__dirname, '../../../..');
const DB = `perm_hard_${Date.now().toString(36)}`;
const SEED = fs.readFileSync(
  path.join(ROOT, 'test/local-db/booking/legacy-seed.sql'),
  'utf8',
);
const LATE_RE = /^3(4[7-9]|5[0-9])_(whatsapp|notification)_/;
const T_A = 'a0000000-0000-4000-8000-000000000000';
const T_B = 'b0000000-0000-4000-8000-000000000000';
const A1 = 'a0000000-0000-4000-8000-0000000000a1';

type Mode = 'error' | 'partial' | 'invalid' | 'timeout' | 'reject';
let pool: Pool;
const fail = new Map<string, Mode>(); // table -> mode ('*' = every table)
const silent = new Logger('test');
silent.warn = () => undefined;
silent.error = () => undefined;
silent.log = () => undefined;

let n = 0;
const uid = () => {
  n += 1;
  return `f${n.toString(16).padStart(7, '0')}-0000-4000-8000-${Date.now().toString(16).slice(-12).padStart(12, '0')}`;
};
async function q<T = any>(sql: string, p: unknown[] = []): Promise<T[]> {
  return (await pool.query(sql, p)).rows as T[];
}

/** PostgREST-shaped shim (same chains PermissionsService uses) with per-table fault injection */
function shim() {
  return {
    from(table: string) {
      const where: string[] = [];
      const args: unknown[] = [];
      let cols = '*';
      let single = false;
      const b: any = {
        select(c: string) {
          cols = c;
          return b;
        },
        eq(c: string, v: unknown) {
          args.push(v);
          where.push(`t.${c} = $${args.length}`);
          return b;
        },
        neq(c: string, v: unknown) {
          args.push(v);
          where.push(`t.${c} <> $${args.length}`);
          return b;
        },
        is(c: string, v: null) {
          where.push(`t.${c} IS ${v === null ? 'NULL' : 'NOT NULL'}`);
          return b;
        },
        in(c: string, v: unknown[]) {
          args.push(v);
          where.push(`t.${c} = ANY($${args.length})`);
          return b;
        },
        maybeSingle() {
          single = true;
          return b;
        },
        then(res: (v: unknown) => unknown, rej: (e: unknown) => unknown) {
          const mode = fail.get(table) ?? fail.get('*');
          if (mode === 'error')
            return Promise.resolve({
              data: null,
              error: { message: `injected failure on ${table}` },
            }).then(res, rej);
          if (mode === 'partial')
            // no error, no rows: a truncated / empty-body response
            return Promise.resolve({ data: null, error: null }).then(res, rej);
          if (mode === 'invalid')
            return Promise.resolve({
              data: single ? { unexpected: true } : { not: 'an array' },
              error: null,
            }).then(res, rej);
          if (mode === 'timeout')
            return new Promise((r) => setTimeout(r, 25))
              .then(() => ({
                data: null,
                error: {
                  message: 'canceling statement due to statement timeout',
                },
              }))
              .then(res, rej);
          if (mode === 'reject')
            return Promise.reject(new Error('read ECONNRESET')).then(res, rej);
          let sql: string;
          if (table === 'user_roles' && cols.includes('role:roles')) {
            const withUser = cols.startsWith('user_id');
            sql = `SELECT ${withUser ? 't.user_id, ' : ''}json_build_object('name', r.name) AS role
                     FROM user_roles t JOIN roles r ON r.id = t.role_id`;
          } else sql = `SELECT ${cols} FROM ${table} t`;
          return pool
            .query(
              `${sql}${where.length ? ' WHERE ' + where.join(' AND ') : ''}`,
              args,
            )
            .then((r) => ({
              data: single ? (r.rows[0] ?? null) : r.rows,
              error: null,
            }))
            .then(res, rej);
        },
      };
      return b;
    },
  };
}
function memCache() {
  const m = new Map<string, unknown>();
  return {
    m,
    get: (k: string) => Promise.resolve((m.get(k) as any) ?? null),
    set: (k: string, v: unknown) => {
      m.set(k, v);
      return Promise.resolve();
    },
    del: (k: string) => {
      m.delete(k);
      return Promise.resolve();
    },
    delByPrefix: (prefix: string) => {
      // Redis SCAN MATCH `${prefix}*` semantics
      const re = new RegExp(
        '^' +
          prefix
            .split('*')
            .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
            .join('.*') +
          '.*$',
      );
      for (const k of [...m.keys()]) if (re.test(k)) m.delete(k);
      return Promise.resolve();
    },
  };
}
const fresh = () => {
  const cache = memCache();
  return {
    cache,
    svc: new PermissionsService(shim() as never, cache as never),
  };
};
const freshBase = () => {
  const cache = memCache();
  return { cache, svc: new BaselineService(shim() as never, cache as never) };
};

async function jwtOf(userId: string): Promise<JwtPayload> {
  const u = (
    await q(`SELECT id, tenant_id, role FROM users WHERE id=$1`, [userId])
  )[0];
  const held = (
    await q(
      `SELECT r.name FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id=$1`,
      [userId],
    )
  ).map((r) => r.name as string);
  return {
    sub: u.id,
    role: u.role,
    roles: held.length > 0 ? held : [u.role],
    tenant_id: u.tenant_id,
  } as JwtPayload;
}
async function addUser(
  tenant: string,
  role: string,
  opts: { active?: boolean; deleted?: boolean } = {},
) {
  const id = uid();
  await q(
    `INSERT INTO users (id, tenant_id, branch_id, name, email, password_hash, role, is_active, deleted_at)
     VALUES ($1,$2,$3,'h',$4,'x',$5,$6,$7)`,
    [
      id,
      tenant,
      tenant === T_A ? A1 : null,
      `${id}@hard.invalid`,
      role,
      opts.active ?? true,
      opts.deleted ? new Date() : null,
    ],
  );
  return id;
}
const roleId = async (name: string, tenant: string | null) =>
  (
    await q(
      `SELECT id FROM roles WHERE name=$1 AND tenant_id IS NOT DISTINCT FROM $2`,
      [name, tenant],
    )
  )[0]?.id as string;
async function hold(user: string, role: string, tenant: string | null) {
  await q(
    `INSERT INTO user_roles (user_id, role_id, is_primary) VALUES ($1,$2,false)`,
    [user, await roleId(role, tenant)],
  );
}

const K: Record<string, string> = {};
const U: Record<string, string> = {};
const TABLES = [
  'user_permissions_override',
  'user_roles',
  'role_permissions',
  'tenant_role_permissions',
  'roles',
  'permissions',
  'users',
  '*', // full DB outage
];
const MODES: Mode[] = ['error', 'partial', 'invalid', 'timeout', 'reject'];

beforeAll(async () => {
  bdb.assertLoopback(bdb.ADMIN_URL);
  if (process.env.DATABASE_URL) bdb.assertLoopback(process.env.DATABASE_URL);
  const c: Client = await bdb.createDb(DB);
  const all = bdb.allMigrations();
  await bdb.applyFiles(
    c,
    all.filter((m: any) => !bdb.BOOKING_RE.test(m.f) && !LATE_RE.test(m.f)),
  );
  await c.query(SEED);
  await c.end();
  pool = new Pool({ connectionString: bdb.dbUrl(DB), max: 10 });
  pool.on('error', () => undefined);

  // four dedicated keys with a fully controlled global grant matrix (throw-away DB)
  const names = (
    await q(
      `SELECT name FROM permissions WHERE resource <> 'superadmin' AND name <> 'invoice.price_override' ORDER BY name LIMIT 4`,
    )
  ).map((r) => r.name as string);
  await q(`DELETE FROM role_permissions WHERE permission_key = ANY($1)`, [
    names,
  ]);
  // revoked: granted to cashier globally, REVOKED for cashier in tenant A
  // cashier: granted to cashier globally, NOT revoked
  // denied:  granted to manager, removed from one user by a DENY override
  // custom:  no system role grants it; only the custom role Host (tenant A) does
  [K.revoked, K.cashier, K.denied, K.custom] = names;
  await q(
    `INSERT INTO role_permissions (role, permission_key, is_granted) VALUES
       ('cashier',$1,true),('cashier',$2,true),('manager',$3,true),('manager',$1,true)`,
    [K.revoked, K.cashier, K.denied],
  );
  K.price = 'invoice.price_override';
  // the catalog row (FK target) if this migration subset lacks it
  await q(
    `INSERT INTO permissions SELECT (jsonb_populate_record(NULL::permissions,
        to_jsonb(p) || jsonb_build_object('id', gen_random_uuid(), 'name', $1::text, 'resource', 'invoice'))).*
       FROM permissions p WHERE p.name = $2 AND NOT EXISTS (SELECT 1 FROM permissions WHERE name = $1)`,
    [K.price, K.revoked],
  );

  await q(
    `INSERT INTO tenant_role_permissions (tenant_id, role_id, permission_key, is_granted) VALUES ($1,$2,$3,false)`,
    [T_A, await roleId('cashier', null), K.revoked],
  );
  for (const [t, keys] of [
    [T_A, [K.custom]],
    [T_B, [K.revoked]],
  ] as [string, string[]][]) {
    const r = (
      await q(
        `INSERT INTO roles (tenant_id, name) VALUES ($1,'Host') RETURNING id`,
        [t],
      )
    )[0].id;
    for (const k of keys)
      await q(
        `INSERT INTO tenant_role_permissions (tenant_id, role_id, permission_key, is_granted) VALUES ($1,$2,$3,true)`,
        [t, r, k],
      );
  }

  U.cashier = await addUser(T_A, 'cashier');
  await hold(U.cashier, 'cashier', null);
  U.cashierNoHeld = await addUser(T_A, 'cashier');
  U.denied = await addUser(T_A, 'manager');
  await hold(U.denied, 'manager', null);
  await q(
    `INSERT INTO user_permissions_override (user_id, permission_key, action) VALUES ($1,$2,'DENY'),($1,$3,'DENY')`,
    [U.denied, K.denied, K.price],
  );
  U.host = await addUser(T_A, 'worker');
  await hold(U.host, 'worker', null);
  await hold(U.host, 'Host', T_A);
  U.owner = await addUser(T_A, 'owner');
  await hold(U.owner, 'owner', null);
  U.granted = await addUser(T_A, 'cashier');
  await hold(U.granted, 'cashier', null);
  await q(
    `INSERT INTO user_permissions_override (user_id, permission_key, action) VALUES ($1,$2,'GRANT')`,
    [U.granted, K.custom],
  );
  U.inactive = await addUser(T_A, 'cashier', { active: false });
  await hold(U.inactive, 'cashier', null);
  U.deleted = await addUser(T_A, 'cashier', { deleted: true });
  await hold(U.deleted, 'cashier', null);
  U.hostB = await addUser(T_B, 'worker');
  await hold(U.hostB, 'Host', T_B);
}, 300000);

afterAll(async () => {
  await pool?.end();
  await bdb.dropDb(DB);
}, 60000);

afterEach(() => {
  fail.clear();
  delete process.env.ENFORCE_HYBRID_PERMISSIONS;
});

const KEYS = () => [K.revoked, K.cashier, K.denied, K.custom, K.price];
const hybridModes = [false, true];
const setHybrid = (h: boolean) => {
  if (h) process.env.ENFORCE_HYBRID_PERMISSIONS = 'true';
  else delete process.env.ENFORCE_HYBRID_PERMISSIONS;
};
async function decide(
  svc: PermissionsService | BaselineService,
  base: boolean,
  j: JwtPayload,
  key: string,
): Promise<boolean | 'unavailable' | 'error'> {
  try {
    return base
      ? await baselineResolve(svc as BaselineService, silent, j, key)
      : await resolveUserPermission(svc as PermissionsService, silent, j, key);
  } catch (e) {
    return e instanceof PermissionUnavailableError ? 'unavailable' : 'error';
  }
}

// ═══════════════════════════════════════════════ 1. healthy DB: no behaviour change
describe('1. differential on a healthy DB: baseline == fixed single == batch', () => {
  for (const h of hybridModes)
    it(`identical decisions, cold and warm cache (hybrid=${h})`, async () => {
      setHybrid(h);
      const s = fresh();
      const b = freshBase();
      const x = fresh();
      const mism: string[] = [];
      let checked = 0;
      for (const pass of ['cold', 'warm'])
        for (const key of KEYS()) {
          const batch = await x.svc.resolveForUsers(
            T_A,
            Object.values(U),
            key,
            { logger: silent },
          );
          for (const [name, id] of Object.entries(U)) {
            const j = await jwtOf(id);
            if (j.tenant_id !== T_A) continue;
            const vb = await decide(b.svc, true, j, key);
            const vs = await decide(s.svc, false, j, key);
            checked += 1;
            // JWT-window closure (2026-12-03): the single path now refuses inactive/deleted
            // users like the batch path does; every other user stays identical to the baseline
            const inactive = ['inactive', 'deleted'].includes(name);
            if (inactive ? vs !== false : vb !== vs)
              mism.push(`${pass} ${name} ${key}: ${vb} vs ${vs}`);
            // the batch path additionally refuses inactive/deleted users (P1, documented)
            if (!['inactive', 'deleted'].includes(name)) {
              const vx = batch.get(id).allowed;
              if (vx !== vs)
                mism.push(`${pass} ${name} ${key}: batch ${vx} vs ${vs}`);
            }
          }
        }
      console.log(
        `HEALTHY hybrid=${h} checked=${checked} mismatches=${mism.length}`,
      );
      expect(mism).toEqual([]);
    });

  it('owner, superadmin, QA-style bypass and tenant B custom role unchanged', async () => {
    const s = fresh();
    const b = freshBase();
    const jB = await jwtOf(U.hostB);
    for (const key of KEYS()) {
      expect(await decide(s.svc, false, jB, key)).toBe(
        await decide(b.svc, true, jB, key),
      );
      const sa = {
        sub: U.cashier,
        role: 'superadmin',
        roles: ['superadmin'],
        tenant_id: T_A,
      } as JwtPayload;
      expect(await decide(s.svc, false, sa, key)).toBe(true);
    }
    expect(await decide(s.svc, false, await jwtOf(U.owner), K.custom)).toBe(
      true,
    );
  });
});

// ═══════════════════════════════════════════════ 2. fault matrix
describe('2. fault matrix: every table x failure mode x permission mode (cold cache)', () => {
  const summary: Record<string, number> = {
    calls: 0,
    fixedOverGrant: 0,
    fixedUnavailable: 0,
    fixedOtherError: 0,
    fixedCorrect: 0,
    baselineOverGrant: 0,
    wrongCacheEntries: 0,
    recoveryMismatch: 0,
  };
  const baselineOverGrants = new Set<string>();
  const wrongCache = new Set<string>();
  const recovery = new Set<string>();

  afterAll(() => {
    console.log('FAULT_MATRIX ' + JSON.stringify(summary));
    console.log(
      'BASELINE_OVERGRANT_CASES ' + JSON.stringify([...baselineOverGrants]),
    );
    console.log('WRONG_CACHE ' + JSON.stringify([...wrongCache]));
    console.log('RECOVERY_MISMATCH ' + JSON.stringify([...recovery]));
  });

  for (const h of hybridModes)
    for (const table of TABLES)
      it(`hybrid=${h} failing=${table}: never more permissive than the truth, nothing wrong cached, exact after recovery`, async () => {
        setHybrid(h);
        // truth: healthy, cold
        const truthCache = fresh();
        const truth = new Map<string, boolean | string>();
        for (const id of Object.values(U)) {
          const j = await jwtOf(id);
          for (const key of KEYS())
            truth.set(
              `${id}|${key}`,
              await decide(truthCache.svc, false, j, key),
            );
        }
        for (const mode of MODES) {
          // a role lookup answering "no row" (null, no error) is a VALID response, not a failure: covered by the
          // documented-residual test in section 3 instead
          if (table === 'roles' && mode === 'partial') continue;
          for (const [name, id] of Object.entries(U)) {
            const j = await jwtOf(id);
            for (const key of KEYS()) {
              const t = truth.get(`${id}|${key}`);
              const s = fresh();
              const b = freshBase();
              fail.set(table, mode);
              const vs = await decide(s.svc, false, j, key);
              const vb = await decide(b.svc, true, j, key);
              fail.clear();
              summary.calls += 1;
              if (vs === true && t !== true) summary.fixedOverGrant += 1;
              else if (vs === 'unavailable') summary.fixedUnavailable += 1;
              else if (vs === 'error') summary.fixedOtherError += 1;
              else if (vs === t) summary.fixedCorrect += 1;
              if (vb === true && t !== true) {
                summary.baselineOverGrant += 1;
                baselineOverGrants.add(`hybrid=${h} ${table}/${mode} ${name}`);
              }
              // every entry the fixed engine cached must equal the healthy engine's entry
              for (const [k, v] of s.cache.m) {
                const good = truthCache.cache.m.get(k);
                if (
                  good === undefined ||
                  JSON.stringify([...(v as string[])].sort()) !==
                    JSON.stringify([...(good as string[])].sort())
                ) {
                  summary.wrongCacheEntries += 1;
                  wrongCache.add(
                    `hybrid=${h} ${table}/${mode} ${name} ${key} ${k}`,
                  );
                }
              }
              // recovery with the SAME cache: exact truth, no lingering technical deny
              const after = await decide(s.svc, false, j, key);
              if (after !== t) {
                summary.recoveryMismatch += 1;
                recovery.add(
                  `hybrid=${h} ${table}/${mode} ${name} ${key} ${String(vs)} -> ${String(after)} truth=${String(t)}`,
                );
              }
              expect(vs === true && t !== true).toBe(false);
              // a decision returned under failure is never a guess: it equals the truth
              if (typeof vs === 'boolean') expect(vs).toBe(t);
              expect(after).toBe(t);
            }
          }
        }
        expect(summary.wrongCacheEntries).toBe(0);
      }, 240000);
});

// ═══════════════════════════════════════════════ 3. the original finding, flipped
describe('3. reported finding (DENY + failed override read)', () => {
  it('enforced hybrid: 503, never ALLOW; after recovery DENY (nothing cached during the failure)', async () => {
    setHybrid(true);
    const s = fresh();
    const b = freshBase();
    const j = await jwtOf(U.denied);
    expect(await decide(s.svc, false, j, K.denied)).toBe(false);
    s.cache.m.clear();
    fail.set('user_permissions_override', 'error');
    expect(await decide(s.svc, false, j, K.denied)).toBe('unavailable');
    await expect(
      s.svc.hasPermissionForUser(U.denied, K.denied, T_A),
    ).rejects.toBeInstanceOf(PermissionUnavailableError);
    expect(await decide(b.svc, true, j, K.denied)).toBe(true); // baseline: over-grant
    fail.clear();
    expect(await decide(s.svc, false, j, K.denied)).toBe(false);
    expect(await decide(b.svc, true, j, K.denied)).toBe(true); // baseline: cached over-grant survives
  });

  it('tenant revocation + failed tenant_role_permissions / roles read: never ALLOW (legacy and hybrid)', async () => {
    for (const h of hybridModes)
      for (const table of ['tenant_role_permissions', 'roles']) {
        setHybrid(h);
        const s = fresh();
        const b = freshBase();
        const j = await jwtOf(U.cashier);
        fail.set(table, 'error');
        expect(await decide(s.svc, false, j, K.revoked)).toBe('unavailable');
        expect(await decide(b.svc, true, j, K.revoked)).toBe(true);
        fail.clear();
        expect(await decide(s.svc, false, j, K.revoked)).toBe(false);
      }
  });

  it('DOCUMENTED RESIDUAL: a role lookup that answers "no row" without an error is indistinguishable from a real "no row"', async () => {
    // PostgREST/supabase-js only return {data:null,error:null} from maybeSingle() when the row does not exist
    // (a truncated body is a parse ERROR, which fails closed). Kept as before: legacy path = global grants.
    const s = fresh();
    const j = await jwtOf(U.cashier);
    fail.set('roles', 'partial');
    const v = await decide(s.svc, false, j, K.revoked);
    fail.clear();
    console.log(
      `RESIDUAL roles/partial legacy revoked-key decision=${String(v)}`,
    );
    expect(v).toBe(true);
  });

  it('custom role: failed tenant role lookup never falls back to anything permissive', async () => {
    setHybrid(true);
    const s = fresh();
    const j = await jwtOf(U.host);
    fail.set('roles', 'timeout');
    expect(await decide(s.svc, false, j, K.custom)).toBe('unavailable');
    fail.clear();
    expect(await decide(s.svc, false, j, K.custom)).toBe(true);
  });
});

// ═══════════════════════════════════════════════ 4. cache safety
describe('4. cache', () => {
  // Final Closure 2026-12-01 (intended change, docs/PERMISSION_SECURITY_FINAL_CLOSURE.md): cache entries are
  // fenced by the DB permission revision; during a full DB outage the revision cannot be read, so a warm
  // entry can no longer be proven current and is not used -> 503 in shadow mode too (was: served from cache).
  it('warm cache during a full DB outage: 503 in shadow and enforced mode (revision fence unreadable); recovery answers correctly', async () => {
    const s = fresh();
    const j = await jwtOf(U.cashier);
    expect(await decide(s.svc, false, j, K.cashier)).toBe(true);
    fail.set('*', 'error');
    expect(await decide(s.svc, false, j, K.cashier)).toBe('unavailable');
    expect(await decide(s.svc, false, j, K.revoked)).toBe('unavailable');
    setHybrid(true);
    expect(await decide(s.svc, false, j, K.cashier)).toBe('unavailable');
    fail.clear();
    expect(await decide(s.svc, false, j, K.cashier)).toBe(true);
  });

  it('technical failure is not cached as DENY: first call after recovery is the real answer', async () => {
    setHybrid(true);
    const s = fresh();
    const j = await jwtOf(U.cashier);
    fail.set('*', 'error');
    expect(await decide(s.svc, false, j, K.cashier)).toBe('unavailable');
    expect(s.cache.m.size).toBe(0);
    fail.clear();
    expect(await decide(s.svc, false, j, K.cashier)).toBe(true);
  });

  it('tenant role revocation while a user set is cached: invalidateRole now clears the merged user caches', async () => {
    setHybrid(true);
    const s = fresh();
    const b = freshBase();
    const j = await jwtOf(U.cashier);
    expect(await decide(s.svc, false, j, K.cashier)).toBe(true);
    expect(await decide(b.svc, true, j, K.cashier)).toBe(true);
    const r = await roleId('cashier', null);
    await q(
      `INSERT INTO tenant_role_permissions (tenant_id, role_id, permission_key, is_granted) VALUES ($1,$2,$3,false)`,
      [T_A, r, K.cashier],
    );
    try {
      await s.svc.invalidateRole('cashier', T_A);
      await b.svc.invalidateRole('cashier', T_A);
      expect(await decide(s.svc, false, j, K.cashier)).toBe(false);
      // baseline: the user's merged hybrid set still holds the revoked key
      expect(await decide(b.svc, true, j, K.cashier)).toBe(true);
      // other tenants' caches are untouched by the invalidation
      expect([...s.cache.m.keys()].some((k) => k.includes(T_B))).toBe(false);
    } finally {
      await q(
        `DELETE FROM tenant_role_permissions WHERE tenant_id=$1 AND role_id=$2 AND permission_key=$3`,
        [T_A, r, K.cashier],
      );
      await s.svc.invalidateRole('cashier', T_A);
    }
  });

  it('override write + invalidateUserPermissions (what setOverride/removeOverride do): DENY effective on the next call, and back', async () => {
    setHybrid(true);
    const s = fresh();
    const j = await jwtOf(U.granted);
    expect(await decide(s.svc, false, j, K.cashier)).toBe(true);
    await q(
      `INSERT INTO user_permissions_override (user_id, permission_key, action) VALUES ($1,$2,'DENY')`,
      [U.granted, K.cashier],
    );
    await s.svc.invalidateUserPermissions(U.granted, T_A);
    try {
      expect(await decide(s.svc, false, j, K.cashier)).toBe(false);
    } finally {
      await q(
        `UPDATE user_permissions_override SET is_active=false WHERE user_id=$1 AND permission_key=$2`,
        [U.granted, K.cashier],
      );
      await s.svc.invalidateUserPermissions(U.granted, T_A);
    }
    expect(await decide(s.svc, false, j, K.cashier)).toBe(true);
  });
});

// ═══════════════════════════════════════════════ 5. API, guard, sensitive callers
describe('5. guard and sensitive callers', () => {
  const ctx = (user: JwtPayload) =>
    ({
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    }) as unknown as ExecutionContext;
  const guard = (svc: PermissionsService, key: string) =>
    new PermissionGuard({ getAllAndOverride: () => key } as never, svc);

  it('Guard: real deny = 403, technical failure = 503 (generic body, no 401, no table name)', async () => {
    setHybrid(true);
    const s = fresh();
    const j = await jwtOf(U.denied);
    const status = async () => {
      try {
        await guard(s.svc, K.denied).canActivate(ctx(j));
        return 200;
      } catch (e) {
        return {
          code: (e as HttpException).getStatus(),
          body: (e as HttpException).getResponse(),
        };
      }
    };
    const denied = (await status()) as any;
    expect(denied.code).toBe(403);
    s.cache.m.clear();
    fail.set('user_permissions_override', 'error');
    const down = (await status()) as any;
    expect(down.code).toBe(503);
    expect(down.body).toEqual({
      code: 'PERMISSION_CHECK_UNAVAILABLE',
      message: 'Permission check is temporarily unavailable. Please retry.',
    });
    expect(JSON.stringify(down.body)).not.toContain(
      'user_permissions_override',
    );
    fail.clear();
    expect(((await status()) as any).code).toBe(403);
    const ok = await guard(s.svc, K.cashier).canActivate(
      ctx(await jwtOf(U.cashier)),
    );
    expect(ok).toBe(true);
  });

  it('shadow (legacy) mode: legacy read failure = 503 instead of a guessed decision', async () => {
    const s = fresh();
    const j = await jwtOf(U.cashier);
    fail.set('tenant_role_permissions', 'error');
    await expect(
      guard(s.svc, K.revoked).canActivate(ctx(j)),
    ).rejects.toMatchObject({ status: 503 });
  });

  it('price override: DENY on invoice.price_override + failed read => no override applied (throws 503); healthy => rejected', async () => {
    const s = fresh();
    const pr = new PriceResolutionService(null as never, s.svc, {
      resolveEffectiveRole: () => Promise.resolve(null),
    } as never);
    jest.spyOn(pr as any, 'resolveOfficialPrice').mockResolvedValue(100);
    jest.spyOn(pr as any, 'resolveEffectivePolicy').mockResolvedValue({
      allow_discount: true,
      allow_increase: true,
      max_discount_percent: 100,
      max_discount_amount: null,
      max_increase_percent: 100,
      max_increase_amount: null,
      requires_reason: false,
      requires_approval: false,
    });
    const input = {
      userId: U.denied,
      tenantId: T_A,
      branchId: A1,
      itemId: 'i',
      requestedUnitPrice: 50,
      hasInvoiceLevelDiscount: false,
      effectiveRole: {
        roleId: await roleId('manager', null),
        roleName: 'manager',
      } as never,
    };
    const healthy = await pr.resolvePrice(input);
    expect(healthy).toMatchObject({
      kind: 'rejected',
      reasonCode: 'permission_denied',
    });
    s.cache.m.clear();
    fail.set('user_permissions_override', 'error');
    await expect(pr.resolvePrice(input)).rejects.toBeInstanceOf(
      PermissionUnavailableError,
    );
    fail.clear();
  });

  it('booking / WhatsApp billing / scanner / notification single path share resolveUserPermission: failure throws (never true)', async () => {
    setHybrid(true);
    const s = fresh();
    const j = await jwtOf(U.denied);
    fail.set('user_permissions_override', 'partial');
    for (const key of ['whatsapp.manage', 'booking.manage', K.denied])
      await expect(
        resolveUserPermission(s.svc, silent, j, key),
      ).rejects.toBeInstanceOf(PermissionUnavailableError);
  });
});

// ═══════════════════════════════════════════════ 6. membership, isolation, escalation
describe('6. membership, isolation and escalation', () => {
  it('users-table failure / inactive / deleted: single path now refuses inactive/deleted and answers 503 when users is unreadable (JWT-window closure); batch refuses', async () => {
    for (const h of hybridModes) {
      setHybrid(h);
      for (const name of ['inactive', 'deleted', 'cashier']) {
        const s = fresh();
        const b = freshBase();
        const j = await jwtOf(U[name]);
        // healthy DB: inactive / deleted refused even with a valid JWT; active unchanged vs baseline
        expect(await decide(s.svc, false, j, K.cashier)).toBe(
          name === 'cashier' ? await decide(b.svc, true, j, K.cashier) : false,
        );
        fail.set('users', 'error');
        // users unreadable: the status cannot be proven => 503, never an allow
        expect(await decide(fresh().svc, false, j, K.cashier)).toBe(
          'unavailable',
        );
        const x = (
          await s.svc.resolveForUsers(T_A, [U[name]], K.cashier, {
            freshness: 'fresh',
            logger: silent,
          })
        ).get(U[name]);
        expect(x).toEqual({ allowed: false, reason: 'unresolved' });
        fail.clear();
      }
    }
  });

  it('tenant isolation: tenant B Host grants the key revoked in A; failures in A never borrow B data', async () => {
    setHybrid(true);
    const s = fresh();
    expect(await decide(s.svc, false, await jwtOf(U.hostB), K.revoked)).toBe(
      true,
    );
    const jA = await jwtOf(U.cashier);
    for (const mode of MODES) {
      fail.set('tenant_role_permissions', mode);
      expect(await decide(s.svc, false, jA, K.revoked)).not.toBe(true);
      fail.clear();
    }
    expect(await decide(s.svc, false, jA, K.revoked)).toBe(false);
  });

  it('no escalation under partial outage: a forged JWT role list cannot gain from failures', async () => {
    setHybrid(true);
    const s = fresh();
    const forged = {
      ...(await jwtOf(U.cashier)),
      roles: ['cashier', 'owner'],
    } as JwtPayload;
    for (const table of TABLES.filter((t) => t !== '*'))
      for (const mode of MODES) {
        fail.set(table, mode);
        const v = await decide(s.svc, false, forged, K.custom);
        fail.clear();
        s.cache.m.clear();
        expect(v).not.toBe(true);
      }
  });
});
