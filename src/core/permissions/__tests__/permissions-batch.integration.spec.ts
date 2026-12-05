/* eslint-disable @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-base-to-string -- raw pg rows / PostgREST shim in a DB test */
/**
 * Notification Performance P1 — batch effective permission resolution.
 * Real integration tests on an ISOLATED throw-away database (every migration up to the booking engine + the
 * legacy seed). Three engines are compared on the SAME data, settings and cache state:
 *   (1) BASELINE  — a frozen, byte-identical copy of PermissionsService + resolveUserPermission taken BEFORE
 *                   P1 (./baseline, sha256 in docs/NOTIFICATION_PERFORMANCE_P1_REPORT.md);
 *   (2) SINGLE    — the refactored single-user path (what PermissionGuard runs);
 *   (3) BATCH     — PermissionsService.resolveForUsers (cached and fresh).
 * Loopback only.
 *
 * Run: node test/local-db/run-integration.js src/core/permissions/__tests__/permissions-batch.integration.spec.ts
 */
import { Logger } from '@nestjs/common';
import { Client, Pool } from 'pg';
import * as fs from 'fs';
import * as path from 'path';
import { PermissionsService } from '../permissions.service';
import { resolveUserPermission } from '../permission-resolution.util';
import { PermissionsService as BaselineService } from './baseline/permissions.service.baseline';
import { resolveUserPermission as baselineResolve } from './baseline/permission-resolution.util.baseline';
import type { JwtPayload } from '../../../shared/types/jwt-payload.type';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const bdb = require('../../../../test/local-db/booking/booking-db.js');

const ROOT = path.resolve(__dirname, '../../../..');
const DB = `perm_batch_${Date.now().toString(36)}`;
const SEED = fs.readFileSync(
  path.join(ROOT, 'test/local-db/booking/legacy-seed.sql'),
  'utf8',
);
const LATE_RE = /^3(4[7-9]|5[0-9])_(whatsapp|notification)_/;
const T_A = 'a0000000-0000-4000-8000-000000000000';
const T_B = 'b0000000-0000-4000-8000-000000000000';
const T_QA = '9bcd3369-d664-47c8-b297-3bc9b429aacf'; // core/security/qa-tenant.ts
const A1 = 'a0000000-0000-4000-8000-0000000000a1';
const A2 = 'a0000000-0000-4000-8000-0000000000a2';

let pool: Pool;
let queries = 0;
const failTables = new Set<string>();
const silent = new Logger('test');
silent.warn = () => undefined;
silent.error = () => undefined;

let n = 0;
const uid = () => {
  n += 1;
  return `e${n.toString(16).padStart(7, '0')}-0000-4000-8000-${Date.now().toString(16).slice(-12).padStart(12, '0')}`;
};
async function q<T = any>(sql: string, p: unknown[] = []): Promise<T[]> {
  return (await pool.query(sql, p)).rows as T[];
}

/**
 * PostgREST-shaped shim over the isolated DB: exactly the query chains PermissionsService uses
 * (select / eq / neq / is / in / maybeSingle + the user_roles -> roles embed). Counts every DB round trip;
 * failTables makes reads of a table return an error (fault injection).
 */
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
          queries += 1;
          if (failTables.has(table))
            return Promise.resolve({
              data: null,
              error: { message: `injected failure on ${table}` },
            }).then(res, rej);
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
  };
}
type Engines = {
  base: BaselineService;
  single: PermissionsService;
  batch: PermissionsService;
  caches: ReturnType<typeof memCache>[];
};
function engines(): Engines {
  const caches = [memCache(), memCache(), memCache()];
  return {
    base: new BaselineService(shim() as never, caches[0] as never),
    single: new PermissionsService(shim() as never, caches[1] as never),
    batch: new PermissionsService(shim() as never, caches[2] as never),
    caches,
  };
}

/** the JWT exactly as auth.service builds it: roles = user_roles names, or [users.role] */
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
  opts: { branch?: string | null; active?: boolean } = {},
) {
  const id = uid();
  await q(
    `INSERT INTO users (id, tenant_id, branch_id, name, email, password_hash, role, is_active)
     VALUES ($1,$2,$3,'p',$4,'x',$5,$6)`,
    [
      id,
      tenant,
      opts.branch === undefined ? A1 : opts.branch,
      `${id}@perm.invalid`,
      role,
      opts.active ?? true,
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
async function override(user: string, key: string, action: 'GRANT' | 'DENY') {
  await q(
    `UPDATE user_permissions_override SET is_active=false WHERE user_id=$1 AND permission_key=$2 AND is_active`,
    [user, key],
  );
  await q(
    `INSERT INTO user_permissions_override (user_id, permission_key, action) VALUES ($1,$2,$3)`,
    [user, key, action],
  );
}

let KEYS: string[] = [];
const fixtureUsers: string[] = [];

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
  // the internal QA tenant (bypass outside production) as a real tenant row
  await c.query(
    `INSERT INTO tenants SELECT (jsonb_populate_record(NULL::tenants, to_jsonb(t) || jsonb_build_object('id', $1::text, 'name', 'QA'))).*
       FROM tenants t WHERE id = $2 ON CONFLICT DO NOTHING`,
    [T_QA, T_B],
  );
  await c.end();
  pool = new Pool({ connectionString: bdb.dbUrl(DB), max: 20 });
  pool.on('error', () => undefined);

  // keys: the ones the seeded system roles grant + a few they do not
  KEYS = (
    await q(
      `(SELECT DISTINCT permission_key k FROM role_permissions WHERE role IN ('manager','cashier','worker','inventory_clerk') AND is_granted ORDER BY 1 LIMIT 10)
       UNION (SELECT name FROM permissions WHERE resource <> 'superadmin' ORDER BY name DESC LIMIT 4)
       UNION (SELECT name FROM permissions WHERE resource = 'superadmin' ORDER BY name LIMIT 1)`,
    )
  ).map((r) => r.k as string);
  const [k0, k1, k2, k3] = KEYS;

  // tenant role overrides on a SYSTEM role (tenant A only) + two custom roles in A, and a same-named custom
  // role in B with DIFFERENT grants (cross-tenant name collision)
  await q(
    `INSERT INTO tenant_role_permissions (tenant_id, role_id, permission_key, is_granted) VALUES
       ($1,$2,$3,false),($1,$2,$4,true)`,
    [T_A, await roleId('cashier', null), k0, k3],
  );
  for (const [t, name, grants] of [
    [T_A, 'Host', [k1, k2]],
    [T_A, 'Auditor', [k3]],
    [T_B, 'Host', [k0, k3]],
  ] as [string, string, string[]][]) {
    const r = (
      await q(
        `INSERT INTO roles (tenant_id, name) VALUES ($1,$2) RETURNING id`,
        [t, name],
      )
    )[0].id;
    for (const k of grants)
      await q(
        `INSERT INTO tenant_role_permissions (tenant_id, role_id, permission_key, is_granted) VALUES ($1,$2,$3,true)`,
        [t, r, k],
      );
  }

  // the combination matrix: primary role x held roles x user overrides (tenant A)
  const primaries = [
    'owner',
    'manager',
    'cashier',
    'worker',
    'inventory_clerk',
    'none',
    'superadmin',
  ];
  const helds: [string, string | null][][] = [
    [],
    [['__primary__', null]],
    [
      ['__primary__', null],
      ['Host', T_A],
    ],
    [
      ['Host', T_A],
      ['Auditor', T_A],
    ],
    [['owner', null]],
    [['Auditor', T_A]],
  ];
  const ovs: [string, 'GRANT' | 'DENY'][][] = [
    [],
    [[k3, 'GRANT']],
    [[k1, 'DENY']],
    [
      [k1, 'DENY'],
      [k2, 'GRANT'],
    ],
    [[k3, 'DENY']], // DENY on a key a custom role grants (conflict: DENY wins)
  ];
  for (const p of primaries)
    for (const h of helds)
      for (const o of ovs) {
        const u = await addUser(T_A, p, {
          branch: fixtureUsers.length % 3 === 0 ? null : A1,
        });
        for (const [r, t] of h)
          await hold(
            u,
            r === '__primary__' ? (p === 'none' ? 'worker' : p) : r,
            t,
          );
        for (const [k, a] of o) await override(u, k, a);
        fixtureUsers.push(u);
      }
  // QA tenant + tenant B members
  fixtureUsers.push(await addUser(T_QA, 'cashier', { branch: null }));
  const bHost = await addUser(T_B, 'worker', { branch: null });
  await hold(bHost, 'Host', T_B);
}, 300000);

afterAll(async () => {
  await pool?.end();
  await bdb.dropDb(DB);
}, 60000);

afterEach(() => {
  failTables.clear();
  delete process.env.ENFORCE_HYBRID_PERMISSIONS;
});

/** run the three engines for every (user, key) of one tenant with the given cache state */
async function compareAll(tenant: string, users: string[], e: Engines) {
  const jwts = new Map<string, JwtPayload>();
  for (const u of users) jwts.set(u, await jwtOf(u));
  const mismatches: string[] = [];
  let checked = 0;
  for (const key of KEYS) {
    const cached = await e.batch.resolveForUsers(tenant, users, key, {
      logger: silent,
    });
    for (const u of users) {
      const j = jwts.get(u);
      const b = await baselineResolve(e.base, silent, j, key);
      const s = await resolveUserPermission(e.single, silent, j, key);
      const x = cached.get(u).allowed;
      checked += 1;
      if (b !== s || b !== x)
        mismatches.push(
          `${u} ${j.role}/${j.roles?.join('+')} ${key}: base=${b} single=${s} batch=${x}`,
        );
    }
  }
  return { checked, mismatches };
}

describe('1. differential: baseline == single == batch (same data, settings, cache state)', () => {
  for (const hybrid of [false, true])
    it(`full matrix, hybrid ${hybrid ? 'ENFORCED' : 'shadow'}: cold caches, then warm caches`, async () => {
      if (hybrid) process.env.ENFORCE_HYBRID_PERMISSIONS = 'true';
      const e = engines();
      const users = fixtureUsers.filter((_, i) => i < fixtureUsers.length - 1); // tenant A
      const cold = await compareAll(T_A, users, e);
      const warm = await compareAll(T_A, users, e); // second pass: every cache populated by its own engine
      console.log(
        `DIFF hybrid=${hybrid} cold=${cold.checked} warm=${warm.checked} mismatches=${cold.mismatches.length + warm.mismatches.length}`,
      );
      expect(cold.mismatches).toEqual([]);
      expect(warm.mismatches).toEqual([]);
      expect(cold.checked).toBe(users.length * KEYS.length);
      // the cache entries the single and batch engines wrote are identical (same keys, same values)
      const norm = (m: Map<string, unknown>) =>
        [...m]
          .map(([k, v]) => [k, Array.isArray(v) ? [...v].sort() : v])
          .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
      const single = norm(e.caches[1].m);
      const batch = norm(e.caches[2].m);
      for (const entry of batch) expect(single).toContainEqual(entry);
    }, 600000);

  it('fresh mode == baseline with cold caches (fresh never reads or writes a cache)', async () => {
    for (const hybrid of [false, true]) {
      if (hybrid) process.env.ENFORCE_HYBRID_PERMISSIONS = 'true';
      const e = engines();
      const users = fixtureUsers.slice(0, -1);
      let mism = 0;
      for (const key of KEYS) {
        const fresh = await e.batch.resolveForUsers(T_A, users, key, {
          freshness: 'fresh',
          logger: silent,
        });
        for (const u of users) {
          e.caches[0].m.clear(); // baseline always cold
          if (
            (await baselineResolve(e.base, silent, await jwtOf(u), key)) !==
            fresh.get(u).allowed
          )
            mism += 1;
        }
      }
      expect(mism).toBe(0);
      expect(e.caches[2].m.size).toBe(0);
    }
  }, 600000);

  it('QA tenant bypass (non-production) and superadmin: same in all three', async () => {
    const e = engines();
    const qa = fixtureUsers[fixtureUsers.length - 1];
    const r = await compareAll(T_QA, [qa], e);
    expect(r.mismatches).toEqual([]);
    const x = await e.batch.resolveForUsers(T_QA, [qa], KEYS[KEYS.length - 1], {
      logger: silent,
    });
    expect(x.get(qa)).toEqual({ allowed: true, reason: 'granted' });
  });
});

describe('2. edge cases and documented differences', () => {
  it('empty batch, duplicates, unknown id; large batch spans several chunks (> 200) with identical answers', async () => {
    const e = engines();
    expect((await e.batch.resolveForUsers(T_A, [], KEYS[0])).size).toBe(0);
    const u = fixtureUsers[3];
    const d = await e.batch.resolveForUsers(
      T_A,
      [u, u, u, '00000000-0000-4000-8000-000000000999'],
      KEYS[0],
      { logger: silent },
    );
    expect(d.size).toBe(2);
    expect(d.get('00000000-0000-4000-8000-000000000999')).toEqual({
      allowed: false,
      reason: 'not_a_member',
    });
    const many = [...fixtureUsers.slice(0, -1)];
    for (let i = 0; i < 260; i += 1)
      many.push(await addUser(T_A, i % 2 ? 'manager' : 'cashier'));
    const big = await e.batch.resolveForUsers(T_A, many, KEYS[1], {
      logger: silent,
    });
    expect(big.size).toBe(many.length);
    for (const id of many.slice(-260)) {
      const s = await resolveUserPermission(
        e.single,
        silent,
        await jwtOf(id),
        KEYS[1],
      );
      expect(big.get(id).allowed).toBe(s);
    }
  }, 300000);

  it('membership: deactivated / soft-deleted / other-tenant users are never allowed by the batch path', async () => {
    const e = engines();
    const inactive = await addUser(T_A, 'manager', { active: false });
    const deleted = await addUser(T_A, 'manager');
    await q(`UPDATE users SET deleted_at = now() WHERE id=$1`, [deleted]);
    const other = await addUser(T_B, 'owner');
    const r = await e.batch.resolveForUsers(
      T_A,
      [inactive, deleted, other],
      KEYS[0],
      { logger: silent },
    );
    expect(r.get(inactive)).toEqual({ allowed: false, reason: 'inactive' });
    expect(r.get(deleted)).toEqual({ allowed: false, reason: 'not_a_member' });
    expect(r.get(other)).toEqual({ allowed: false, reason: 'not_a_member' });
    // DOCUMENTED DIFFERENCE: the JWT-based single path has no membership notion (that is the auth layer's job)
    expect(
      await resolveUserPermission(
        e.single,
        silent,
        await jwtOf(other),
        KEYS[0],
      ),
    ).toBe(true);
  });

  it('branch move: the permission engine is branch-agnostic — answer unchanged, equal to the single path', async () => {
    const e = engines();
    const u = await addUser(T_A, 'manager', { branch: A1 });
    const before = (
      await e.batch.resolveForUsers(T_A, [u], KEYS[0], { freshness: 'fresh' })
    ).get(u);
    await q(`UPDATE users SET branch_id=$2 WHERE id=$1`, [u, A2]);
    const after = (
      await e.batch.resolveForUsers(T_A, [u], KEYS[0], { freshness: 'fresh' })
    ).get(u);
    expect(after).toEqual(before);
    expect(after.allowed).toBe(
      await resolveUserPermission(e.single, silent, await jwtOf(u), KEYS[0]),
    );
  });

  for (const table of [
    'users',
    'user_roles',
    'user_permissions_override',
    'role_permissions',
    'tenant_role_permissions',
    'roles',
  ])
    it(`fail closed: a failed read of ${table} never grants (unresolved)`, async () => {
      const e = engines();
      const users = fixtureUsers.slice(0, -1).filter((_, i) => i % 7 === 0);
      // a custom role and a not-yet-cached system role must be resolved => role reads happen
      const target = KEYS[1];
      failTables.add(table);
      const r = await e.batch.resolveForUsers(T_A, users, target, {
        freshness: 'fresh',
        logger: silent,
      });
      failTables.clear();
      const truth = await e.batch.resolveForUsers(T_A, users, target, {
        freshness: 'fresh',
        logger: silent,
      });
      let unresolved = 0;
      for (const u of users) {
        const x = r.get(u);
        if (x.reason === 'unresolved') unresolved += 1;
        // never MORE permissive than the truth
        if (x.allowed) expect(truth.get(u).allowed).toBe(true);
      }
      if (table !== 'roles') expect(unresolved).toBeGreaterThan(0);
    });
});

describe('3. freshness: changes after a cached decision', () => {
  it('override DENY written WITHOUT cache invalidation: cached batch == single (both still cached, same as the API); fresh denies', async () => {
    process.env.ENFORCE_HYBRID_PERMISSIONS = 'true';
    const e = engines();
    const u = await addUser(T_A, 'manager');
    await hold(u, 'manager', null);
    const key = (
      await q(
        `SELECT permission_key k FROM role_permissions WHERE role='manager' AND is_granted LIMIT 1`,
      )
    )[0].k;
    expect((await e.batch.resolveForUsers(T_A, [u], key)).get(u).allowed).toBe(
      true,
    );
    expect(
      await resolveUserPermission(e.single, silent, await jwtOf(u), key),
    ).toBe(true);
    await override(u, key, 'DENY'); // direct write, no invalidation
    const cachedBatch = (
      await e.batch.resolveForUsers(T_A, [u], key, { logger: silent })
    ).get(u).allowed;
    const cachedSingle = await resolveUserPermission(
      e.single,
      silent,
      await jwtOf(u),
      key,
    );
    expect(cachedBatch).toBe(cachedSingle);
    expect(
      (
        await e.batch.resolveForUsers(T_A, [u], key, {
          freshness: 'fresh',
          logger: silent,
        })
      ).get(u),
    ).toEqual({ allowed: false, reason: 'denied' });
    // after the official invalidation (what setOverride does after its write) every mode agrees immediately
    await e.batch.invalidateUserPermissions(u, T_A);
    expect(
      (await e.batch.resolveForUsers(T_A, [u], key, { logger: silent })).get(u)
        .allowed,
    ).toBe(false);
  });

  it('custom-role grant revoked and role removed from the user: fresh sees both at once', async () => {
    process.env.ENFORCE_HYBRID_PERMISSIONS = 'true';
    const e = engines();
    const host = await roleId('Host', T_A);
    const u = await addUser(T_A, 'worker');
    await hold(u, 'Host', T_A);
    const key = KEYS[1];
    const grantedByRoleOnly = !(
      await q(
        `SELECT 1 FROM role_permissions WHERE role='worker' AND permission_key=$1 AND is_granted`,
        [key],
      )
    ).length;
    expect(
      (
        await e.batch.resolveForUsers(T_A, [u], key, { freshness: 'fresh' })
      ).get(u).allowed,
    ).toBe(true);
    await q(
      `UPDATE tenant_role_permissions SET is_granted=false WHERE tenant_id=$1 AND role_id=$2 AND permission_key=$3`,
      [T_A, host, key],
    );
    if (grantedByRoleOnly)
      expect(
        (
          await e.batch.resolveForUsers(T_A, [u], key, {
            freshness: 'fresh',
            logger: silent,
          })
        ).get(u).allowed,
      ).toBe(false);
    await q(
      `UPDATE tenant_role_permissions SET is_granted=true WHERE tenant_id=$1 AND role_id=$2 AND permission_key=$3`,
      [T_A, host, key],
    );
    await q(`DELETE FROM user_roles WHERE user_id=$1`, [u]);
    if (grantedByRoleOnly)
      expect(
        (
          await e.batch.resolveForUsers(T_A, [u], key, {
            freshness: 'fresh',
            logger: silent,
          })
        ).get(u).allowed,
      ).toBe(false);
  });

  it('deactivation and tenant move are seen by both modes (membership is never cached)', async () => {
    const e = engines();
    const u = await addUser(T_A, 'manager');
    const key = (
      await q(
        `SELECT permission_key k FROM role_permissions WHERE role='manager' AND is_granted LIMIT 1`,
      )
    )[0].k;
    expect((await e.batch.resolveForUsers(T_A, [u], key)).get(u).allowed).toBe(
      true,
    );
    await q(`UPDATE users SET is_active=false WHERE id=$1`, [u]);
    expect((await e.batch.resolveForUsers(T_A, [u], key)).get(u).reason).toBe(
      'inactive',
    );
    await q(`UPDATE users SET is_active=true, tenant_id=$2 WHERE id=$1`, [
      u,
      T_B,
    ]);
    expect((await e.batch.resolveForUsers(T_A, [u], key)).get(u).reason).toBe(
      'not_a_member',
    );
  });

  it('a change between two chunks of the SAME call is applied to the later chunk (fresh: no carry-over)', async () => {
    const e = engines();
    const users: string[] = [];
    for (let i = 0; i < 205; i += 1) users.push(await addUser(T_A, 'cashier'));
    const last = users[users.length - 1];
    const key = KEYS[1];
    // deny the last user between chunk 1 and chunk 2 by intercepting the first users read of chunk 2
    let seen = 0;
    const orig = pool.query.bind(pool);
    (pool as any).query = (sql: any, args: any) => {
      if (
        typeof sql === 'string' &&
        sql.includes('FROM users t') &&
        ++seen === 2
      )
        return orig(
          `INSERT INTO user_permissions_override (user_id, permission_key, action) VALUES ($1,$2,'DENY')`,
          [last, key],
        ).then(() => orig(sql, args));
      return orig(sql, args);
    };
    process.env.ENFORCE_HYBRID_PERMISSIONS = 'true';
    try {
      const r = await e.batch.resolveForUsers(T_A, users, key, {
        freshness: 'fresh',
        logger: silent,
      });
      expect(r.get(last).allowed).toBe(false);
    } finally {
      (pool as any).query = orig;
    }
  });
});

describe('4. security', () => {
  it('no cross-tenant leak: same-named custom role in B grants other keys; B cache entries never answer A', async () => {
    const e = engines();
    const [k0] = KEYS;
    const aHost = await addUser(T_A, 'worker');
    await hold(aHost, 'Host', T_A);
    const bHost = await addUser(T_B, 'worker');
    await hold(bHost, 'Host', T_B);
    process.env.ENFORCE_HYBRID_PERMISSIONS = 'true';
    // warm B first
    expect(
      (await e.batch.resolveForUsers(T_B, [bHost], k0)).get(bHost).allowed,
    ).toBe(
      await resolveUserPermission(e.single, silent, await jwtOf(bHost), k0),
    );
    const a = (await e.batch.resolveForUsers(T_A, [aHost, bHost], k0)).get(
      aHost,
    );
    expect(a.allowed).toBe(
      await baselineResolve(e.base, silent, await jwtOf(aHost), k0),
    );
    expect(
      (await e.batch.resolveForUsers(T_A, [aHost, bHost], k0)).get(bHost)
        .reason,
    ).toBe('not_a_member');
  });

  it('no leak between users in one batch: each user gets exactly their own overrides', async () => {
    process.env.ENFORCE_HYBRID_PERMISSIONS = 'true';
    const e = engines();
    const key = (
      await q(
        `SELECT permission_key k FROM role_permissions WHERE role='manager' AND is_granted LIMIT 1`,
      )
    )[0].k;
    const denied = await addUser(T_A, 'manager');
    await hold(denied, 'manager', null);
    await override(denied, key, 'DENY');
    const plain = await addUser(T_A, 'manager');
    await hold(plain, 'manager', null);
    const granted = await addUser(T_A, 'none');
    await override(granted, key, 'GRANT');
    const r = await e.batch.resolveForUsers(
      T_A,
      [denied, plain, granted],
      key,
      { freshness: 'fresh', logger: silent },
    );
    expect(r.get(denied).allowed).toBe(false); // DENY not bypassed
    expect(r.get(plain).allowed).toBe(true);
    expect(r.get(granted).allowed).toBe(true);
  });

  it('identity comes from the DB only: the API takes ids, never a role; a user cannot be elevated by the batch', async () => {
    const e = engines();
    const cashier = await addUser(T_A, 'cashier');
    const platformKey = KEYS[KEYS.length - 1]; // resource = superadmin
    const r = await e.batch.resolveForUsers(T_A, [cashier], platformKey, {
      logger: silent,
    });
    expect(r.get(cashier).allowed).toBe(
      await baselineResolve(e.base, silent, await jwtOf(cashier), platformKey),
    );
    // a user whose role does not grant a key is not granted it by the batch (same answer as the baseline)
    const nobody = await addUser(T_A, 'none'); // role 'none' grants nothing
    const notGranted = (
      await q(
        `SELECT name k FROM permissions WHERE name NOT IN (SELECT permission_key FROM role_permissions WHERE role='none' AND is_granted) LIMIT 1`,
      )
    )[0].k;
    expect(
      (
        await e.batch.resolveForUsers(T_A, [nobody], notGranted, {
          logger: silent,
        })
      ).get(nobody),
    ).toEqual({ allowed: false, reason: 'denied' });
    expect(
      await baselineResolve(e.base, silent, await jwtOf(nobody), notGranted),
    ).toBe(false);
    expect(PermissionsService.prototype.resolveForUsers.length).toBe(3); // (tenantId, userIds, key[, options])
  });
});

describe('5. performance: single path vs batch (100 / 500 / 1000 / 5000 users)', () => {
  const sizes = [100, 500, 1000, 5000];
  const pop: string[] = [];
  beforeAll(async () => {
    // 20 custom roles in tenant A, each granting 3 keys
    for (let i = 0; i < 20; i += 1) {
      const r = (
        await q(
          `INSERT INTO roles (tenant_id, name) VALUES ($1,$2) RETURNING id`,
          [T_A, `Perf${i}`],
        )
      )[0].id;
      for (const k of KEYS.slice(i % 8, (i % 8) + 3))
        await q(
          `INSERT INTO tenant_role_permissions (tenant_id, role_id, permission_key, is_granted) VALUES ($1,$2,$3,true) ON CONFLICT DO NOTHING`,
          [T_A, r, k],
        );
    }
    const roles = ['manager', 'cashier', 'worker', 'inventory_clerk'];
    const rows: string[] = [];
    const args: unknown[] = [];
    for (let i = 0; i < 5000; i += 1) {
      const id = uid();
      pop.push(id);
      args.push(
        id,
        `${id}@perf.invalid`,
        roles[i % 4],
        i % 9 === 0 ? null : i % 2 ? A1 : A2,
      );
      const b = args.length;
      rows.push(`($${b - 3},'${T_A}',$${b},'p',$${b - 2},'x',$${b - 1},true)`);
      if (rows.length === 1000) {
        await q(
          `INSERT INTO users (id, tenant_id, branch_id, name, email, password_hash, role, is_active) VALUES ${rows.join(',')}`,
          args,
        );
        rows.length = 0;
        args.length = 0;
      }
    }
    await q(
      `INSERT INTO user_roles (user_id, role_id, is_primary)
       SELECT u.id, r.id, false FROM users u JOIN roles r ON r.tenant_id IS NULL AND r.name = u.role
        WHERE u.email LIKE '%@perf.invalid'`,
    );
    // 25 % also hold one of the 20 custom roles; 5 % carry a user override
    await q(
      `INSERT INTO user_roles (user_id, role_id, is_primary)
       SELECT u.id, (SELECT id FROM roles WHERE tenant_id = $1 AND name = 'Perf' || (abs(hashtext(u.id::text)) % 20)), false
         FROM users u WHERE u.email LIKE '%@perf.invalid' AND abs(hashtext(u.id::text)) % 4 = 0`,
      [T_A],
    );
    await q(
      `INSERT INTO user_permissions_override (user_id, permission_key, action)
       SELECT u.id, $1, CASE WHEN abs(hashtext(u.id::text)) % 2 = 0 THEN 'DENY' ELSE 'GRANT' END
         FROM users u WHERE u.email LIKE '%@perf.invalid' AND abs(hashtext(u.id::text)) % 20 = 1`,
      [KEYS[1]],
    );
    await q(`ANALYZE`);
  }, 300000);

  const stat = async () => {
    await q(`SELECT pg_stat_force_next_flush()`).catch(() => undefined);
    await q(`SELECT pg_stat_clear_snapshot()`);
    return (
      await q(
        `SELECT xact_commit + xact_rollback x, tup_returned r, tup_fetched f, blks_read + blks_hit b FROM pg_stat_database WHERE datname = current_database()`,
      )
    )[0];
  };
  async function measure(
    label: string,
    size: number,
    fn: () => Promise<Map<string, boolean>>,
  ) {
    if (global.gc) global.gc();
    const s0 = await stat();
    const h0 = process.memoryUsage().heapUsed;
    queries = 0;
    const t0 = process.hrtime.bigint();
    const res = await fn();
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    const q0 = queries;
    const s1 = await stat();
    const row = {
      label,
      size,
      queries: q0,
      queries_per_user: +(q0 / size).toFixed(3),
      ms: Math.round(ms),
      ms_per_user: +(ms / size).toFixed(3),
      heap_delta_mb: +((process.memoryUsage().heapUsed - h0) / 1048576).toFixed(
        1,
      ),
      db_tuples_read: Number(s1.r) - Number(s0.r) + Number(s1.f) - Number(s0.f),
      db_blocks: Number(s1.b) - Number(s0.b),
      allowed: [...res.values()].filter(Boolean).length,
    };
    console.log('PERF ' + JSON.stringify(row));
    return res;
  }

  for (const size of sizes)
    it(`${size} users: single (cold/warm) vs batch cached (cold/warm) vs fresh — same answers`, async () => {
      process.env.ENFORCE_HYBRID_PERMISSIONS = 'true'; // hybrid path active = most queries (worst case)
      const users = pop.slice(0, size);
      const key = KEYS[1];
      const e = engines();
      const jwts = new Map<string, JwtPayload>();
      for (const u of users) jwts.set(u, await jwtOf(u)); // auth layer, outside the measurement
      const single = async () => {
        const m = new Map<string, boolean>();
        for (const u of users)
          m.set(
            u,
            await resolveUserPermission(e.single, silent, jwts.get(u), key),
          );
        return m;
      };
      const batch = (freshness: 'cached' | 'fresh') => async () =>
        new Map(
          [
            ...(await e.batch.resolveForUsers(T_A, users, key, {
              freshness,
              logger: silent,
            })),
          ].map(([k, v]) => [k, v.allowed]),
        );
      const sCold = await measure('single_cold', size, single);
      const sWarm = await measure('single_warm', size, single);
      const bCold = await measure('batch_cached_cold', size, batch('cached'));
      const bWarm = await measure('batch_cached_warm', size, batch('cached'));
      const bFresh = await measure('batch_fresh', size, batch('fresh'));
      for (const u of users) {
        expect(bCold.get(u)).toBe(sCold.get(u));
        expect(bWarm.get(u)).toBe(sWarm.get(u));
        expect(bFresh.get(u)).toBe(sCold.get(u));
      }
    }, 900000);

  it('effect of the number of DISTINCT roles in a batch (fresh): 1 vs 4 vs 24', async () => {
    const e = engines();
    const key = KEYS[1];
    const oneRole = pop.filter((_, i) => i % 4 === 0).slice(0, 1000); // all manager (+ some custom)
    const plain = (
      await q(
        `SELECT id FROM users WHERE email LIKE '%@perf.invalid' AND role='manager' AND id NOT IN (SELECT user_id FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE r.tenant_id IS NOT NULL) LIMIT 1000`,
      )
    ).map((r) => r.id as string);
    for (const [label, set] of [
      ['1_role', plain],
      ['mixed_roles', oneRole],
      ['all_24_roles', pop.slice(0, 1000)],
    ] as [string, string[]][]) {
      await measure(
        `fresh_${label}`,
        set.length,
        async () =>
          new Map(
            [
              ...(await e.batch.resolveForUsers(T_A, set, key, {
                freshness: 'fresh',
                logger: silent,
              })),
            ].map(([k, v]) => [k, v.allowed]),
          ),
      );
    }
  }, 300000);
});
