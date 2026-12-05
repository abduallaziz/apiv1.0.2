/* eslint-disable @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return -- raw pg rows / PostgREST shim in a DB test */
/**
 * Permission JWT-window closure (2026-12-03) — a deactivated / deleted / moved user is refused while its
 * JWT is still valid. Same isolated-DB harness as permissions-cache-race.integration.spec.ts.
 * Isolated throw-away DB with every migration incl. 357 (permission revision triggers). Loopback only.
 * The race is forced deterministically: a request's DB read completes, then the request is parked
 * BEFORE it writes the cache; meanwhile the admin change commits and the cache is invalidated; then the
 * parked request finishes and writes what it read. A shared in-memory store plays Redis (several
 * PermissionsService instances on it = several servers / workers).
 *
 * Run: node test/local-db/run-integration.js src/core/permissions/__tests__/permissions-jwt-window.integration.spec.ts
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
const DB = `perm_jwtw_${Date.now().toString(36)}`;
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
let usersDown = false;
let usersReads = 0;
let rpcReads = 0;

function shim() {
  return {
    rpc(fn: string, args: Record<string, unknown>) {
      rpcReads += 1;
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
          if (table === 'users') usersReads += 1;
          if (table === 'users' && usersDown)
            return Promise.resolve({
              data: null,
              error: { message: 'injected users failure' },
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
  usersDown = false;
  await q(
    `DELETE FROM tenant_role_permissions WHERE tenant_id=$1 AND permission_key=$2`,
    [T_A, KEY],
  );
});

const logger = silent;
const check = (svc: PermissionsService, id: string) =>
  resolveUserPermission(svc, logger, jwt(id, 'cashier', ['cashier']), KEY);

describe('JWT window: inactive / deleted / moved users are refused with a still-valid token', () => {
  it('active member is allowed; a warm repeat does no users read', async () => {
    const u = await addUser('cashier', await roleId('cashier', null));
    const svc = server(sharedStore());
    expect(await check(svc, u)).toBe(true);
    const before = usersReads;
    expect(await check(svc, u)).toBe(true);
    expect(usersReads).toBe(before);
  });

  it('one revision read per request: a warm guard check = 1 token read + 0 users read (was 3 token reads)', async () => {
    const u = await addUser('cashier', await roleId('cashier', null));
    const svc = server(sharedStore());
    expect(await check(svc, u)).toBe(true); // cold: fills the caches
    const [r0, u0] = [rpcReads, usersReads];
    expect(await check(svc, u)).toBe(true);
    expect(rpcReads - r0).toBe(1);
    expect(usersReads - u0).toBe(0);
  });

  it('deactivation takes effect on the next request, on every server, even with a warm cache', async () => {
    const u = await addUser('cashier', await roleId('cashier', null));
    const store = sharedStore();
    const s1 = server(store);
    const s2 = server(store);
    expect(await check(s1, u)).toBe(true);
    expect(await check(s2, u)).toBe(true);
    await q(`UPDATE users SET is_active=false WHERE id=$1`, [u]);
    expect(await check(s1, u)).toBe(false);
    expect(await check(s2, u)).toBe(false);
  });

  it('soft delete and tenant move are refused too; reactivation is allowed again', async () => {
    const u = await addUser('cashier', await roleId('cashier', null));
    const svc = server(sharedStore());
    expect(await check(svc, u)).toBe(true);
    await q(`UPDATE users SET deleted_at=now() WHERE id=$1`, [u]);
    expect(await check(svc, u)).toBe(false);
    await q(`UPDATE users SET deleted_at=NULL WHERE id=$1`, [u]);
    expect(await check(svc, u)).toBe(true);
    // a JWT minted for another tenant never matches this user's row
    expect(
      await resolveUserPermission(
        svc,
        logger,
        {
          sub: u,
          role: 'cashier',
          roles: ['cashier'],
          tenant_id: 'b0000000-0000-4000-8000-000000000000',
        } as JwtPayload,
        KEY,
      ),
    ).toBe(false);
  });

  it('unknown user id is refused', async () => {
    expect(await check(server(sharedStore()), uid())).toBe(false);
  });

  it('race: an in-flight ACTIVE read cannot be cached over a deactivation', async () => {
    const u = await addUser('cashier', await roleId('cashier', null));
    const store = sharedStore();
    const s1 = server(store);
    const s2 = server(store);
    const p = park('users');
    const first = s1.isUserActive(u, T_A);
    await p.reached;
    await q(`UPDATE users SET is_active=false WHERE id=$1`, [u]);
    p.release();
    expect(await first).toBe(true); // started before the change
    expect(await s2.isUserActive(u, T_A)).toBe(false);
    expect(await s1.isUserActive(u, T_A)).toBe(false);
  });

  it('users unreadable => 503 (PermissionUnavailableError), never allowed; recovers', async () => {
    const u = await addUser('cashier', await roleId('cashier', null));
    const svc = server(sharedStore());
    usersDown = true;
    await expect(check(svc, u)).rejects.toMatchObject({
      response: { code: 'PERMISSION_CHECK_UNAVAILABLE' },
    });
    usersDown = false;
    expect(await check(svc, u)).toBe(true);
  });

  it('revision unreadable: cache bypassed, still decided from the DB', async () => {
    const u = await addUser('cashier', await roleId('cashier', null));
    const svc = server(sharedStore());
    rpcDown = true;
    expect(await svc.isUserActive(u, T_A)).toBe(true);
    await q(`UPDATE users SET is_active=false WHERE id=$1`, [u]);
    expect(await svc.isUserActive(u, T_A)).toBe(false);
  });
});
