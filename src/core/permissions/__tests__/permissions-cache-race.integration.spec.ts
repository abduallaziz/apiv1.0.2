/* eslint-disable @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return -- raw pg rows / PostgREST shim in a DB test */
/**
 * Permission Security Final Closure (2026-12-01) — permission cache races + missing role row.
 * Isolated throw-away DB with every migration incl. 357 (permission revision triggers). Loopback only.
 * The race is forced deterministically: a request's DB read completes, then the request is parked
 * BEFORE it writes the cache; meanwhile the admin change commits and the cache is invalidated; then the
 * parked request finishes and writes what it read. A shared in-memory store plays Redis (several
 * PermissionsService instances on it = several servers / workers).
 *
 * Run: node test/local-db/run-integration.js src/core/permissions/__tests__/permissions-cache-race.integration.spec.ts
 */
import { Logger } from '@nestjs/common';
import { Client, Pool } from 'pg';
import * as fs from 'fs';
import * as path from 'path';
import { PermissionsService } from '../permissions.service';
import { resolveUserPermission } from '../permission-resolution.util';
import type { JwtPayload } from '../../../shared/types/jwt-payload.type';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const bdb = require('../../../../test/local-db/booking/booking-db.js');

const ROOT = path.resolve(__dirname, '../../../..');
const DB = `perm_race_${Date.now().toString(36)}`;
const SEED = fs.readFileSync(
  path.join(ROOT, 'test/local-db/booking/legacy-seed.sql'),
  'utf8',
);
const LATE_RE = /^3(4[7-9]|5[0-9])_(whatsapp|notification)_/;
const T_A = 'a0000000-0000-4000-8000-000000000000';
const KEY = 'race.test_key';

let pool: Pool;
const silent = new Logger('race');
silent.warn = () => undefined;
silent.error = () => undefined;
silent.log = () => undefined;
async function q<T = any>(sql: string, p: unknown[] = []): Promise<T[]> {
  return (await pool.query(sql, p)).rows as T[];
}

// ── fault / park hooks ──
let parkAfter: { table: string; gate: Promise<void>; hit: () => void } | null =
  null;
let rpcDown = false;
let queries = 0;

function shim() {
  return {
    rpc(fn: string, args: Record<string, unknown>) {
      queries += 1;
      if (rpcDown)
        return Promise.resolve({
          data: null,
          error: { message: 'injected rpc failure' },
        });
      const names = Object.keys(args);
      return pool
        .query(
          `SELECT ${fn}(${names.map((k, i) => `${k} => $${i + 1}`).join(',')}) AS v`,
          names.map((k) => args[k]),
        )
        .then(
          (r) => ({ data: r.rows[0].v, error: null }),
          (e: Error) => ({ data: null, error: { message: e.message } }),
        );
    },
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
            .then(async (r) => {
              const out = {
                data: single ? (r.rows[0] ?? null) : r.rows,
                error: null,
              };
              // the read is DONE (old data in hand); park before the caller caches it
              if (parkAfter && parkAfter.table === table) {
                const p = parkAfter;
                parkAfter = null;
                p.hit();
                await p.gate;
              }
              return out;
            })
            .then(res, rej);
        },
      };
      return b;
    },
  };
}

/** Redis stand-in with RedisCacheService semantics (failures swallowed: get => null, set/del no-op) */
function sharedStore() {
  const m = new Map<string, unknown>();
  let down = false;
  const api = {
    m,
    setDown: (d: boolean) => (down = d),
    get: (k: string) =>
      Promise.resolve(down ? null : ((m.get(k) as any) ?? null)),
    set: (k: string, v: unknown) => {
      if (!down) m.set(k, v);
      return Promise.resolve();
    },
    del: (k: string) => {
      if (!down) m.delete(k);
      return Promise.resolve();
    },
    delByPrefix: (prefix: string) => {
      if (down) return Promise.resolve();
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
  return api;
}
const server = (store: ReturnType<typeof sharedStore>) =>
  new PermissionsService(shim() as never, store as never);

function park(table: string) {
  let release!: () => void;
  let hit!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const reached = new Promise<void>((r) => (hit = r));
  parkAfter = { table, gate, hit };
  return { release, reached };
}

let n = 0;
const uid = () => {
  n += 1;
  return `e${n.toString(16).padStart(7, '0')}-0000-4000-8000-${Date.now().toString(16).slice(-12).padStart(12, '0')}`;
};
const roleId = async (name: string, tenant: string | null) =>
  (
    await q(
      `SELECT id FROM roles WHERE name=$1 AND tenant_id IS NOT DISTINCT FROM $2`,
      [name, tenant],
    )
  )[0]?.id as string;
async function addUser(role = 'cashier', heldRole?: string) {
  const id = uid();
  await q(
    `INSERT INTO users (id, tenant_id, name, email, password_hash, role, is_active)
     VALUES ($1,$2,'r',$3,'x',$4,true)`,
    [id, T_A, `${id}@race.invalid`, role],
  );
  if (heldRole)
    await q(
      `INSERT INTO user_roles (user_id, role_id, is_primary) VALUES ($1,$2,true)`,
      [id, heldRole],
    );
  return id;
}
const jwt = (id: string, role: string, roles: string[]): JwtPayload =>
  ({ sub: id, role, roles, tenant_id: T_A }) as JwtPayload;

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
  await bdb.applyFiles(
    c,
    all.filter((m: any) => bdb.BOOKING_RE.test(m.f)),
  );
  await bdb.applyFiles(
    c,
    all.filter((m: any) => LATE_RE.test(m.f)),
  );
  await c.end();
  pool = new Pool({ connectionString: bdb.dbUrl(DB), max: 10 });
  pool.on('error', () => undefined);
  await q(
    `INSERT INTO permissions (name, resource, action) VALUES ($1,'race','test') ON CONFLICT DO NOTHING`,
    [KEY],
  );
  await q(
    `INSERT INTO role_permissions (role, permission_key, is_granted) VALUES ('cashier',$1,true)
     ON CONFLICT (role, permission_key) DO UPDATE SET is_granted = true`,
    [KEY],
  );
}, 600_000);

afterAll(async () => {
  await pool?.end();
  await bdb.dropDb(DB);
});

afterEach(async () => {
  parkAfter = null;
  rpcDown = false;
  await q(
    `DELETE FROM tenant_role_permissions WHERE tenant_id=$1 AND permission_key=$2`,
    [T_A, KEY],
  );
});

/**
 * The 4-step race of the brief, on a cold cache:
 *  1. request A reads the permission data (old: ALLOW) and is parked before caching it
 *  2. admin change commits   3. the cache is invalidated (by `invalidate`)
 *  4. A resumes and writes its old set; then a NEW request (maybe on another server) checks.
 */
async function race(opts: {
  parkOn: string;
  check: (svc: PermissionsService) => Promise<boolean>;
  change: () => Promise<void>;
  invalidate: (svc: PermissionsService) => Promise<void>;
  store?: ReturnType<typeof sharedStore>;
}) {
  const store = opts.store ?? sharedStore();
  const s1 = server(store); // server 1 (stale reader)
  const s2 = server(store); // server 2 (admin write + the later request)
  const p = park(opts.parkOn);
  const first = opts.check(s1);
  await p.reached;
  await opts.change();
  await opts.invalidate(s2);
  p.release();
  const firstAnswer = await first;
  const after = await opts.check(s2);
  const afterSameServer = await opts.check(s1);
  return { firstAnswer, after, afterSameServer, store };
}

describe('permission cache races (stale write-back after invalidation)', () => {
  it('DENY override added during an in-flight check: no stale ALLOW afterwards (hybrid path, 2 servers)', async () => {
    const u = await addUser('cashier', await roleId('cashier', null));
    const r = await race({
      parkOn: 'user_permissions_override',
      check: (s) => s.hasPermissionForUser(u, KEY, T_A),
      change: () =>
        q(
          `INSERT INTO user_permissions_override (user_id, permission_key, action) VALUES ($1,$2,'DENY')`,
          [u, KEY],
        ).then(() => undefined),
      invalidate: (s) => s.invalidateUserPermissions(u, T_A),
    });
    expect(r.firstAnswer).toBe(true); // started before the change: may still answer the old value
    expect(r.after).toBe(false);
    expect(r.afterSameServer).toBe(false);
  });

  it('permission revoked from a system role (tenant layer) during an in-flight check: legacy role cache', async () => {
    await addUser('cashier');
    const r = await race({
      parkOn: 'tenant_role_permissions',
      check: (s) => s.hasPermission('cashier', KEY, T_A),
      change: async () => {
        await q(
          `INSERT INTO tenant_role_permissions (tenant_id, role_id, permission_key, is_granted) VALUES ($1,$2,$3,false)`,
          [T_A, await roleId('cashier', null), KEY],
        );
      },
      invalidate: (s) => s.invalidateRole('cashier', T_A),
    });
    expect(r.after).toBe(false);
    expect(r.afterSameServer).toBe(false);
  });

  it('custom role edited (grant removed) during an in-flight check: hybrid user cache', async () => {
    const [{ id: custom }] = await q(
      `INSERT INTO roles (tenant_id, name, is_system) VALUES ($1,$2,false) RETURNING id`,
      [T_A, `race_custom_${n}`],
    );
    await q(
      `INSERT INTO tenant_role_permissions (tenant_id, role_id, permission_key, is_granted) VALUES ($1,$2,$3,true)`,
      [T_A, custom, KEY],
    );
    const u = await addUser('worker', custom);
    const r = await race({
      parkOn: 'user_permissions_override',
      check: (s) => s.hasPermissionForUser(u, KEY, T_A),
      change: () =>
        q(
          `UPDATE tenant_role_permissions SET is_granted=false WHERE tenant_id=$1 AND role_id=$2 AND permission_key=$3`,
          [T_A, custom, KEY],
        ).then(() => undefined),
      invalidate: async (s) => {
        const [{ name }] = await q(`SELECT name FROM roles WHERE id=$1`, [
          custom,
        ]);
        await s.invalidateRole(name, T_A);
      },
    });
    expect(r.after).toBe(false);
    expect(r.afterSameServer).toBe(false);
  });

  it('membership removed (user_roles row deleted) during an in-flight check', async () => {
    const [{ id: custom }] = await q(
      `INSERT INTO roles (tenant_id, name, is_system) VALUES ($1,$2,false) RETURNING id`,
      [T_A, `race_member_${n}`],
    );
    await q(
      `INSERT INTO tenant_role_permissions (tenant_id, role_id, permission_key, is_granted) VALUES ($1,$2,$3,true)`,
      [T_A, custom, KEY],
    );
    const u = await addUser('worker', await roleId('worker', null));
    await q(
      `INSERT INTO user_roles (user_id, role_id, is_primary) VALUES ($1,$2,false)`,
      [u, custom],
    );
    const r = await race({
      parkOn: 'user_permissions_override',
      check: (s) => s.hasPermissionForUser(u, KEY, T_A),
      change: () =>
        q(`DELETE FROM user_roles WHERE user_id=$1 AND role_id=$2`, [
          u,
          custom,
        ]).then(() => undefined),
      invalidate: (s) => s.invalidateUserPermissions(u, T_A),
    });
    expect(r.after).toBe(false);
    expect(r.afterSameServer).toBe(false);
  });

  it('Redis down while invalidating (delete lost), Redis back with the old entry: old ALLOW not used', async () => {
    const u = await addUser('cashier', await roleId('cashier', null));
    const store = sharedStore();
    const s = server(store);
    expect(await s.hasPermissionForUser(u, KEY, T_A)).toBe(true); // warm
    expect(await s.hasPermission('cashier', KEY, T_A)).toBe(true); // warm
    store.setDown(true);
    await q(
      `INSERT INTO user_permissions_override (user_id, permission_key, action) VALUES ($1,$2,'DENY')`,
      [u, KEY],
    );
    await q(
      `INSERT INTO tenant_role_permissions (tenant_id, role_id, permission_key, is_granted) VALUES ($1,$2,$3,false)`,
      [T_A, await roleId('cashier', null), KEY],
    );
    await s.invalidateUserPermissions(u, T_A); // lost
    await s.invalidateRole('cashier', T_A); // lost
    // during the outage: computed from the DB
    expect(await s.hasPermissionForUser(u, KEY, T_A)).toBe(false);
    expect(await s.hasPermission('cashier', KEY, T_A)).toBe(false);
    store.setDown(false); // recovery: the pre-change entries are still in the store
    expect(store.m.size).toBeGreaterThan(0);
    expect(await s.hasPermissionForUser(u, KEY, T_A)).toBe(false);
    expect(await s.hasPermission('cashier', KEY, T_A)).toBe(false);
  });

  it('the full guard decision after the race (enforced hybrid) is DENY', async () => {
    const prev = process.env.ENFORCE_HYBRID_PERMISSIONS;
    process.env.ENFORCE_HYBRID_PERMISSIONS = 'true';
    try {
      const u = await addUser('cashier', await roleId('cashier', null));
      const store = sharedStore();
      await race({
        store,
        parkOn: 'user_permissions_override',
        check: (s) => s.hasPermissionForUser(u, KEY, T_A),
        change: () =>
          q(
            `INSERT INTO user_permissions_override (user_id, permission_key, action) VALUES ($1,$2,'DENY')`,
            [u, KEY],
          ).then(() => undefined),
        invalidate: (s) => s.invalidateUserPermissions(u, T_A),
      });
      expect(
        await resolveUserPermission(
          server(store),
          silent,
          jwt(u, 'cashier', ['cashier']),
          KEY,
        ),
      ).toBe(false);
    } finally {
      if (prev === undefined) delete process.env.ENFORCE_HYBRID_PERMISSIONS;
      else process.env.ENFORCE_HYBRID_PERMISSIONS = prev;
    }
  });

  it('batch path (P1, cached mode) after the race: same answer as the single path', async () => {
    const u = await addUser('cashier', await roleId('cashier', null));
    const r = await race({
      parkOn: 'user_permissions_override',
      check: (s) => s.hasPermissionForUser(u, KEY, T_A),
      change: () =>
        q(
          `INSERT INTO user_permissions_override (user_id, permission_key, action) VALUES ($1,$2,'DENY')`,
          [u, KEY],
        ).then(() => undefined),
      invalidate: (s) => s.invalidateUserPermissions(u, T_A),
    });
    const batch = await server(r.store).resolveForUsers(T_A, [u], KEY, {
      logger: silent,
    });
    // shadow mode: legacy (role) decides => the role still grants it; the point is the hybrid half
    // is not the stale cached set: enforce it to make the hybrid half decide.
    const prev = process.env.ENFORCE_HYBRID_PERMISSIONS;
    process.env.ENFORCE_HYBRID_PERMISSIONS = 'true';
    try {
      const enforced = await server(r.store).resolveForUsers(T_A, [u], KEY, {
        logger: silent,
      });
      expect(enforced.get(u)?.allowed).toBe(false);
    } finally {
      if (prev === undefined) delete process.env.ENFORCE_HYBRID_PERMISSIONS;
      else process.env.ENFORCE_HYBRID_PERMISSIONS = prev;
    }
    expect(batch.get(u)?.reason).not.toBe('unresolved');
  });

  it('deactivated / soft-deleted user: batch path refuses (reads users fresh, never cached)', async () => {
    const u = await addUser('cashier', await roleId('cashier', null));
    const s = server(sharedStore());
    expect(
      (await s.resolveForUsers(T_A, [u], KEY, { logger: silent })).get(u)
        ?.allowed,
    ).toBe(true);
    await q(`UPDATE users SET is_active=false WHERE id=$1`, [u]);
    expect(
      (await s.resolveForUsers(T_A, [u], KEY, { logger: silent })).get(u)
        ?.reason,
    ).toBe('inactive');
    await q(`UPDATE users SET is_active=true, deleted_at=now() WHERE id=$1`, [
      u,
    ]);
    expect(
      (await s.resolveForUsers(T_A, [u], KEY, { logger: silent })).get(u)
        ?.reason,
    ).toBe('not_a_member');
  });
});

describe('revision unavailable / deployment namespaces', () => {
  it('revision read fails: answers from the DB, caches nothing', async () => {
    const u = await addUser('cashier', await roleId('cashier', null));
    const store = sharedStore();
    const s = server(store);
    rpcDown = true;
    expect(await s.hasPermissionForUser(u, KEY, T_A)).toBe(true);
    expect(await s.hasPermission('cashier', KEY, T_A)).toBe(true);
    expect(
      [...store.m.keys()].filter((k) => k.startsWith('permissions:')),
    ).toEqual([]);
    await q(
      `INSERT INTO user_permissions_override (user_id, permission_key, action) VALUES ($1,$2,'DENY')`,
      [u, KEY],
    );
    expect(await s.hasPermissionForUser(u, KEY, T_A)).toBe(false);
  });

  it('an ALLOW written under the pre-fix key namespace (old version) is never read', async () => {
    const u = await addUser('cashier', await roleId('cashier', null));
    await q(
      `INSERT INTO user_permissions_override (user_id, permission_key, action) VALUES ($1,$2,'DENY')`,
      [u, KEY],
    );
    await q(
      `INSERT INTO tenant_role_permissions (tenant_id, role_id, permission_key, is_granted) VALUES ($1,$2,$3,false)`,
      [T_A, await roleId('cashier', null), KEY],
    );
    const store = sharedStore();
    // poisoned entries exactly as the old code keys them
    store.m.set(`permissions:user:${u}:tenant:${T_A}`, [KEY]);
    store.m.set(`permissions:tenant:${T_A}:role:cashier`, [KEY]);
    const s = server(store);
    expect(await s.hasPermissionForUser(u, KEY, T_A)).toBe(false);
    expect(await s.hasPermission('cashier', KEY, T_A)).toBe(false);
  });

  it('invalidation still deletes the old-namespace keys (mixed old/new fleet during a rolling deploy)', async () => {
    const u = uid();
    const store = sharedStore();
    store.m.set(`permissions:user:${u}:tenant:${T_A}`, [KEY]);
    store.m.set(`permissions:tenant:${T_A}:role:cashier`, [KEY]);
    store.m.set(`permissions:user:other:tenant:${T_A}`, [KEY]);
    const s = server(store);
    await s.invalidateUserPermissions(u, T_A);
    expect(store.m.has(`permissions:user:${u}:tenant:${T_A}`)).toBe(false);
    await s.invalidateRole('cashier', T_A);
    expect(store.m.has(`permissions:tenant:${T_A}:role:cashier`)).toBe(false);
    expect(store.m.has(`permissions:user:other:tenant:${T_A}`)).toBe(false);
  });
});

describe('missing role row (roles table)', () => {
  it('a system role row cannot be removed while a tenant layer references it (FK RESTRICT)', async () => {
    await q(
      `INSERT INTO tenant_role_permissions (tenant_id, role_id, permission_key, is_granted) VALUES ($1,$2,$3,false)`,
      [T_A, await roleId('cashier', null), KEY],
    );
    await expect(
      q(`DELETE FROM roles WHERE name='cashier' AND tenant_id IS NULL`),
    ).rejects.toMatchObject({
      code: expect.stringMatching(/^(23001|23503)$/),
    });
  });

  it('a custom role row cannot be removed while a user still holds it (FK RESTRICT)', async () => {
    const [{ id: custom }] = await q(
      `INSERT INTO roles (tenant_id, name, is_system) VALUES ($1,$2,false) RETURNING id`,
      [T_A, `race_held_${n}`],
    );
    await addUser('worker', custom);
    await expect(
      q(`DELETE FROM roles WHERE id=$1`, [custom]),
    ).rejects.toMatchObject({
      // RESTRICT reports 23001 on some PostgreSQL versions, 23503 on others: same meaning
      code: expect.stringMatching(/^(23001|23503)$/),
    });
  });

  it('deleted custom role (app flow: overrides removed, then the row): grants nothing', async () => {
    const name = `race_gone_${n}`;
    const [{ id: custom }] = await q(
      `INSERT INTO roles (tenant_id, name, is_system) VALUES ($1,$2,false) RETURNING id`,
      [T_A, name],
    );
    await q(
      `INSERT INTO tenant_role_permissions (tenant_id, role_id, permission_key, is_granted) VALUES ($1,$2,$3,true)`,
      [T_A, custom, KEY],
    );
    const s = server(sharedStore());
    expect(await s.hasPermission(name, KEY, T_A)).toBe(true);
    await q(`DELETE FROM tenant_role_permissions WHERE role_id=$1`, [custom]);
    await q(`DELETE FROM roles WHERE id=$1`, [custom]);
    await s.invalidateRole(name, T_A);
    expect(await s.hasPermission(name, KEY, T_A)).toBe(false);
  });
});

describe('performance of the fenced cache (hit path)', () => {
  it('measures round trips and latency per check, warm cache', async () => {
    const u = await addUser('cashier', await roleId('cashier', null));
    const s = server(sharedStore());
    await resolveUserPermission(s, silent, jwt(u, 'cashier', ['cashier']), KEY);
    const N = 300;
    queries = 0;
    const t0 = process.hrtime.bigint();
    for (let i = 0; i < N; i++)
      await resolveUserPermission(
        s,
        silent,
        jwt(u, 'cashier', ['cashier']),
        KEY,
      );
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;

    console.log(
      `[perf] warm guard check: ${(queries / N).toFixed(2)} DB round trips/check, ${(ms / N).toFixed(3)} ms/check (N=${N})`,
    );
    expect(queries / N).toBeLessThanOrEqual(3);
  });
});
