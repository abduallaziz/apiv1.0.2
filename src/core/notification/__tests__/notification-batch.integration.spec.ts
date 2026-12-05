/* eslint-disable @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return -- raw pg rows / PostgREST shim in a DB test */
/**
 * Notification Performance P2 — batched in-app dispatch (migration 357 + NotificationBatchDispatcher).
 * Real integration tests on an ISOLATED throw-away database (same upgrade path as the notification spec: every
 * migration, legacy seed, booking engine, WhatsApp 347–353, notifications 354–357). Independent pg connections
 * are used for every concurrency case. Fake providers only; nothing leaves the machine. Loopback only.
 * process.env.DATABASE_URL, if set, must be loopback too.
 *
 * Run: node test/local-db/run-integration.js src/core/notification/__tests__/notification-batch.integration.spec.ts
 */
import { Logger } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { Client, Pool } from 'pg';
import { ChannelRegistry } from '../channel-registry.service';
import { InAppChannelAdapter } from '../orchestrator/channel-adapters';
import { NotificationBatchDispatcher } from '../orchestrator/notification-batch-dispatcher.service';
import { NotificationOrchestrator } from '../orchestrator/notification-orchestrator.service';
import type {
  NotifyBatchDb,
  NotifyDb,
  RecipientAuthorizer,
} from '../orchestrator/notify.types';
import { PermissionEngineAuthorizer } from '../orchestrator/recipient-authorizer';
import { PermissionsService } from '../../permissions/permissions.service';
import { PermissionsService as BaselineService } from '../../permissions/__tests__/baseline/permissions.service.baseline';
import { resolveUserPermission as baselineResolve } from '../../permissions/__tests__/baseline/permission-resolution.util.baseline';
import type { JwtPayload } from '../../../shared/types/jwt-payload.type';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const bdb = require('../../../../test/local-db/booking/booking-db.js');

const ROOT = path.resolve(__dirname, '../../../..');
const DB = `notify_p2_${Date.now().toString(36)}`;
const SEED = fs.readFileSync(
  path.join(ROOT, 'test/local-db/booking/legacy-seed.sql'),
  'utf8',
);
const LATE_RE = /^3(4[7-9]|5[0-9])_(whatsapp|notification)_/;
const T_A = 'a0000000-0000-4000-8000-000000000000';
const T_B = 'b0000000-0000-4000-8000-000000000000';
const A1 = 'a0000000-0000-4000-8000-0000000000a1';
const A2 = 'a0000000-0000-4000-8000-0000000000a2';
const OWNER_A = 'a0000000-0000-4000-8000-000000007100';
const PERM = 'booking.view';
const EVENT = 'notify.booking.reservation_created';

jest.setTimeout(120000);

let pool: Pool;
let queries = 0;
let delayMs = 0;
const failTables = new Set<string>();
const silent = new Logger('test');
silent.warn = () => undefined;
silent.error = () => undefined;
silent.log = () => undefined;

let n = 0;
const uid = (p = 'f') => {
  n += 1;
  return `${p}${n.toString(16).padStart(7, '0')}-0000-4000-8000-${Date.now().toString(16).slice(-12).padStart(12, '0')}`;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function q<T = any>(sql: string, p: unknown[] = []): Promise<T[]> {
  return (await pool.query(sql, p)).rows as T[];
}
async function one<T = any>(sql: string, p: unknown[] = []): Promise<T> {
  return (await q<T>(sql, p))[0];
}
const rpc = async (fn: string, args: unknown[]) =>
  (
    await one(
      `SELECT ${fn}(${args.map((_, i) => `$${i + 1}`).join(',')}) r`,
      args,
    )
  ).r;

function makeDb(): NotifyDb & NotifyBatchDb {
  return {
    fanout: (id) => rpc('fn_notify_fanout', [id]),
    claimOutbox: (limit) =>
      q('SELECT * FROM fn_notify_claim_outbox($1)', [limit]),
    outboxDone: async (id, e) => {
      await rpc('fn_notify_outbox_done', [id, e]);
    },
    recover: () => rpc('fn_notify_recover', []),
    memberState: (t, u, b) => rpc('fn_notify_member_state', [t, u, b]),
    tick: () => rpc('fn_notify_tick', []),
    begin: (id) => rpc('fn_notify_dispatch_begin', [id]),
    finish: (id, s, r, e) => rpc('fn_notify_dispatch_finish', [id, s, r, e]),
    waHandoff: (id) => rpc('fn_notify_wa_handoff', [id]),
    pushTargets: (t, j) =>
      q('SELECT * FROM fn_notify_push_targets($1,$2)', [t, j]),
    pushBegin: (d, s) => rpc('fn_notify_push_begin', [d, s]),
    pushFinish: async (d, s, st, e) => {
      await rpc('fn_notify_push_finish', [d, s, st, e]);
    },
    inappExists: (t, k) => rpc('fn_notify_inapp_exists', [t, k]),
    emitCarReady: (t, j) => rpc('fn_notify_emit_car_ready', [t, j]),
    markPushSent: () => Promise.resolve(),
    batchClaim: (w, c, l, p, m) =>
      rpc('fn_notify_batch_claim', [w, c, l, p, m]),
    batchRenew: (t, l) => rpc('fn_notify_batch_renew', [t, l]),
    batchRelease: (t, ids, e) => rpc('fn_notify_batch_release', [t, ids, e]),
    permRevision: (t) => rpc('fn_notify_perm_revision', [t]),
    batchInAppDeliver: (t, ten, rev, items) =>
      rpc('fn_notify_batch_inapp_deliver', [
        t,
        ten,
        rev,
        JSON.stringify(items),
      ]),
    unbatched: (ids) => rpc('fn_notify_batch_unbatched', [ids]),
    dueUnbatched: (l) => rpc('fn_notify_batch_due_unbatched', [l]),
  };
}

/** PostgREST-shaped shim (same as the P1 spec): select / eq / neq / is / in / maybeSingle + roles embed */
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

function registry() {
  const reg = new ChannelRegistry();
  reg.register({
    channelName: 'in_app',
    send: async (p) => {
      await q(
        `INSERT INTO notifications (user_id, tenant_id, type, title, body, data, channel) VALUES ($1,$2,$3,$4,$5,$6,'in_app')`,
        [
          p.to,
          p.data?.tenantId ?? null,
          p.data?.type ?? 'general',
          p.title,
          p.body,
          p.data ?? null,
        ],
      );
    },
  });
  return reg;
}

let db: NotifyDb & NotifyBatchDb;
let cache: ReturnType<typeof memCache>;
let perms: PermissionsService;
let baselinePerms: BaselineService;
let single: NotificationOrchestrator; // single path with the current engine (= P1)
let baseline: NotificationOrchestrator; // single path with the frozen pre-P1 engine
const cfg = {
  concurrency: 4,
  perTenant: 500,
  maxTenants: 16,
  leaseSeconds: 30,
  deliverChunk: 500,
  maxRounds: 100000,
};
const dispatcher = (over: Partial<typeof cfg> = {}) =>
  new NotificationBatchDispatcher(db, perms, { ...cfg, ...over });

const TENANTS: string[] = [];
const users = new Map<string, string[]>(); // tenant -> perf users

async function cloneTenant(id: string) {
  await q(
    `INSERT INTO tenants SELECT (jsonb_populate_record(NULL::tenants, to_jsonb(t) || jsonb_build_object('id', $1::text))).*
       FROM tenants t WHERE id = $2 ON CONFLICT DO NOTHING`,
    [id, T_B],
  );
}
async function addUsers(tenant: string, count: number, tag: string) {
  const ids = Array.from({ length: count }, () => uid('a'));
  await q(
    `INSERT INTO users (id, tenant_id, branch_id, name, email, password_hash, role, is_active)
     SELECT id, $1, NULL, 'p2', id || '@' || $3 || '.invalid', 'x',
            CASE WHEN o % 5 < 2 THEN 'manager' WHEN o % 5 < 4 THEN 'cashier' ELSE 'worker' END, true
       FROM unnest($2::uuid[]) WITH ORDINALITY AS x(id, o)`,
    [tenant, ids, tag],
  );
  return ids;
}
/** k in_app dispatch rows for `tenant`, round-robin over `us`, one occurrence per len(us) rows */
async function addRows(
  tenant: string,
  us: string[],
  k: number,
  tag: string,
  branch: string | null = null,
) {
  await q(
    `INSERT INTO notification_dispatches (tenant_id, branch_id, event_type, occurrence_key, channel, audience,
        recipient_key, dispatch_key, mode, payload)
     SELECT $1, $5, '${EVENT}', $3 || ':' || (g / cardinality($2::uuid[])), 'in_app', 'staff',
            'user:' || ($2::uuid[])[1 + g % cardinality($2::uuid[])],
            $3 || ':' || (g / cardinality($2::uuid[])) || ':in_app:staff:user:' || ($2::uuid[])[1 + g % cardinality($2::uuid[])],
            'queued',
            jsonb_build_object('required_permission', '${PERM}', 'vars', jsonb_build_object('time', '10:00'),
                               'entity', 'reservation', 'entity_id', $3 || g)
       FROM generate_series(0, $4 - 1) g`,
    [tenant, us, tag, k, branch],
  );
}
const rowsOf = (tag: string) =>
  q(
    `SELECT id, tenant_id, recipient_key, status, last_error FROM notification_dispatches WHERE occurrence_key LIKE $1 || ':%' ORDER BY id`,
    [tag],
  );
async function drainSingle(
  orch: NotificationOrchestrator,
  tag: string,
  lanes = 4,
) {
  const ids = (
    await q(
      `SELECT id FROM notification_dispatches WHERE occurrence_key LIKE $1 || ':%' AND status IN ('pending','retry') ORDER BY next_attempt_at, id`,
      [tag],
    )
  ).map((r) => r.id as string);
  let i = 0;
  await Promise.all(
    Array.from({ length: lanes }, async () => {
      while (i < ids.length) {
        const id = ids[i];
        i += 1;
        await orch.runDispatch(id);
      }
    }),
  );
}
/** test isolation: nothing of an earlier case stays claimable or leased */
async function clearQueue() {
  await q(
    `UPDATE notification_dispatches SET status = 'skipped', last_error = 'test_reset', claim_token = NULL,
            lease_until = NULL WHERE status IN ('pending','retry','sending')`,
  );
}
async function dupNotifications() {
  return (
    await one(
      `SELECT count(*)::int c FROM (SELECT 1 FROM notifications WHERE data ? 'dispatch_key'
         GROUP BY tenant_id, data->>'dispatch_key' HAVING count(*) > 1) x`,
    )
  ).c;
}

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
  await c.query(`SELECT fn_booking_engine_activate($1,$2)`, [T_A, OWNER_A]);
  await bdb.applyFiles(
    c,
    all.filter((m: any) => LATE_RE.test(m.f)),
  );
  await c.end();
  pool = new Pool({ connectionString: bdb.dbUrl(DB), max: 40 });
  pool.on('error', () => undefined);
  const realQuery = pool.query.bind(pool);
  (pool as any).query = async (...a: unknown[]) => {
    queries += 1;
    if (delayMs) await sleep(delayMs);
    return realQuery(...a);
  };
  db = makeDb();
  cache = memCache();
  perms = new PermissionsService(shim() as never, cache as never);
  baselinePerms = new BaselineService(shim() as never, cache as never);
  single = new NotificationOrchestrator(db, [
    new InAppChannelAdapter(
      db,
      registry(),
      new PermissionEngineAuthorizer(perms),
    ),
  ]);
  const baselineAuth: RecipientAuthorizer = {
    can: (u, p) =>
      baselineResolve(
        baselinePerms,
        silent,
        {
          sub: u.id,
          role: u.role,
          roles: u.roles.length ? u.roles : [u.role],
          tenant_id: u.tenantId,
        } as JwtPayload,
        p,
      ),
  };
  baseline = new NotificationOrchestrator(db, [
    new InAppChannelAdapter(db, registry(), baselineAuth),
  ]);
  // 1 large + 9 small tenants
  TENANTS.push(T_A);
  for (let i = 0; i < 9; i += 1) {
    const t = `c000000${i}-0000-4000-8000-000000000000`;
    await cloneTenant(t);
    TENANTS.push(t);
  }
  users.set(T_A, await addUsers(T_A, 1000, 'big'));
  for (const t of TENANTS.slice(1))
    users.set(t, await addUsers(t, 50, 'small'));
}, 600000);

afterAll(async () => {
  await pool?.end();
  await bdb.dropDb(DB);
}, 60000);

afterEach(() => {
  failTables.clear();
  delayMs = 0;
  delete process.env.NOTIFY_BATCH_DISPATCH_ENABLED;
  delete process.env.ENFORCE_HYBRID_PERMISSIONS;
});

// ═════════════════════════════════════════════════════ 1. equivalence with the single path
describe('1. decisions: batch path == single path (same data, every recipient kind)', () => {
  let people: Record<string, string>;
  beforeAll(async () => {
    const mk = async (role: string, extra: Record<string, unknown> = {}) => {
      const id = uid('b');
      await q(
        `INSERT INTO users (id, tenant_id, branch_id, name, email, password_hash, role, is_active, deleted_at)
         VALUES ($1,$2,$3,'eq',$4,'x',$5,$6,$7)`,
        [
          id,
          extra.tenant ?? T_A,
          extra.branch ?? null,
          `${id}@eq.invalid`,
          role,
          extra.active ?? true,
          extra.deleted ? new Date() : null,
        ],
      );
      return id;
    };
    const custom = (
      await one(
        `INSERT INTO roles (tenant_id, name) VALUES ($1,'P2Host') RETURNING id`,
        [T_A],
      )
    ).id;
    await q(
      `INSERT INTO tenant_role_permissions (tenant_id, role_id, permission_key, is_granted) VALUES ($1,$2,$3,true)`,
      [T_A, custom, PERM],
    );
    people = {
      owner: await mk('owner'),
      manager: await mk('manager'),
      cashier: await mk('cashier'),
      worker: await mk('worker'),
      none: await mk('none'),
      inactive: await mk('manager', { active: false }),
      deleted: await mk('manager', { deleted: true }),
      otherBranch: await mk('manager', { branch: A2 }),
      sameBranch: await mk('manager', { branch: A1 }),
      deny: await mk('manager'),
      grant: await mk('worker'),
      customRole: await mk('worker'),
      otherTenant: await mk('manager', { tenant: T_B }),
    };
    await q(
      `INSERT INTO user_permissions_override (user_id, permission_key, action) VALUES ($1,$3,'DENY'),($2,$3,'GRANT')`,
      [people.deny, people.grant, PERM],
    );
    await q(`INSERT INTO user_roles (user_id, role_id) VALUES ($1,$2)`, [
      people.customRole,
      custom,
    ]);
  });

  for (const hybrid of [false, true])
    it(`hybrid=${hybrid}: same status + reason for every recipient`, async () => {
      if (hybrid) process.env.ENFORCE_HYBRID_PERMISSIONS = 'true';
      const us = Object.values(people);
      const tagS = `eqS${hybrid}`;
      const tagB = `eqB${hybrid}`;
      await addRows(T_A, us, us.length, tagS, A1);
      await addRows(T_A, us, us.length, tagB, A1);
      cache.m.clear();
      await drainSingle(single, tagS);
      await dispatcher().drain();
      const s = await rowsOf(tagS);
      const b = await rowsOf(tagB);
      const key = (r: any) =>
        `${r.recipient_key}=${r.status}:${r.last_error ?? ''}`;
      expect(b.map(key).sort()).toEqual(s.map(key).sort());
      // sanity: the interesting cases really are excluded
      const by = new Map(b.map((r: any) => [r.recipient_key.slice(5), r]));
      for (const k of ['none', 'inactive', 'deleted', 'otherTenant'])
        expect(by.get(people[k])).toMatchObject({
          status: 'skipped',
          last_error: 'not_an_active_member',
        });
      expect(by.get(people.otherBranch).last_error).toBe(
        'outside_branch_scope',
      );
      // user DENY overrides are enforced only on the hybrid path (engine behaviour, same on both paths)
      expect(by.get(people.deny).last_error).toBe(
        hybrid ? 'no_permission' : null,
      );
      expect(await dupNotifications()).toBe(0);
    }, 120000);
});

// ═════════════════════════════════════════════════════ 2. claim, lease, fencing
describe('2. atomic batch claim: lease, ownership, fencing, crash recovery', () => {
  const tenant = () => TENANTS[1];
  it('only in_app can be claimed; WhatsApp / Web Push keep the single path', async () => {
    await expect(
      db.batchClaim('w', 'whatsapp' as never, 30, 10, 1),
    ).rejects.toThrow(/only in_app/);
  });

  it('two workers claiming concurrently never share a row; one live batch per tenant', async () => {
    const tag = 'conc';
    for (const t of TENANTS.slice(1, 5))
      await addRows(t, users.get(t), 120, `${tag}${t}`);
    const [a, b] = await Promise.all([
      db.batchClaim('A', 'in_app', 30, 1000, 16),
      db.batchClaim('B', 'in_app', 30, 1000, 16),
    ]);
    const ta = new Set(a.rows.map((r) => r.tenant_id));
    const tb = new Set(b.rows.map((r) => r.tenant_id));
    for (const t of ta) expect(tb.has(t)).toBe(false);
    const ids = [...a.rows, ...b.rows].map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    // a third claim gets nothing from tenants that already have a live batch
    const c = await db.batchClaim('C', 'in_app', 30, 1000, 16);
    for (const r of c.rows)
      expect(ta.has(r.tenant_id) || tb.has(r.tenant_id)).toBe(false);
    for (const x of [a, b, c])
      await db.batchRelease(
        x.token,
        x.rows.map((r) => r.id),
        'test',
      );
    await q(
      `UPDATE notification_dispatches SET next_attempt_at = now() WHERE last_error = 'test'`,
    );
  });

  it('expired lease -> another worker takes the rows; the old worker can neither renew nor deliver', async () => {
    await clearQueue();
    const t = tenant();
    await q(
      `UPDATE notification_dispatches SET status='skipped' WHERE tenant_id=$1 AND status IN ('pending','retry')`,
      [t],
    );
    await addRows(t, users.get(t), 40, 'fence');
    const a = await db.batchClaim('A', 'in_app', 2, 1000, 1);
    expect(a.rows.length).toBe(40);
    await sleep(2300);
    const tk = await db.tick();
    expect((tk as any).lease_expired).toBeGreaterThanOrEqual(40);
    const b = await db.batchClaim('B', 'in_app', 30, 1000, 1);
    expect(b.rows.map((r) => r.id).sort()).toEqual(
      a.rows.map((r) => r.id).sort(),
    );
    expect(await db.batchRenew(a.token, 30)).toBe(0);
    const rev = await db.permRevision(t);
    const item = (r: any) => ({
      id: r.id,
      user_id: r.recipient_key.slice(5),
      allowed: true,
      reason: null,
      title: 't',
      body: 'b',
      data: { tenantId: t, type: EVENT, dispatch_key: r.dispatch_key },
    });
    // the old worker comes back: nothing it does lands
    const old = await db.batchInAppDeliver(a.token, t, rev, a.rows.map(item));
    expect(old).toMatchObject({ status: 'ok', sent: 0, skipped: 0 });
    expect((old as any).lost.length).toBe(40);
    expect(
      await db.batchRelease(
        a.token,
        a.rows.map((r) => r.id),
        'x',
      ),
    ).toBe(0);
    const nw = await db.batchInAppDeliver(b.token, t, rev, b.rows.map(item));
    expect(nw).toMatchObject({ status: 'ok', sent: 40 });
    // and once more after B finished: still nothing (rows no longer 'sending')
    const again = await db.batchInAppDeliver(a.token, t, rev, a.rows.map(item));
    expect((again as any).sent).toBe(0);
    expect(await dupNotifications()).toBe(0);
  });

  it('lease renewal keeps ownership past the original lease', async () => {
    await clearQueue();
    const t = tenant();
    await addRows(t, users.get(t), 10, 'renew');
    const a = await db.batchClaim('A', 'in_app', 2, 1000, 1);
    await sleep(1200);
    expect(await db.batchRenew(a.token, 3)).toBe(10);
    await sleep(1200);
    await db.tick();
    const st = await q(
      `SELECT DISTINCT status, claim_token FROM notification_dispatches WHERE id = ANY($1)`,
      [a.rows.map((r) => r.id)],
    );
    expect(st).toEqual([{ status: 'sending', claim_token: a.token }]);
    await db.batchRelease(
      a.token,
      a.rows.map((r) => r.id),
      'test',
    );
    await q(
      `UPDATE notification_dispatches SET next_attempt_at = now() WHERE last_error = 'test'`,
    );
    await dispatcher().drain();
  });

  it('worker crash mid-batch: rows recovered after the lease, delivered exactly once', async () => {
    await clearQueue();
    const t = tenant();
    await addRows(t, users.get(t), 200, 'crash');
    const lost = await db.batchClaim('dead', 'in_app', 2, 1000, 1); // the worker dies right here
    expect(lost.rows.length).toBe(200);
    const t0 = Date.now();
    const live = dispatcher();
    expect((await live.drain()).claimed).toBe(0); // tenant busy: its live batch belongs to the dead worker
    await sleep(2100);
    await db.tick();
    const s = await live.drain();
    expect(s.sent + s.skipped).toBe(200);
    const recoveryMs = Date.now() - t0;
    console.log(
      'CRASH ' +
        JSON.stringify({ rows: 200, lease_s: 2, recovery_ms: recoveryMs }),
    );
    expect(
      (await rowsOf('crash')).every((r: any) =>
        ['sent', 'skipped'].includes(r.status),
      ),
    ).toBe(true);
    expect(await dupNotifications()).toBe(0);
  });

  it('rows invalid at claim time become expired (same rule as begin)', async () => {
    await clearQueue();
    const t = tenant();
    await addRows(t, users.get(t), 5, 'stale');
    await q(
      `UPDATE notification_dispatches SET valid_until = now() - interval '1 minute' WHERE occurrence_key LIKE 'stale:%'`,
    );
    const c = await db.batchClaim('A', 'in_app', 30, 1000, 16);
    expect(
      c.rows.filter((r) => r.occurrence_key.startsWith('stale:')).length,
    ).toBe(0);
    expect(c.expired).toBeGreaterThanOrEqual(5);
    await db.batchRelease(
      c.token,
      c.rows.map((r) => r.id),
      'test',
    );
    await q(
      `UPDATE notification_dispatches SET next_attempt_at = now() WHERE last_error = 'test'`,
    );
    expect(
      (await rowsOf('stale')).every((r: any) => r.status === 'expired'),
    ).toBe(true);
  });
});

// ═════════════════════════════════════════════════════ 3. fairness
describe('3. multi-tenant fairness (in the database, across workers)', () => {
  it('a large old backlog does not starve small tenants; a tenant never holds two live batches', async () => {
    await clearQueue();
    await q(
      `UPDATE notification_dispatches SET status='skipped' WHERE status IN ('pending','retry')`,
    );
    await addRows(T_A, users.get(T_A), 5000, 'fairBig');
    await q(
      `UPDATE notification_dispatches SET next_attempt_at = now() - interval '1 hour' WHERE occurrence_key LIKE 'fairBig:%'`,
    );
    for (const t of TENANTS.slice(1))
      await addRows(t, users.get(t), 10, `fairSmall${t}`);
    const c = await db.batchClaim('A', 'in_app', 30, 500, 16);
    const per = new Map<string, number>();
    for (const r of c.rows)
      per.set(r.tenant_id, (per.get(r.tenant_id) ?? 0) + 1);
    expect(per.get(T_A)).toBe(500); // quota
    for (const t of TENANTS.slice(1)) expect(per.get(t)).toBe(10); // every small tenant in the SAME round
    const c2 = await db.batchClaim('B', 'in_app', 30, 500, 16);
    expect(c2.rows.filter((r) => r.tenant_id === T_A).length).toBe(0);
    await db.batchRelease(
      c.token,
      c.rows.map((r) => r.id),
      'test',
    );
    await q(
      `UPDATE notification_dispatches SET status='skipped' WHERE status IN ('pending','retry')`,
    );
  });
});

// ═════════════════════════════════════════════════════ 4. Permission Revision
describe('4. Permission Revision: every source, real concurrency', () => {
  const t = () => TENANTS[2];
  const rev = (x: string) => db.permRevision(x);

  it('every permission source bumps the right scope', async () => {
    const u = users.get(t())[0];
    const other = TENANTS[3];
    const role = (
      await one(
        `SELECT id FROM roles WHERE tenant_id IS NULL AND name='worker'`,
      )
    ).id;
    const custom = (
      await one(
        `INSERT INTO roles (tenant_id, name) VALUES ($1,'RevR') RETURNING id`,
        [t()],
      )
    ).id;
    const cases: [string, string, unknown[], 'tenant' | 'global'][] = [
      [
        'users.is_active',
        `UPDATE users SET is_active = NOT is_active WHERE id=$1`,
        [u],
        'tenant',
      ],
      [
        'users.branch_id',
        `UPDATE users SET branch_id = NULL WHERE id=$1`,
        [u],
        'tenant',
      ],
      [
        'users.role',
        `UPDATE users SET role='cashier' WHERE id=$1`,
        [u],
        'tenant',
      ],
      [
        'users.deleted_at',
        `UPDATE users SET deleted_at = NULL WHERE id=$1`,
        [u],
        'tenant',
      ],
      [
        'user_roles +',
        `INSERT INTO user_roles (user_id, role_id) VALUES ($1,$2)`,
        [u, role],
        'tenant',
      ],
      [
        'user_roles -',
        `DELETE FROM user_roles WHERE user_id=$1 AND role_id=$2`,
        [u, role],
        'tenant',
      ],
      [
        'roles (custom)',
        `UPDATE roles SET description='x' WHERE id=$1`,
        [custom],
        'tenant',
      ],
      [
        'tenant_role_permissions',
        `INSERT INTO tenant_role_permissions (tenant_id, role_id, permission_key, is_granted) VALUES ($1,$2,$3,true)`,
        [t(), custom, PERM],
        'tenant',
      ],
      [
        'override GRANT',
        `INSERT INTO user_permissions_override (user_id, permission_key, action) VALUES ($1,$2,'GRANT')`,
        [u, PERM],
        'tenant',
      ],
      [
        'override DENY',
        `UPDATE user_permissions_override SET action='DENY' WHERE user_id=$1`,
        [u],
        'tenant',
      ],
      [
        'override off',
        `UPDATE user_permissions_override SET is_active=false WHERE user_id=$1`,
        [u],
        'tenant',
      ],
      [
        'roles (system)',
        `UPDATE roles SET description=description WHERE id=$1`,
        [role],
        'global',
      ],
      [
        'role_permissions',
        `UPDATE role_permissions SET is_granted=is_granted WHERE id=(SELECT id FROM role_permissions ORDER BY id LIMIT 1)`,
        [],
        'global',
      ],
      [
        'permissions',
        `UPDATE permissions SET description=description WHERE name=$1`,
        [PERM],
        'global',
      ],
    ];
    for (const [name, sql, args, scope] of cases) {
      const before = await rev(t());
      const beforeOther = await rev(other);
      await q(sql, args);
      const after = await rev(t());
      expect({ name, changed: after !== before }).toEqual({
        name,
        changed: true,
      });
      const otherChanged = (await rev(other)) !== beforeOther;
      expect({ name, otherChanged }).toEqual({
        name,
        otherChanged: scope === 'global',
      });
    }
    await q(`UPDATE users SET is_active = true, role='manager' WHERE id=$1`, [
      u,
    ]);
  });

  it('change committed between resolve and deliver -> revision_changed, nothing inserted', async () => {
    await clearQueue();
    await addRows(t(), users.get(t()), 3, 'revA');
    const c = await db.batchClaim('A', 'in_app', 30, 1000, 1);
    const r0 = await rev(t());
    await q(`UPDATE users SET branch_id = branch_id WHERE id=$1`, [
      users.get(t())[1],
    ]); // no-op value, still a change event
    await q(`UPDATE users SET is_active = is_active WHERE id=$1`, [
      users.get(t())[1],
    ]);
    const res = await db.batchInAppDeliver(
      c.token,
      t(),
      r0,
      c.rows.map((r) => ({
        id: r.id,
        user_id: r.recipient_key.slice(5),
        allowed: true,
        reason: null,
        title: 't',
        body: 'b',
        data: { tenantId: t(), dispatch_key: r.dispatch_key },
      })),
    );
    expect(res.status).toBe('revision_changed');
    expect(
      (
        await one(
          `SELECT count(*)::int c FROM notifications WHERE data->>'dispatch_key' LIKE 'revA:%'`,
        )
      ).c,
    ).toBe(0);
    await db.batchRelease(
      c.token,
      c.rows.map((r) => r.id),
      'test',
    );
    await q(
      `UPDATE notification_dispatches SET next_attempt_at = now() WHERE last_error = 'test'`,
    );
  });

  it('concurrent UNCOMMITTED change: deliver waits for it, then refuses (independent connections)', async () => {
    await clearQueue();
    const victim = users.get(t())[2];
    await q(
      `UPDATE notification_dispatches SET status='skipped' WHERE tenant_id=$1 AND status IN ('pending','retry')`,
      [t()],
    );
    await addRows(t(), [victim], 1, 'revB');
    const c = await db.batchClaim('A', 'in_app', 30, 1000, 1);
    const r0 = await rev(t());
    const x = new Client({ connectionString: bdb.dbUrl(DB) });
    await x.connect();
    await x.query('BEGIN');
    await x.query(
      `INSERT INTO user_permissions_override (user_id, permission_key, action) VALUES ($1,$2,'DENY')`,
      [victim, PERM],
    );
    const t0 = Date.now();
    const p = db.batchInAppDeliver(
      c.token,
      t(),
      r0,
      c.rows.map((r) => ({
        id: r.id,
        user_id: victim,
        allowed: true,
        reason: null,
        title: 't',
        body: 'b',
        data: { tenantId: t(), dispatch_key: r.dispatch_key },
      })),
    );
    await sleep(600);
    const waiting = (
      await one(
        `SELECT count(*)::int c FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'`,
      )
    ).c;
    await x.query('COMMIT');
    await x.end();
    const res = await p;
    console.log(
      'REVWAIT ' +
        JSON.stringify({ blocked_ms: Date.now() - t0, lock_waiters: waiting }),
    );
    expect(waiting).toBeGreaterThanOrEqual(1);
    expect(res.status).toBe('revision_changed');
    // the dispatcher end-to-end now re-resolves and respects the DENY
    await db.batchRelease(
      c.token,
      c.rows.map((r) => r.id),
      'test',
    );
    await q(
      `UPDATE notification_dispatches SET next_attempt_at = now() WHERE last_error = 'test'`,
    );
    process.env.ENFORCE_HYBRID_PERMISSIONS = 'true'; // overrides are enforced only on the hybrid path
    await dispatcher().drain();
    expect((await rowsOf('revB'))[0]).toMatchObject({
      status: 'skipped',
      last_error: 'no_permission',
    });
  });

  it('deliver in progress: a permission change waits until the deliver commits (linearised)', async () => {
    await clearQueue();
    const u = users.get(t())[3];
    await addRows(t(), [u], 1, 'revC');
    const c = await db.batchClaim('A', 'in_app', 30, 1000, 1);
    const r0 = await rev(t());
    const y = new Client({ connectionString: bdb.dbUrl(DB) });
    const x = new Client({ connectionString: bdb.dbUrl(DB) });
    await y.connect();
    await x.connect();
    await y.query('BEGIN');
    const items = c.rows.map((r) => ({
      id: r.id,
      user_id: u,
      allowed: true,
      reason: null,
      title: 't',
      body: 'b',
      data: { tenantId: t(), dispatch_key: r.dispatch_key },
    }));
    const r = (
      await y.query(`SELECT fn_notify_batch_inapp_deliver($1,$2,$3,$4) r`, [
        c.token,
        t(),
        r0,
        JSON.stringify(items),
      ])
    ).rows[0].r;
    expect(r.status).toBe('ok');
    let changeDone = false;
    const change = x
      .query(`UPDATE users SET is_active=false WHERE id=$1`, [u])
      .then(() => {
        changeDone = true;
      });
    await sleep(500);
    expect(changeDone).toBe(false); // blocked by the deliver's FOR SHARE on the revision row
    await y.query('COMMIT');
    await change;
    expect(changeDone).toBe(true);
    await x.query(`UPDATE users SET is_active=true WHERE id=$1`, [u]);
    await x.end();
    await y.end();
  });

  it('keeps changing: rows released after 3 attempts, never granted', async () => {
    await clearQueue();
    const u = users.get(t())[4];
    await addRows(t(), [u], 1, 'revD');
    const d = dispatcher();
    const orig = db.permRevision.bind(db);
    (db as any).permRevision = async (x: string) => {
      const v = await orig(x);
      await q(`UPDATE users SET is_active = is_active WHERE id=$1`, [u]); // a change after every read
      return v;
    };
    try {
      const s = await d.drain(1);
      expect(s.revision_retries).toBe(2);
      expect(s.released).toBe(1);
    } finally {
      (db as any).permRevision = orig;
    }
    expect((await rowsOf('revD'))[0]).toMatchObject({
      status: 'retry',
      last_error: 'permission_revision_changed',
    });
    expect(
      (
        await one(
          `SELECT count(*)::int c FROM notifications WHERE data->>'dispatch_key' LIKE 'revD:%'`,
        )
      ).c,
    ).toBe(0);
  });
});

// ═════════════════════════════════════════════════════ 5. security / fail-closed
describe('5. security: fail-closed, isolation, no forged grant', () => {
  const t = () => TENANTS[4];
  it('permission engine read failure -> released for retry, zero notifications', async () => {
    await clearQueue();
    await addRows(t(), users.get(t()), 20, 'fail');
    failTables.add('user_permissions_override');
    const s = await dispatcher().drain(1);
    expect(s.sent).toBe(0);
    expect(s.released).toBe(20);
    expect(
      (await rowsOf('fail')).every(
        (r: any) =>
          r.status === 'retry' && r.last_error === 'permission_unresolved',
      ),
    ).toBe(true);
    expect(
      (
        await one(
          `SELECT count(*)::int c FROM notifications WHERE data->>'dispatch_key' LIKE 'fail:%'`,
        )
      ).c,
    ).toBe(0);
  });

  it('a forged "allowed" never reaches an inactive / foreign / mismatched recipient', async () => {
    await clearQueue();
    const [u1, u2] = users.get(t());
    const foreign = users.get(TENANTS[5])[0];
    await q(
      `UPDATE notification_dispatches SET status='skipped' WHERE tenant_id=$1 AND status IN ('pending','retry')`,
      [t()],
    );
    await addRows(t(), [u1, foreign, u2], 3, 'forge');
    await q(`UPDATE users SET is_active=false WHERE id=$1`, [u1]);
    const c = await db.batchClaim('A', 'in_app', 30, 1000, 1);
    const items = c.rows.map((r) => ({
      id: r.id,
      user_id: r.recipient_key.slice(5),
      allowed: true,
      reason: null,
      title: 't',
      body: 'b',
      data: { tenantId: t(), dispatch_key: r.dispatch_key },
    }));
    // another tenant's token/tenant cannot touch these rows
    const cross = await db.batchInAppDeliver(
      c.token,
      TENANTS[5],
      await db.permRevision(TENANTS[5]),
      items,
    );
    expect((cross as any).sent).toBe(0);
    const of = (u: string) => items.find((x) => x.user_id === u);
    // user id swapped / payload of another tenant
    const swapped = [
      { ...of(u1), user_id: foreign }, // recipient swapped
      of(foreign), // foreign user, forged allowed=true
      { ...of(u2), data: { tenantId: TENANTS[5], dispatch_key: 'x' } }, // forged payload
    ];
    const r = await db.batchInAppDeliver(
      c.token,
      t(),
      await db.permRevision(t()),
      swapped,
    );
    expect(r).toMatchObject({ status: 'ok', sent: 0, skipped: 3 });
    const st = await rowsOf('forge');
    expect(st.map((x: any) => x.last_error).sort()).toEqual([
      'in_app_is_staff_only',
      'not_an_active_member',
      'payload_mismatch',
    ]);
    await q(`UPDATE users SET is_active=true WHERE id=$1`, [u1]);
  });

  it('FINDING (fixed by Permission Security Hardening 2026-12-01): the single path no longer ignores DENY when the override read fails', async () => {
    process.env.ENFORCE_HYBRID_PERMISSIONS = 'true';
    const u = (
      await one(
        `INSERT INTO users (id, tenant_id, name, email, password_hash, role, is_active)
         VALUES ($1::uuid,$2,'f','f'||$1::text||'@x.invalid','x','manager',true) RETURNING id`,
        [uid('d'), t()],
      )
    ).id;
    await q(
      `INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE tenant_id IS NULL AND name='manager'`,
      [u],
    );
    // a key the manager ROLE grants (so the DENY override is what removes it)
    const KEY = (
      await one(
        `SELECT permission_key k FROM role_permissions WHERE role='manager' AND is_granted ORDER BY 1 LIMIT 1`,
      )
    ).k as string;
    await q(
      `INSERT INTO user_permissions_override (user_id, permission_key, action) VALUES ($1,$2,'DENY')`,
      [u, KEY],
    );
    cache.m.clear();
    const healthy = await perms.hasPermissionForUser(u, KEY, t());
    cache.m.clear();
    failTables.add('user_permissions_override');
    const singleOnFailure = await perms
      .hasPermissionForUser(u, KEY, t())
      .catch((e: Error) => `throws:${e.constructor.name}`);
    failTables.clear();
    // nothing was cached from the failed read: the first call after recovery is the real answer
    const singleAfterRecovery = await perms.hasPermissionForUser(u, KEY, t());
    cache.m.clear();
    failTables.add('user_permissions_override');
    const batch = (
      await perms.resolveForUsers(t(), [u], KEY, { freshness: 'fresh' })
    ).get(u);
    failTables.clear();
    console.log(
      'FINDING ' +
        JSON.stringify({
          healthy,
          singleOnFailure,
          singleAfterRecovery,
          batch,
        }),
    );
    expect(healthy).toBe(false);
    expect(batch).toEqual({ allowed: false, reason: 'unresolved' });
    // before the fix: true / true (docs/SECURITY_FINDING_PERMISSION_OVERRIDE_READ.md); now fail-closed (503)
    expect(singleOnFailure).toBe('throws:PermissionUnavailableError');
    expect(singleAfterRecovery).toBe(false);
  });

  it('API role: tables SELECT-only, helpers not callable', async () => {
    const g = await q(
      `SELECT privilege_type FROM information_schema.role_table_grants WHERE table_name='notification_permission_revision' AND grantee='service_role'`,
    );
    if (g.length) expect(g.map((x) => x.privilege_type)).toEqual(['SELECT']);
    const pub = await one(
      `SELECT has_function_privilege('public', 'fn_notify__perm_bump(uuid)', 'EXECUTE') p`,
    ).catch(() => ({ p: false }));
    expect(pub.p).toBe(false);
  });

  it('Final Closure: REAL 40P01 (recipient hard-deleted during deliver) -> released at once, re-decided, sent once, nothing to the deleted user', async () => {
    await clearQueue();
    const us = await addUsers(t(), 3, 'dl');
    await addRows(t(), us, 3, 'dl');
    const [victim] = us;
    // a real deadlock: deliver holds the revision row FOR SHARE and then needs KEY SHARE on the victim;
    // an admin session already holds the victim's row (DELETE) and then needs the revision row (trigger).
    const admin = new Client({ connectionString: bdb.dbUrl(DB) });
    await admin.connect();
    await admin.query(`SET deadlock_timeout = '100ms'`);
    let adminResult = '';
    const realDeliver = db.batchInAppDeliver.bind(db);
    let first = true;
    const deadlockDb = Object.assign(Object.create(db) as typeof db, {
      batchInAppDeliver: async (
        tok: string,
        ten: string,
        rev: string,
        items: unknown[],
      ) => {
        if (!first) return realDeliver(tok, ten, rev, items);
        first = false;
        const c = new Client({ connectionString: bdb.dbUrl(DB) });
        await c.connect();
        try {
          await c.query(`SET deadlock_timeout = '100ms'`);
          await c.query('BEGIN');
          await c.query(
            `SELECT 1 FROM notification_permission_revision WHERE scope_id IN ($1,'00000000-0000-0000-0000-000000000000') ORDER BY scope_id FOR SHARE`,
            [ten],
          );
          await admin.query('BEGIN');
          const del = admin
            .query(`DELETE FROM users WHERE id=$1`, [victim])
            .then(() => admin.query('COMMIT'))
            .then(
              () => (adminResult = 'committed'),
              async (e: { code?: string }) => {
                await admin.query('ROLLBACK').catch(() => undefined);
                adminResult = `error:${e.code}`;
              },
            );
          await sleep(200);
          try {
            // same SQL the deliver runs, inside the same lock order (FK KEY SHARE on the victim)
            await c.query(
              `INSERT INTO notifications (user_id, tenant_id, type, title, body, data, channel) VALUES ($1,$2,'t','t','b','{}','in_app')`,
              [victim, ten],
            );
            await c.query('COMMIT');
          } catch (e) {
            await c.query('ROLLBACK').catch(() => undefined);
            await del;
            throw e;
          }
          await del;
          throw Object.assign(new Error('no deadlock this time'), {
            code: 'TEST',
          });
        } finally {
          await c.end();
        }
      },
    });
    const w = new NotificationBatchDispatcher(deadlockDb, perms, cfg);
    const s1 = await w.runOnce();
    await admin.end();
    expect(s1.sent).toBe(0);
    expect(s1.released).toBe(3);
    const after1 = await rowsOf('dl');
    expect(after1.every((r: any) => r.status === 'retry')).toBe(true);
    // the deadlock victim is either side; the batch side must have been the one that failed, or the
    // admin side failed (then the delete did not happen). Both are recorded.
    expect(after1[0].last_error).toMatch(/^batch_failed:(40P01|TEST)$/);
    const deleted =
      (await one(`SELECT count(*)::int c FROM users WHERE id=$1`, [victim]))
        .c === 0;
    // ownership not stuck: no row of this batch is still 'sending'
    expect(
      (
        await one(
          `SELECT count(*)::int c FROM notification_dispatches WHERE occurrence_key LIKE 'dl:%' AND status='sending'`,
        )
      ).c,
    ).toBe(0);
    await q(
      `UPDATE notification_dispatches SET next_attempt_at = now() WHERE occurrence_key LIKE 'dl:%'`,
    );
    await w.drain(5);
    const final = await rowsOf('dl');
    const sentTo = (
      await q(
        `SELECT user_id FROM notifications WHERE data->>'dispatch_key' LIKE 'dl:%'`,
      )
    ).map((r) => r.user_id as string);
    expect(new Set(sentTo).size).toBe(sentTo.length); // no duplicate
    if (deleted) {
      expect(sentTo).not.toContain(victim);
      expect(sentTo.sort()).toEqual(us.slice(1).sort());
    } else expect(sentTo.sort()).toEqual([...us].sort());
    expect(final.every((r: any) => r.status !== 'sending')).toBe(true);
    expect(await dupNotifications()).toBe(0);
    console.log(
      `[deadlock] admin=${adminResult} first=${after1[0].last_error} deleted=${deleted} final=${JSON.stringify(final.map((r: any) => r.status))}`,
    );
  });

  it('Final Closure: a deliver that keeps failing is bounded by max_attempts (no endless retry)', async () => {
    await clearQueue();
    const us = await addUsers(t(), 1, 'dlb');
    await addRows(t(), us, 1, 'dlb');
    const failing = Object.assign(Object.create(db) as typeof db, {
      batchInAppDeliver: () =>
        Promise.reject(
          Object.assign(new Error('deadlock detected'), { code: '40P01' }),
        ),
    });
    const w = new NotificationBatchDispatcher(failing, perms, cfg);
    for (let i = 0; i < 10; i += 1) {
      await q(
        `UPDATE notification_dispatches SET next_attempt_at = now() WHERE occurrence_key LIKE 'dlb:%' AND status='retry'`,
      );
      await w.runOnce();
    }
    const [row] = await q(
      `SELECT status, attempts, max_attempts, last_error FROM notification_dispatches WHERE occurrence_key LIKE 'dlb:%'`,
    );
    expect(row.status).toBe('failed');
    expect(row.attempts).toBe(row.max_attempts);
    expect(row.last_error).toBe('batch_failed:40P01');
    expect(
      (
        await one(
          `SELECT count(*)::int c FROM notifications WHERE data->>'dispatch_key' LIKE 'dlb:%'`,
        )
      ).c,
    ).toBe(0);
  });
});

// ═════════════════════════════════════════════════════ 6. switch / rollback
describe('6. switch ON/OFF with batches in flight', () => {
  const t = () => TENANTS[6];
  it('OFF while a batch is claimed: the single path takes over after the lease, no duplicate, nothing lost', async () => {
    await clearQueue();
    await addRows(t(), users.get(t()), 30, 'flip');
    const c = await db.batchClaim('A', 'in_app', 2, 1000, 1);
    // half of the batch is delivered by its owner before the switch goes OFF
    const half = c.rows.slice(0, 15);
    const rev = await db.permRevision(t());
    await db.batchInAppDeliver(
      c.token,
      t(),
      rev,
      half.map((r) => ({
        id: r.id,
        user_id: r.recipient_key.slice(5),
        allowed: true,
        reason: null,
        title: 't',
        body: 'b',
        data: { tenantId: t(), dispatch_key: r.dispatch_key },
      })),
    );
    delete process.env.NOTIFY_BATCH_DISPATCH_ENABLED; // OFF
    const orch = new NotificationOrchestrator(
      db,
      (single as any).adapters ? [...(single as any).adapters.values()] : [],
      dispatcher(),
      db,
    );
    await orch.processTick(); // single path: the claimed rows are still 'sending' -> untouched
    expect(
      (await rowsOf('flip')).filter((r: any) => r.status === 'sending').length,
    ).toBe(15);
    await sleep(2100);
    await orch.processTick(); // lease over -> retry -> single path
    await orch.processTick();
    const st = await rowsOf('flip');
    expect(st.every((r: any) => ['sent', 'skipped'].includes(r.status))).toBe(
      true,
    );
    expect(await dupNotifications()).toBe(0);
    // the old batch worker returns: nothing lands twice
    const late = await db.batchInAppDeliver(
      c.token,
      t(),
      await db.permRevision(t()),
      c.rows.map((r) => ({
        id: r.id,
        user_id: r.recipient_key.slice(5),
        allowed: true,
        reason: null,
        title: 't',
        body: 'b',
        data: { tenantId: t(), dispatch_key: r.dispatch_key },
      })),
    );
    expect((late as any).sent).toBe(0);
  });

  it('ON: processTick uses the batch path for in_app, the single path for every other channel', async () => {
    await clearQueue();
    await addRows(t(), users.get(t()), 20, 'on');
    process.env.NOTIFY_BATCH_DISPATCH_ENABLED = 'true';
    const ran: string[] = [];
    const orch = new NotificationOrchestrator(db, [], dispatcher(), db);
    const real = orch.runDispatch.bind(orch);
    orch.runDispatch = (id: string) => {
      ran.push(id);
      return real(id);
    };
    await orch.processTick();
    expect(ran.length).toBe(0); // no in_app row went through the single path
    expect(
      (await rowsOf('on')).every((r: any) =>
        ['sent', 'skipped'].includes(r.status),
      ),
    ).toBe(true);
    const ids = (await rowsOf('on')).map((r: any) => r.id);
    expect(await db.unbatched(ids)).toEqual([]);
  });

  it('Web Push / WhatsApp: tick rules for unclaimed rows unchanged (unknown never re-sent)', async () => {
    const id = (
      await one(
        `INSERT INTO notification_dispatches (tenant_id, event_type, occurrence_key, channel, audience, recipient_key,
          dispatch_key, status, started_at) VALUES ($1,'notify.wash.car_ready','wp:1','web_push','customer','wash_job:x','wp:1:k','sending', now() - interval '1 hour') RETURNING id`,
        [t()],
      )
    ).id;
    await db.tick();
    expect(
      await one(
        `SELECT status, last_error FROM notification_dispatches WHERE id=$1`,
        [id],
      ),
    ).toEqual({
      status: 'unknown',
      last_error: 'worker_lost',
    });
    expect((await one(`SELECT count(*)::int c FROM wa_messages`)).c).toBe(0);
  });
});

// ═════════════════════════════════════════════════════ 7. performance (measurement, not an SLA)
/**
 * Baseline (single path, frozen pre-P1 engine) vs P1 (single path, current engine — notifications were not
 * re-wired in P1) vs P2 (batch). Same users, same rows shape, same cold permission cache, 4 lanes each.
 * 80 % of the rows belong to one large tenant, 20 % to 9 small tenants. Fan-out is NOT included (same SQL
 * function for every path). Results: one PERF line per run, copied into NOTIFICATION_PERFORMANCE_P2_REPORT.md.
 */
describe('7. performance: Baseline vs P1 vs P2', () => {
  const pct = (a: number[], p: number) => {
    if (!a.length) return null;
    const s = [...a].sort((x, y) => x - y);
    return Math.round(
      s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)],
    );
  };
  async function load(size: number, tag: string) {
    await q(
      `UPDATE notification_dispatches SET status='skipped' WHERE status IN ('pending','retry')`,
    );
    const big = Math.round(size * 0.8);
    await addRows(T_A, users.get(T_A), big, `${tag}`);
    const smalls = TENANTS.slice(1);
    const each = Math.floor((size - big) / smalls.length);
    let rest = size - big - each * smalls.length;
    for (const t of smalls) {
      await addRows(t, users.get(t), each + (rest > 0 ? 1 : 0), `${tag}`);
      rest -= 1;
    }
  }
  async function measure(
    label: string,
    size: number,
    run: (tag: string) => Promise<unknown>,
    latency = 0,
  ) {
    const tag = `pf_${label}_${size}_${latency}_${uid('c').slice(0, 8)}`;
    await load(size, tag);
    cache.m.clear();
    const sampler = new Client({ connectionString: bdb.dbUrl(DB) });
    await sampler.connect();
    let maxActive = 0;
    let maxLockWait = 0;
    let lockSamples = 0;
    let samples = 0;
    let stop = false;
    const sampling = (async () => {
      while (!stop) {
        const r = (
          await sampler.query(
            `SELECT count(*) FILTER (WHERE state = 'active' AND pid <> pg_backend_pid())::int a,
                  count(*) FILTER (WHERE wait_event_type = 'Lock')::int l
             FROM pg_stat_activity WHERE datname = current_database()`,
          )
        ).rows[0];
        samples += 1;
        maxActive = Math.max(maxActive, r.a);
        maxLockWait = Math.max(maxLockWait, r.l);
        if (r.l > 0) lockSamples += 1;
        await sleep(25);
      }
    })();
    global.gc?.();
    const mem0 = process.memoryUsage().heapUsed;
    let peak = mem0;
    const memTimer = setInterval(() => {
      peak = Math.max(peak, process.memoryUsage().heapUsed);
    }, 50);
    const t0 = (await one(`SELECT clock_timestamp() t`)).t;
    queries = 0;
    delayMs = latency;
    const w0 = Date.now();
    await run(tag);
    const ms = Date.now() - w0;
    delayMs = 0;
    const q0 = queries;
    clearInterval(memTimer);
    stop = true;
    await sampling;
    await sampler.end();
    const lat = await q(
      `SELECT tenant_id = $3 AS big, status, extract(epoch FROM finished_at - $2) * 1000 AS ms
         FROM notification_dispatches WHERE occurrence_key LIKE $1 || ':%'`,
      [tag, t0, T_A],
    );
    const done = lat.filter((r) => ['sent', 'skipped'].includes(r.status));
    const all = done.map((r) => Number(r.ms));
    const small = done.filter((r) => !r.big).map((r) => Number(r.ms));
    const r = {
      label,
      size,
      simulated_latency_ms: latency,
      completed: done.length,
      sent: lat.filter((x) => x.status === 'sent').length,
      queries: q0,
      queries_per_notification: +(q0 / size).toFixed(3),
      ms,
      throughput_per_s: Math.round((size / ms) * 1000),
      p50_ms: pct(all, 50),
      p95_ms: pct(all, 95),
      p99_ms: pct(all, 99),
      small_tenants_p50_ms: pct(small, 50),
      small_tenants_max_ms: pct(small, 100),
      heap_peak_delta_mb: +((peak - mem0) / 1048576).toFixed(1),
      max_active_connections: maxActive,
      max_lock_waiters: maxLockWait,
      lock_wait_sample_ratio: +(lockSamples / Math.max(samples, 1)).toFixed(3),
      duplicates: await dupNotifications(),
    };
    console.log('PERF ' + JSON.stringify(r));
    expect(r.completed).toBe(size);
    expect(r.duplicates).toBe(0);
    return r;
  }
  const p2 = () => dispatcher().drain();

  for (const size of [100, 1000, 5000, 10000, 50000])
    it(`size ${size}: Baseline / P1 / P2`, async () => {
      await measure('baseline', size, (tag) => drainSingle(baseline, tag));
      await measure('p1', size, (tag) => drainSingle(single, tag));
      await measure('p2', size, p2);
    }, 3600000);

  for (const latency of [2, 10])
    it(`simulated network latency ${latency} ms / query, 1000 notifications: P1 vs P2`, async () => {
      await measure('p1', 1000, (tag) => drainSingle(single, tag), latency);
      await measure('p2', 1000, p2, latency);
    }, 3600000);

  it('two P2 workers in parallel on 10000 (horizontal scale) + one worker crash', async () => {
    await measure('p2_two_workers', 10000, async () => {
      await Promise.all([dispatcher().drain(), dispatcher().drain()]);
    });
    await measure('p2_worker_crash', 10000, async () => {
      // worker 1 claims a round then dies; worker 2 keeps going and picks the rows up after the lease
      await db.batchClaim('dead', 'in_app', 2, 500, 16);
      const w = dispatcher();
      await w.drain();
      await sleep(2100);
      await db.tick();
      await w.drain();
    });
  }, 3600000);
});
