/**
 * Unified multi-channel notifications — real integration tests on an ISOLATED throw-away database.
 *
 * Upgrade path exactly like production: every migration, legacy data, booking 340–346 (engine activated for A),
 * WhatsApp 347–353 and the notification core 354. Bookings go through the REAL booking engine; WhatsApp goes
 * through the REAL SendWorkerService with the FakeWhatsAppProvider (no network); Web Push uses the REAL core
 * WebPushSender with a recording transport (no network); in-app rows go to the real notifications table.
 * Loopback only (process.env.DATABASE_URL, if set, must be loopback too).
 *
 * Run: node test/local-db/run-integration.js src/core/notification/__tests__/notification-orchestrator.integration.spec.ts
 */
import * as fs from 'fs';
import * as path from 'path';
import { Client, Pool } from 'pg';
import { SendWorkerService } from '../../../modules/whatsapp/messaging/send-worker.service';
import { FakeWhatsAppProvider } from '../../../modules/whatsapp/messaging/whatsapp-provider';
import { WebPushCarReadyNotifier } from '../../../modules/wash-queue/web-push-car-ready.notifier';
import {
  CAR_READY_PUSH,
  WebPushSender,
  WebPushTransport,
} from '../channels/web-push.sender';
import { ChannelRegistry } from '../channel-registry.service';
import {
  InAppChannelAdapter,
  WebPushChannelAdapter,
  WhatsAppChannelAdapter,
} from '../orchestrator/channel-adapters';
import { NotificationOrchestrator } from '../orchestrator/notification-orchestrator.service';
import { NotifyingCarReadyNotifier } from '../orchestrator/notifying-car-ready.notifier';
import type { NotifyDb } from '../orchestrator/notify.types';
import { PermissionEngineAuthorizer } from '../orchestrator/recipient-authorizer';
import { PermissionsService } from '../../permissions/permissions.service';
import { outboxConsumers } from '../../outbox/outbox-consumers';
import { OutboxProcessor } from '../../outbox/outbox.processor';

jest.mock('web-push', () => ({
  setVapidDetails: jest.fn(),
  sendNotification: jest.fn(),
}));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const webpushMock = require('web-push') as { sendNotification: jest.Mock };
// eslint-disable-next-line @typescript-eslint/no-require-imports
const bdb = require('../../../../test/local-db/booking/booking-db.js');

const ROOT = path.resolve(__dirname, '../../../..');
const DB = `notify_it_${Date.now().toString(36)}`;
const SEED = fs.readFileSync(
  path.join(ROOT, 'test/local-db/booking/legacy-seed.sql'),
  'utf8',
);
const LATE_RE = /^3(4[7-9]|5[0-9])_(whatsapp|notification)_/;

const T_A = 'a0000000-0000-4000-8000-000000000000'; // restaurant (+ car_wash activity added below)
const T_B = 'b0000000-0000-4000-8000-000000000000'; // cafe
const A1 = 'a0000000-0000-4000-8000-0000000000a1';
const A2 = 'a0000000-0000-4000-8000-0000000000a2';
const OWNER_A = 'a0000000-0000-4000-8000-000000007100';
const MGR_A1 = 'a0000000-0000-4000-8000-000000007200';
const CASH_A1 = 'a0000000-0000-4000-8000-000000007300';
const OWNER_B = 'b0000000-0000-4000-8000-000000007100';
const ADMIN = 'a0000000-0000-4000-8000-00000000ad00';
const tbl = (n: number) => `a0000000-0000-4000-8000-0000000000d${n}`;
const PHONE = '0551234567';

let pool: Pool;
let provider: FakeWhatsAppProvider;
let worker: SendWorkerService;
let orch: NotificationOrchestrator;
let db: NotifyDb;
let pushCalls: { endpoint: string; payload: string; ttl: number }[] = [];
let pushBehaviour: (endpoint: string) => 'ok' | 410 | 500 | 'hang' = () => 'ok';
let n = 0;
const uid = () => {
  n += 1;
  return `d${n.toString(16).padStart(7, '0')}-0000-4000-8000-${Date.now().toString(16).slice(-12).padStart(12, '0')}`;
};

async function q<T = any>(sql: string, p: unknown[] = []): Promise<T[]> {
  return (await pool.query(sql, p)).rows as T[];
}
async function one<T = any>(sql: string, p: unknown[] = []): Promise<T> {
  return (await q<T>(sql, p))[0];
}
async function err(sql: string, p: unknown[] = []): Promise<string> {
  try {
    await pool.query(sql, p);
  } catch (e) {
    return (e as Error).message;
  }
  return 'NO_ERROR';
}
const num = (v: unknown) => Number(v);
const rpc = async (fn: string, args: unknown[]) =>
  (
    await one(
      `SELECT ${fn}(${args.map((_, i) => `$${i + 1}`).join(',')}) r`,
      args,
    )
  ).r;

/** pg-backed NotifyDb: the same SQL functions the API calls through PostgREST */
function makeDb(): NotifyDb {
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
    markPushSent: async (ids) => {
      if (ids.length)
        await q(
          'UPDATE tracking_push_subscriptions SET sent_at = now() WHERE id = ANY($1)',
          [ids],
        );
    },
  };
}

/**
 * The REAL PermissionsService, reading the isolated DB through a tiny PostgREST-shaped shim that supports exactly
 * the query chains PermissionsService uses (select / eq / neq / is / maybeSingle + the user_roles -> roles embed).
 */
function pgSupabase() {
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
          where.push(`${c} = $${args.length}`);
          return b;
        },
        neq(c: string, v: unknown) {
          args.push(v);
          where.push(`${c} <> $${args.length}`);
          return b;
        },
        is(c: string, v: null) {
          where.push(`${c} IS ${v === null ? 'NULL' : 'NOT NULL'}`);
          return b;
        },
        maybeSingle() {
          single = true;
          return b;
        },
        then(res: (v: unknown) => unknown, rej: (e: unknown) => unknown) {
          const embed = cols.startsWith('role:roles');
          const sql = embed
            ? `SELECT json_build_object('name', r.name) AS role FROM user_roles t JOIN roles r ON r.id = t.role_id`
            : `SELECT ${cols} FROM ${table} t`;
          const w = where.map((x) => 't.' + x);
          return pool
            .query(`${sql}${w.length ? ' WHERE ' + w.join(' AND ') : ''}`, args)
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
const memCache = new Map<string, unknown>();
const cache = {
  get: (k: string) => Promise.resolve(memCache.get(k) ?? null),
  set: (k: string, v: unknown) => {
    memCache.set(k, v);
    return Promise.resolve();
  },
  del: (k: string) => {
    memCache.delete(k);
    return Promise.resolve();
  },
  // RedisCacheService.delByPrefix (SCAN MATCH `${prefix}*`), used by invalidateRole since the 2026-12-01 hardening
  delByPrefix: (prefix: string) => {
    // permission keys only contain [a-z0-9:-] besides the '*' wildcard
    const re = new RegExp('^' + prefix.split('*').join('.*'));
    for (const k of [...memCache.keys()]) if (re.test(k)) memCache.delete(k);
    return Promise.resolve();
  },
};
let perms: PermissionsService;

/** core channel registry with an in-app channel writing the SAME row shape as InAppChannel */
function makeRegistry() {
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

const transport: WebPushTransport = (sub, payload, options) => {
  const b = pushBehaviour(sub.endpoint);
  if (b === 'hang') return new Promise(() => undefined);
  pushCalls.push({ endpoint: sub.endpoint, payload, ttl: options.TTL });
  if (b === 410)
    return Promise.reject(
      Object.assign(new Error('gone'), { statusCode: 410 }),
    );
  if (b === 500)
    return Promise.reject(
      Object.assign(new Error('boom'), { statusCode: 500 }),
    );
  return Promise.resolve({ statusCode: 201 });
};

function makeWorker() {
  const repo = {
    prepare: (id: string) => rpc('fn_wa_message_prepare', [id]),
    attemptStart: (id: string) => rpc('fn_wa_message_attempt_start', [id]),
    attemptResult: (a: string, o: string, p: string | null, e: string | null) =>
      rpc('fn_wa_message_attempt_result', [a, o, p, e]),
  };
  return new SendWorkerService(repo as never, provider);
}

async function fund(tenant: string) {
  const pk = (
    await one(
      `SELECT id FROM wa_packages WHERE code='starter' AND environment='test'`,
    )
  ).id;
  const p = await one(
    `SELECT * FROM fn_wa_purchase_create($1,NULL,$2,$3,$4,'test','mock')`,
    [tenant, pk, uid(), ADMIN],
  );
  await one(`SELECT fn_wa_payment_event('mock',$1,$2,$3,$4,true)`, [
    uid(),
    p.id,
    `pay_${p.id}`,
    p.total_mr,
  ]);
}
async function connectWa(tenant: string, owner: string, phone: string) {
  await one(`SELECT fn_wa_account_connect_fake($1,$2,'Biz',$3)`, [
    tenant,
    phone,
    owner,
  ]);
  await one(`SELECT fn_wa_account_update($1,'{"enabled":true}',$2,'enable')`, [
    tenant,
    owner,
  ]);
  for (let i = 0; i < 4; i += 1) await fund(tenant);
}
async function assertWallet(tenant: string) {
  const w = await one('SELECT * FROM wa_wallets WHERE tenant_id=$1', [tenant]);
  if (!w) return;
  expect(w.integrity_hold).toBe(false);
  const open = await one(
    `SELECT coalesce(sum(amount_mr),0) s FROM wa_reservations WHERE tenant_id=$1 AND status='reserved'`,
    [tenant],
  );
  expect(num(w.reserved_mr)).toBe(num(open.s));
  expect((await one('SELECT fn_wa_wallet_rebuild($1) r', [tenant])).r.ok).toBe(
    true,
  );
  expect((await one('SELECT fn_wa_wallet_verify($1) r', [tenant])).r.ok).toBe(
    true,
  );
}
const wallet = (t: string) =>
  one(
    'SELECT available_mr a, reserved_mr r FROM wa_wallets WHERE tenant_id=$1',
    [t],
  ).then((w) => ({
    a: num(w.a),
    r: num(w.r),
  }));

let hour = 0;
async function book(phone: string | null = PHONE, branch = A1, table = 5) {
  hour += 3;
  const rid = (
    await one(
      `SELECT id FROM booking_resources WHERE table_id=$1 AND deleted_at IS NULL`,
      [tbl(table)],
    )
  ).id;
  return one(
    `SELECT * FROM fn_booking_reservation_create($1,$2,'restaurant',ARRAY[$3]::uuid[],'N guest',$4,2,
       date_trunc('hour', now()) + make_interval(days => 3, hours => $5), NULL, NULL, $6, NULL)`,
    [T_A, branch, rid, phone, hour, OWNER_A],
  );
}
const outboxFor = (entityId: string) =>
  q(
    `SELECT * FROM domain_events_outbox WHERE event_type LIKE 'notify.%' AND payload->>'entity_id'=$1 ORDER BY created_at`,
    [entityId],
  );
const dispatchesFor = (entityId: string) =>
  q(
    `SELECT * FROM notification_dispatches WHERE payload->>'entity_id'=$1 ORDER BY channel, recipient_key`,
    [entityId],
  );
const waFor = (entityId: string) =>
  q(`SELECT * FROM wa_messages WHERE entity_id=$1 ORDER BY created_at`, [
    entityId,
  ]);
const platform = (emit: boolean | null, legacy: boolean | null) =>
  one(`SELECT * FROM fn_notify_platform_set($1,$2,$3)`, [emit, legacy, ADMIN]);

async function washJob(
  tenant = T_A,
  branch = A1,
  customerPhone: string | null = PHONE,
) {
  let customer: string | null = null;
  if (customerPhone) {
    const ex = await one(
      `SELECT id FROM customers WHERE tenant_id=$1 AND phone=$2 LIMIT 1`,
      [tenant, customerPhone],
    );
    customer =
      ex?.id ??
      (
        await one(
          `INSERT INTO customers (tenant_id, full_name, phone) VALUES ($1,'Wash C',$2) RETURNING id`,
          [tenant, customerPhone],
        )
      ).id;
  }
  hour += 1;
  const j = await one(
    `INSERT INTO wash_jobs (tenant_id, branch_id, customer_id, plate, status, queue_number, ready_at)
     VALUES ($1,$2,$3,'ABC ' || $4::text,'ready',$4::int,now()) RETURNING *`,
    [tenant, branch, customer, hour],
  );
  const tok = await one(
    `INSERT INTO order_tracking_tokens (tenant_id, job_id, token_hash, expires_at)
     VALUES ($1,$2,encode(sha256(gen_random_uuid()::text::bytea),'hex'), now() + interval '1 day') RETURNING id`,
    [tenant, j.id],
  );
  for (const e of ['https://push.test/a', 'https://push.test/b'])
    await q(
      `INSERT INTO tracking_push_subscriptions (tenant_id, token_id, endpoint, p256dh, auth) VALUES ($1,$2,$3,'k','s')`,
      [tenant, tok.id, `${e}/${j.id}`],
    );
  return j;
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
  // test fixture: the car_wash activity code (wash tenants in production carry it the same way)
  await c.query(
    `INSERT INTO activity_definitions SELECT (jsonb_populate_record(NULL::activity_definitions,
       to_jsonb(d) || '{"code":"car_wash","name_en":"Car wash"}'::jsonb)).* FROM activity_definitions d
      WHERE code='restaurant' ON CONFLICT DO NOTHING`,
  );
  await c.query(
    `INSERT INTO tenant_activities (tenant_id, activity_code) VALUES ($1,'car_wash')`,
    [T_A],
  );
  await c.end();
  pool = new Pool({ connectionString: bdb.dbUrl(DB), max: 40 });
  pool.on('error', () => undefined);
  provider = new FakeWhatsAppProvider();
  worker = makeWorker();
  db = makeDb();
  perms = new PermissionsService(pgSupabase() as never, cache as never);
  const sender = new WebPushSender(transport);
  orch = new NotificationOrchestrator(db, [
    new WhatsAppChannelAdapter(db),
    new WebPushChannelAdapter(db, sender),
    new InAppChannelAdapter(
      db,
      makeRegistry(),
      new PermissionEngineAuthorizer(perms),
    ),
  ]);
}, 300000);

afterAll(async () => {
  await pool?.end();
  await bdb.dropDb(DB);
}, 60000);

beforeEach(() => {
  pushCalls = [];
  pushBehaviour = () => 'ok';
});

// ═════════════════════════════════════════════════════════════ 0. defaults & safety
describe('0. defaults: everything new is OFF; schema is locked down', () => {
  it('platform switches default OFF (emit) / legacy direct path ON; staff WhatsApp OFF with no row', async () => {
    expect(
      await one(
        'SELECT emit_enabled, legacy_booking_direct FROM notification_platform',
      ),
    ).toEqual({
      emit_enabled: false,
      legacy_booking_direct: true,
    });
    expect(await one(`SELECT count(*)::int c FROM wa_staff_settings`)).toEqual({
      c: 0,
    });
    expect(await rpc('fn_wa__staff_enabled', [T_A])).toBe(false);
    expect(await one(`SELECT live_sending_enabled FROM wa_platform`)).toEqual({
      live_sending_enabled: false,
    });
  });

  it('service_role: SELECT only on new tables; cannot switch staff WhatsApp on by writing the table; helpers not callable', async () => {
    const g = await one(`SELECT
      has_table_privilege('service_role','wa_staff_settings','INSERT') si,
      has_table_privilege('service_role','wa_staff_settings','UPDATE') su,
      has_table_privilege('service_role','notification_dispatches','INSERT') di,
      has_table_privilege('service_role','notification_dispatches','SELECT') ds,
      has_column_privilege('service_role','wa_staff_consents','verify_hash','SELECT') vh,
      has_function_privilege('service_role','fn_notify__claim(uuid,uuid,uuid,text,text,text,text,text,text,jsonb,timestamptz,integer,text)','EXECUTE') cl,
      has_function_privilege('service_role','fn_wa_message_void(uuid,text)','EXECUTE') vo,
      has_function_privilege('anon','fn_notify_fanout(uuid)','EXECUTE') an`);
    expect(g).toEqual({
      si: false,
      su: false,
      di: false,
      ds: true,
      vh: false,
      cl: false,
      vo: true,
      an: false,
    });
    expect(
      (await q(`SELECT 1 FROM pg_proc WHERE proname='fn_wa_message_create'`))
        .length,
    ).toBe(1); // no overload
  });

  it('whatsapp.staff.manage: owner only by default (owner may delegate it); superadmin does not hold it', async () => {
    const r = await q(
      `SELECT role FROM role_permissions WHERE permission_key='whatsapp.staff.manage' AND is_granted ORDER BY role`,
    );
    expect(r.map((x) => x.role)).toEqual(['owner']);
  });

  it('setup: WhatsApp fake account (A) + funded wallet + customer consent; emit stays OFF => only the legacy path', async () => {
    await connectWa(T_A, OWNER_A, '+966500000001');
    await one(`SELECT fn_wa_consent_set($1,$2,true,'booking_form',$3)`, [
      T_A,
      PHONE,
      OWNER_A,
    ]);
    const r = await book();
    expect(await outboxFor(r.id)).toHaveLength(0);
    const d = await dispatchesFor(r.id);
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({
      channel: 'whatsapp',
      status: 'handed_off',
      created_by_path: 'legacy',
    });
    expect(await waFor(r.id)).toHaveLength(1);
  });
});

// ═════════════════════════════════════════════════ 1. events, guarantees, recovery
describe('1. outbox guarantees: same transaction, never blocking, recovered from the business record', () => {
  it('emit ON: a booking writes its notify events in the same transaction; a rolled-back booking writes none', async () => {
    await platform(true, null);
    const r = await book();
    const ev = await outboxFor(r.id);
    expect(ev.map((e) => e.event_type).sort()).toEqual([
      'notify.booking.reservation_confirmed',
      'notify.booking.reservation_created',
    ]);
    const c = await pool.connect();
    let rolled: string;
    try {
      await c.query('BEGIN');
      const rid = (
        await c.query(`SELECT id FROM booking_resources WHERE table_id=$1`, [
          tbl(4),
        ])
      ).rows[0].id;
      rolled = (
        await c.query(
          `SELECT * FROM fn_booking_reservation_create($1,$2,'restaurant',ARRAY[$3]::uuid[],'rb',$4,2,
             date_trunc('hour', now()) + interval '9 days', NULL, NULL, NULL, NULL)`,
          [T_A, A1, rid, PHONE],
        )
      ).rows[0].id;
      await c.query('ROLLBACK');
    } finally {
      c.release();
    }
    expect(await outboxFor(rolled!)).toHaveLength(0);
    expect(await dispatchesFor(rolled!)).toHaveLength(0);
  });

  it('#T1 outbox insert FAILS: the booking still commits; the event is recovered from booking_events, sent once', async () => {
    await q(
      `ALTER TABLE domain_events_outbox ADD CONSTRAINT tmp_block_notify CHECK (event_type NOT LIKE 'notify.%') NOT VALID`,
    );
    let r: any;
    try {
      r = await book();
      expect(r.status).toBe('confirmed');
      expect(await outboxFor(r.id)).toHaveLength(0);
    } finally {
      await q(
        `ALTER TABLE domain_events_outbox DROP CONSTRAINT tmp_block_notify`,
      );
    }
    const legacy = await waFor(r.id); // the legacy direct path is independent of the outbox
    expect(legacy).toHaveLength(1);
    expect(
      (await rpc('fn_notify_recover', [])).booking_emitted,
    ).toBeGreaterThanOrEqual(2);
    expect(await outboxFor(r.id)).toHaveLength(2);
    await orch.processTick();
    await orch.processTick();
    expect(await waFor(r.id)).toHaveLength(1); // same shared claim => still one WhatsApp message
    expect((await outboxFor(r.id)).every((e) => e.status === 'processed')).toBe(
      true,
    );
    // recovery is idempotent
    await rpc('fn_notify_recover', []);
    expect(await outboxFor(r.id)).toHaveLength(2);
  });

  it('#T2 Redis down: nothing relays; the DB-driven tick fans out pending events and stuck "processing" ones', async () => {
    const r = await book();
    const ev = await outboxFor(r.id);
    expect(ev.every((e) => e.status === 'pending')).toBe(true);
    // a relay worker died while holding one event
    await q(
      `UPDATE domain_events_outbox SET status='processing', processed_at = now() - interval '1 hour' WHERE id=$1`,
      [ev[0].id],
    );
    await orch.processTick();
    const after = await outboxFor(r.id);
    expect(after.every((e) => e.status === 'processed')).toBe(true);
    const inApp = (await dispatchesFor(r.id)).filter(
      (d) => d.channel === 'in_app',
    );
    expect(inApp.length).toBeGreaterThan(0);
    expect(inApp.every((d) => d.status === 'sent')).toBe(true);
  });

  it('the Redis relay path refuses to "process" a notify event without the consumer (never lost)', async () => {
    const r = await book();
    const ev = (await outboxFor(r.id))[0];
    const repo = { markProcessed: jest.fn(), markFailed: jest.fn() };
    const p = new OutboxProcessor(repo as never);
    await expect(p.process({ data: ev } as never)).rejects.toThrow(
      /consumer is not active/,
    );
    expect(repo.markProcessed).not.toHaveBeenCalled();
    expect(repo.markFailed).toHaveBeenCalled();
    // with the consumer registered the same relay path works, idempotently
    outboxConsumers.register('notify.', async (e) => {
      await orch.handleEvent(e.id);
    });
    await p.process({ data: ev } as never);
    expect(repo.markProcessed).toHaveBeenCalled();
    // non-notify events are relayed exactly as before (log only)
    await p.process({
      data: { ...ev, id: uid(), event_type: 'inventory.stock_changed' },
    } as never);
  });

  it('orchestrator crash after fan-out: dispatch rows wait; the tick runs them; an in-app crash after insert is not duplicated', async () => {
    const r = await book();
    const ev = (await outboxFor(r.id)).find(
      (e) => e.event_type === 'notify.booking.reservation_created',
    );
    const { dispatches } = await db.fanout(ev.id); // crash here: nothing run
    const inApp = (await dispatchesFor(r.id)).filter(
      (d) => d.channel === 'in_app',
    );
    expect(inApp.every((d) => d.status === 'pending')).toBe(true);
    // one in-app dispatch crashes AFTER the row was written, BEFORE finish
    const b = await db.begin(inApp[0].id);
    await makeRegistry()
      .get('in_app')
      .send({
        to: inApp[0].recipient_key.slice(5),
        title: 't',
        body: 'b',
        data: {
          tenantId: T_A,
          type: inApp[0].event_type,
          dispatch_key: inApp[0].dispatch_key,
        },
      });
    expect(b.proceed).toBe(true);
    const t = await rpc('fn_notify_tick', [new Date(Date.now() + 3600e3)]);
    expect(t.retry).toBeGreaterThanOrEqual(1);
    for (const id of dispatches) await orch.runDispatch(id);
    for (const d of inApp)
      expect(
        (
          await one(
            `SELECT count(*)::int c FROM notifications WHERE data->>'dispatch_key'=$1`,
            [d.dispatch_key],
          )
        ).c,
      ).toBe(1);
  });
});

// ═══════════════════════════════════════════════════════════ 2. dedupe / dual run
describe('2. dedupe at every level; dual run under concurrency; rollback to the legacy path', () => {
  it('#T4 legacy direct path + orchestrator x20 concurrently on the same events => ONE dispatch per channel/recipient, ONE message, ONE reservation', async () => {
    const r = await book();
    const ev = await outboxFor(r.id);
    const be = await one(
      `SELECT id FROM booking_events WHERE entity_id=$1 AND action='reservation.create'`,
      [r.id],
    );
    await Promise.all([
      ...Array.from({ length: 10 }, () =>
        q(`SELECT fn_wa__process_booking_event($1)`, [be.id]),
      ),
      ...Array.from({ length: 10 }, () =>
        Promise.all(ev.map((e) => orch.handleEvent(e.id))),
      ),
    ]);
    const d = await dispatchesFor(r.id);
    const keys = d.map((x) => x.dispatch_key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(d.filter((x) => x.channel === 'whatsapp')).toHaveLength(1);
    const m = await waFor(r.id);
    expect(m).toHaveLength(1);
    await Promise.all(Array.from({ length: 5 }, () => worker.process(m[0].id)));
    expect(
      await one(
        `SELECT count(*)::int c FROM wa_reservations WHERE message_id=$1`,
        [m[0].id],
      ),
    ).toEqual({ c: 1 });
    expect(
      await one(
        `SELECT count(*)::int c FROM wa_message_attempts WHERE message_id=$1`,
        [m[0].id],
      ),
    ).toEqual({ c: 1 });
    expect(
      await one(
        `SELECT count(*)::int c FROM wa_wallet_ledger WHERE idempotency_key=$1`,
        ['reserve:' + m[0].id],
      ),
    ).toEqual({ c: 1 });
    await assertWallet(T_A);
  });

  it('#T5 rollback to the legacy path (emit OFF) and forward again: nothing accepted is re-sent, nothing pending is dropped', async () => {
    const r = await book();
    const ev = await outboxFor(r.id);
    await platform(false, true); // rollback
    const be = await one(
      `SELECT id FROM booking_events WHERE entity_id=$1 AND action='reservation.create'`,
      [r.id],
    );
    await q(`SELECT fn_wa__process_booking_event($1)`, [be.id]);
    const m = await waFor(r.id);
    expect(m).toHaveLength(1);
    expect(await worker.process(m[0].id)).toBe('accepted');
    const sent = provider.sent.length;
    await platform(true, false); // forward: orchestrator only
    for (const e of ev) await orch.handleEvent(e.id);
    await orch.processTick();
    expect(await waFor(r.id)).toHaveLength(1);
    expect(await worker.process(m[0].id)).not.toBe('accepted');
    expect(provider.sent.length).toBe(sent);
    // pending events were not deleted by the switch
    expect((await outboxFor(r.id)).length).toBe(2);
    await platform(true, true);
  });

  it('audience is part of every key: a customer and a staff message for the same event never collide', async () => {
    const k = await q(
      `SELECT dispatch_key FROM notification_dispatches WHERE event_type='notify.booking.reservation_created' LIMIT 3`,
    );
    expect(k.every((x) => /:(customer|staff):/.test(x.dispatch_key))).toBe(
      true,
    );
  });
});

// ════════════════════════════════════════════ 3. WhatsApp void / stale protection
describe('3. fn_wa_message_void and re-validation inside the engine', () => {
  it('#T6 void vs send start race (x10): exactly one wins; money released once or the send proceeds; wallet exact', async () => {
    for (let i = 0; i < 10; i += 1) {
      const r = await book();
      const m = (await waFor(r.id))[0];
      expect((await rpc('fn_wa_message_prepare', [m.id])).proceed).toBe(true);
      const before = provider.sent.length;
      const [v, s] = await Promise.all([
        rpc('fn_wa_message_void', [m.id, 'race']),
        worker.process(m.id),
      ]);
      const after = await one(
        `SELECT delivery_status FROM wa_messages WHERE id=$1`,
        [m.id],
      );
      const resv = await one(
        `SELECT status FROM wa_reservations WHERE message_id=$1`,
        [m.id],
      );
      if (String(v).startsWith('voided')) {
        expect(after.delivery_status).toBe('blocked');
        expect(resv.status).toBe('released');
        expect(provider.sent.length).toBe(before);
        expect(s).not.toBe('accepted');
      } else {
        expect(v).toMatch(/^not_voidable:/);
        expect(s).toBe('accepted');
        expect(resv.status).toBe('reserved'); // accepted: never auto-released
      }
      expect(
        await one(
          `SELECT count(*)::int c FROM wa_wallet_ledger WHERE idempotency_key=$1`,
          ['release:' + m.id],
        ),
      ).toEqual({ c: String(v).startsWith('voided') ? 1 : 0 });
    }
    await assertWallet(T_A);
  });

  it('accepted / unknown messages are never voidable and their money is never released automatically', async () => {
    const r = await book();
    const m = (await waFor(r.id))[0];
    expect(await worker.process(m.id)).toBe('accepted');
    expect(await rpc('fn_wa_message_void', [m.id, 'late'])).toBe(
      'not_voidable:accepted',
    );
    expect(
      (
        await one(`SELECT status FROM wa_reservations WHERE message_id=$1`, [
          m.id,
        ])
      ).status,
    ).toBe('reserved');
  });

  it('#T7 booking cancelled after hand-off, before the send: the engine voids it at send start; nothing sent, released once', async () => {
    const r = await book();
    const m = (await waFor(r.id))[0];
    expect((await rpc('fn_wa_message_prepare', [m.id])).proceed).toBe(true);
    await one(`SELECT * FROM fn_booking_reservation_cancel($1,$2,$3)`, [
      T_A,
      r.id,
      OWNER_A,
    ]);
    const before = provider.sent.length;
    expect(await worker.process(m.id)).not.toBe('accepted');
    const x = await one(
      `SELECT delivery_status, block_reason, void_reason FROM wa_messages WHERE id=$1`,
      [m.id],
    );
    expect(x).toEqual({
      delivery_status: 'blocked',
      block_reason: 'voided:event_invalid',
      void_reason: 'event_invalid',
    });
    expect(
      (
        await one(`SELECT status FROM wa_reservations WHERE message_id=$1`, [
          m.id,
        ])
      ).status,
    ).toBe('released');
    expect(provider.sent.length).toBe(before);
    await assertWallet(T_A);
  });

  it('a stale dispatch (event no longer valid) expires in the orchestrator without reaching any channel', async () => {
    const r = await book();
    await one(`SELECT * FROM fn_booking_reservation_cancel($1,$2,$3)`, [
      T_A,
      r.id,
      OWNER_A,
    ]);
    const ev = (await outboxFor(r.id)).find(
      (e) => e.event_type === 'notify.booking.reservation_created',
    );
    await orch.handleEvent(ev.id);
    const inApp = (await dispatchesFor(r.id)).filter(
      (d) => d.channel === 'in_app',
    );
    expect(inApp.length).toBeGreaterThan(0);
    expect(inApp.every((d) => d.status === 'expired')).toBe(true);
    expect(
      (
        await one(
          `SELECT count(*)::int c FROM notifications WHERE data->>'entity_id'=$1`,
          [r.id],
        )
      ).c,
    ).toBe(0);
  });
});

// ══════════════════════════════════════════════════════════ 4. in-app staff routing
describe('4. in-app for staff: by permission and branch, tenant-controllable, isolated', () => {
  it('only staff with booking.view in the event branch (or all-branch staff) get it; another branch does not', async () => {
    const mgrA2 = uid();
    await q(
      `INSERT INTO users (id, tenant_id, branch_id, name, email, password_hash, role, is_active)
       VALUES ($1,$2,$3,'A2 mgr',$4,'x','manager',true)`,
      [mgrA2, T_A, A2, `${mgrA2}@t.invalid`],
    );
    const r = await book();
    const ev = (await outboxFor(r.id)).find(
      (e) => e.event_type === 'notify.booking.reservation_created',
    );
    await orch.handleEvent(ev.id);
    const users = (await dispatchesFor(r.id))
      .filter((d) => d.channel === 'in_app')
      .map((d) => d.recipient_key);
    const expected = await q(
      `SELECT 'user:' || user_id k FROM fn_notify__staff_candidates($1,$2)`,
      [T_A, A1],
    );
    expect(users.sort()).toEqual(expected.map((x) => x.k).sort());
    // who actually received it = the permission engine's decision for each candidate
    const got = await q(
      `SELECT user_id::text u FROM notifications WHERE data->>'entity_id'=$1`,
      [r.id],
    );
    for (const k of users) {
      const u = k.slice(5);
      const m = await db.memberState(T_A, u, A1);
      const allowed = await new PermissionEngineAuthorizer(perms).can(
        { id: u, role: m.role ?? '', roles: m.roles ?? [], tenantId: T_A },
        'booking.view',
      );
      expect({ u, got: got.some((g) => g.u === u) }).toEqual({
        u,
        got: allowed,
      });
    }
    expect(got.map((g) => g.u)).toContain(OWNER_A);
    expect(users).not.toContain(`user:${mgrA2}`);
    expect(users).not.toContain(`user:${OWNER_B}`);
  });

  it('tenant can switch an in-app event off (and per branch); WhatsApp cannot be toggled here; no-source / wrong-activity refused; audited', async () => {
    await one(
      `SELECT fn_notify_channel_set($1,'notify.booking.reservation_created','in_app','staff',$2,false,$3)`,
      [T_A, A1, OWNER_A],
    );
    const r = await book();
    const ev = (await outboxFor(r.id)).find(
      (e) => e.event_type === 'notify.booking.reservation_created',
    );
    await orch.handleEvent(ev.id);
    expect(
      (await dispatchesFor(r.id)).filter((d) => d.channel === 'in_app'),
    ).toHaveLength(0);
    await one(
      `SELECT fn_notify_channel_set($1,'notify.booking.reservation_created','in_app','staff',$2,true,$3)`,
      [T_A, A1, OWNER_A],
    );
    expect(
      await err(
        `SELECT fn_notify_channel_set($1,'notify.booking.reservation_confirmed','whatsapp','customer',NULL,false,$2)`,
        [T_A, OWNER_A],
      ),
    ).toMatch(/WhatsApp is configured/);
    expect(
      await err(
        `SELECT fn_notify_channel_set($1,'notify.order.ready','whatsapp','customer',NULL,true,$2)`,
        [T_A, OWNER_A],
      ),
    ).toMatch(/WhatsApp|NO_SOURCE/);
    expect(
      await err(
        `SELECT fn_notify_channel_set($1,'notify.wash.car_ready','web_push','customer',NULL,true,$2)`,
        [T_B, OWNER_B],
      ),
    ).toMatch(/NOT_FOR_ACTIVITY/);
    expect(
      (
        await one(
          `SELECT count(*)::int c FROM notification_audit WHERE tenant_id=$1 AND area='channel'`,
          [T_A],
        )
      ).c,
    ).toBeGreaterThanOrEqual(2);
    expect(
      (
        await q(
          `SELECT 1 FROM notification_routes WHERE NOT has_source AND default_enabled`,
        )
      ).length,
    ).toBe(0);
  });
});

// ══════════════════════════════════════════════════════════════ 5. Web Push
describe('5. Web Push: unchanged behaviour, per-subscription delivery, unknown never re-sent', () => {
  const VAPID = { VAPID_PUBLIC_KEY: 'pub', VAPID_PRIVATE_KEY: 'priv' };

  it('#T18 orchestrator path sends EXACTLY what the current notifier sends (recipients, payload, TTL, 410, stamp)', async () => {
    // current notifier (wash session file, read-only use) with web-push mocked
    Object.assign(process.env, VAPID);
    const j1 = await washJob();
    webpushMock.sendNotification.mockReset();
    webpushMock.sendNotification.mockImplementation(
      (sub: { endpoint: string }) =>
        sub.endpoint.includes('/b/')
          ? Promise.reject(
              Object.assign(new Error('gone'), { statusCode: 410 }),
            )
          : Promise.resolve({}),
    );
    const legacyRepo = {
      pendingPushForJob: (t: string, j: string) =>
        q('SELECT * FROM fn_notify_push_targets($1,$2)', [t, j]),
      markPushSent: (ids: string[]) => db.markPushSent(ids),
    };
    const legacy = new WebPushCarReadyNotifier(legacyRepo as never);
    const p1 = {
      tenantId: T_A,
      jobId: j1.id,
      branchId: A1,
      plate: j1.plate,
      queueNumber: j1.queue_number,
      customerId: null,
      orderId: null,
    };
    expect(await legacy.notify(p1)).toBe(true);
    const legacyCalls = webpushMock.sendNotification.mock.calls.map(
      (c: any[]) => ({
        endpoint: c[0].endpoint.replace(j1.id, 'J'),
        payload: c[1],
        ttl: c[2].TTL,
      }),
    );
    const legacyStamped = await q(
      `SELECT endpoint FROM tracking_push_subscriptions s JOIN order_tracking_tokens t ON t.id=s.token_id WHERE t.job_id=$1 AND s.sent_at IS NOT NULL ORDER BY 1`,
      [j1.id],
    );
    for (const k of Object.keys(VAPID)) delete process.env[k];

    // new path
    process.env.NOTIFY_ORCHESTRATOR_ENABLED = 'true';
    pushBehaviour = (e) => (e.includes('/b/') ? 410 : 'ok');
    const j2 = await washJob();
    const notifier = new NotifyingCarReadyNotifier(
      db,
      orch,
      new WebPushSender(transport),
    );
    expect(
      await notifier.notify({ ...p1, jobId: j2.id, plate: j2.plate }),
    ).toBe(true);
    delete process.env.NOTIFY_ORCHESTRATOR_ENABLED;
    const newCalls = pushCalls.map((c) => ({
      endpoint: c.endpoint.replace(j2.id, 'J'),
      payload: c.payload,
      ttl: c.ttl,
    }));
    expect(
      newCalls.sort((a, b) => a.endpoint.localeCompare(b.endpoint)),
    ).toEqual(
      legacyCalls.sort((a: any, b: any) =>
        a.endpoint.localeCompare(b.endpoint),
      ),
    );
    expect(JSON.parse(newCalls[0].payload)).toEqual(CAR_READY_PUSH.payload);
    expect(newCalls[0].ttl).toBe(600);
    const newStamped = await q(
      `SELECT endpoint FROM tracking_push_subscriptions s JOIN order_tracking_tokens t ON t.id=s.token_id WHERE t.job_id=$1 AND s.sent_at IS NOT NULL ORDER BY 1`,
      [j2.id],
    );
    expect(newStamped.length).toBe(legacyStamped.length); // sent + 410 both stamped, as before
    // web push audience is the customer tracking page, never staff
    const d = (await dispatchesFor(j2.id)).filter(
      (x) => x.channel === 'web_push',
    );
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({
      audience: 'customer',
      status: 'sent',
      mode: 'inline',
    });
  });

  it('with the orchestrator OFF the generic notifier behaves like the current one (same calls and stamps)', async () => {
    const j = await washJob();
    const notifier = new NotifyingCarReadyNotifier(
      db,
      orch,
      new WebPushSender(transport),
    );
    expect(
      await notifier.notify({
        tenantId: T_A,
        jobId: j.id,
        branchId: A1,
        plate: j.plate,
        queueNumber: 1,
        customerId: null,
        orderId: null,
      }),
    ).toBe(true);
    expect(pushCalls).toHaveLength(2);
    expect(
      pushCalls.every(
        (c) =>
          c.ttl === 600 &&
          JSON.parse(c.payload).title === CAR_READY_PUSH.payload.title,
      ),
    ).toBe(true);
    expect(await dispatchesFor(j.id)).toHaveLength(0);
  });

  it('#T3 worker dies after the push service accepted, before the record: UNKNOWN, never re-sent automatically', async () => {
    const j = await washJob();
    const evId = await rpc('fn_notify_emit_car_ready', [T_A, j.id]);
    await db.fanout(evId);
    const d = (await dispatchesFor(j.id)).find((x) => x.channel === 'web_push');
    expect((await db.begin(d.id)).proceed).toBe(true);
    const subs = await db.pushTargets(T_A, j.id);
    expect(await db.pushBegin(d.id, subs[0].id)).toBe(true);
    pushCalls.push({ endpoint: subs[0].endpoint, payload: '{}', ttl: 600 }); // provider accepted ... crash
    const t = await rpc('fn_notify_tick', [new Date(Date.now() + 3600e3)]);
    expect(t.unknown).toBeGreaterThanOrEqual(1);
    expect(
      (
        await one(`SELECT status FROM notification_dispatches WHERE id=$1`, [
          d.id,
        ])
      ).status,
    ).toBe('unknown');
    expect(
      (
        await one(
          `SELECT status FROM notification_push_deliveries WHERE dispatch_id=$1 AND subscription_id=$2`,
          [d.id, subs[0].id],
        )
      ).status,
    ).toBe('unknown');
    const calls = pushCalls.length;
    await orch.runDispatch(d.id);
    await orch.processTick();
    expect(await db.pushBegin(d.id, subs[0].id)).toBe(false);
    expect(pushCalls.length).toBe(calls);
  });

  it('#T17 one channel failing does not affect the others (push 500 -> retry; WhatsApp + business fine)', async () => {
    pushBehaviour = () => 500;
    await one(`SELECT fn_wa_tenant_event_set($1,'car_ready',true,$2)`, [
      T_A,
      OWNER_A,
    ]);
    const j = await washJob();
    const evId = await rpc('fn_notify_emit_car_ready', [T_A, j.id]);
    await orch.handleEvent(evId);
    const d = await dispatchesFor(j.id);
    expect(d.find((x) => x.channel === 'web_push').status).toBe('retry');
    expect(d.find((x) => x.channel === 'whatsapp').status).toBe('handed_off');
    expect(
      (await one(`SELECT status FROM wash_jobs WHERE id=$1`, [j.id])).status,
    ).toBe('ready');
    pushBehaviour = () => 'ok';
    await q(
      `UPDATE notification_dispatches SET next_attempt_at = now() WHERE id=$1`,
      [d.find((x) => x.channel === 'web_push').id],
    );
    await orch.processTick();
    expect(
      (
        await one(`SELECT status FROM notification_dispatches WHERE id=$1`, [
          d.find((x) => x.channel === 'web_push').id,
        ])
      ).status,
    ).toBe('sent');
  });
});

// ═══════════════════════════════════════════════════════════ 6. staff WhatsApp
describe('6. staff WhatsApp: OFF by default, explicit enable + targeting + self-verified consent', () => {
  const STAFF_PHONE = '0557770001';
  const confirmFor = async (user: string) => {
    const r = await rpc('fn_wa_staff_consent_request', [T_A, user, user]);
    return rpc('fn_wa_staff_consent_confirm', [T_A, user, user, r.test_code]);
  };
  const staffMsgs = (entity: string) =>
    q(
      `SELECT * FROM wa_messages WHERE entity_id=$1 AND audience='staff' ORDER BY created_at`,
      [entity],
    );
  const fanoutCreated = async (r: { id: string }) => {
    const ev = (await outboxFor(r.id)).find(
      (e) => e.event_type === 'notify.booking.reservation_created',
    );
    await orch.handleEvent(ev.id);
  };

  it('#D14 default: targeted + consented employee but feature OFF => no staff dispatch, direct create skipped, no money', async () => {
    await q(`UPDATE users SET phone=$2 WHERE id=$1`, [MGR_A1, STAFF_PHONE]);
    expect(await confirmFor(MGR_A1)).toBe('granted');
    const r = await book();
    await fanoutCreated(r);
    expect(
      (await dispatchesFor(r.id)).filter(
        (d) => d.channel === 'whatsapp' && d.audience === 'staff',
      ),
    ).toHaveLength(0);
    const direct = await rpc('fn_wa_message_create', [
      T_A,
      A1,
      'restaurant',
      'staff_new_booking',
      'reservation',
      r.id,
      'x',
      null,
      '{}',
      'ar',
      'staff',
      MGR_A1,
      null,
      null,
    ]);
    expect(direct).toEqual({ created: false, skipped: 'staff_disabled' });
    expect(await staffMsgs(r.id)).toHaveLength(0);
  });

  it('#D18 nobody can consent on behalf of an employee; owner enabling does not create consent', async () => {
    expect(
      await err(`SELECT fn_wa_staff_consent_request($1,$2,$3)`, [
        T_A,
        CASH_A1,
        OWNER_A,
      ]),
    ).toMatch(/only the employee/);
    expect(
      await err(`SELECT fn_wa_staff_consent_confirm($1,$2,$3,'000000')`, [
        T_A,
        CASH_A1,
        MGR_A1,
      ]),
    ).toMatch(/only the employee/);
    const r = await rpc('fn_wa_staff_consent_request', [T_A, MGR_A1, MGR_A1]);
    expect(
      await rpc('fn_wa_staff_consent_confirm', [
        T_A,
        MGR_A1,
        MGR_A1,
        r.test_code === '000000' ? '111111' : '000000',
      ]),
    ).toBe('invalid_code');
    expect(
      await rpc('fn_wa_staff_consent_confirm', [
        T_A,
        MGR_A1,
        MGR_A1,
        r.test_code,
      ]),
    ).toBe('granted');
  });

  it('platform admin cannot switch staff WhatsApp on or target it; may only STOP it (audited)', async () => {
    expect(
      await err(
        `SELECT * FROM fn_wa_staff_settings_set($1,true,NULL,false,$2)`,
        [T_A, ADMIN],
      ),
    ).toMatch(/only the business/);
    expect(
      await err(
        `SELECT fn_wa_staff_target_set($1,'staff_new_booking',NULL,'manager',NULL,true,$2)`,
        [T_A, ADMIN],
      ),
    ).toMatch(/only the business/);
    expect(
      await err(
        `SELECT * FROM fn_wa_staff_settings_set($1,true,NULL,false,$2)`,
        [T_A, OWNER_B],
      ),
    ).toMatch(/only the business/); // another tenant's owner
    expect(
      await rpc('fn_wa_staff_platform_stop', [T_A, ADMIN, 'security']),
    ).toBe(0); // already off: nothing
    expect(
      (
        await q(
          `SELECT role FROM role_permissions WHERE permission_key='whatsapp.staff.manage' AND is_granted`,
        )
      ).map((x) => x.role),
    ).toEqual(['owner']);
  });

  it('enable (owner, audited) + target role manager: the manager gets ONE WhatsApp; the cashier (not targeted) none', async () => {
    await one(`SELECT * FROM fn_wa_staff_settings_set($1,true,NULL,false,$2)`, [
      T_A,
      OWNER_A,
    ]);
    await one(
      `SELECT fn_wa_staff_target_set($1,'staff_new_booking',NULL,'manager',NULL,true,$2)`,
      [T_A, OWNER_A],
    );
    expect(
      (
        await one(
          `SELECT count(*)::int c FROM wa_platform_audit WHERE area IN ('staff_settings','staff_target')`,
        )
      ).c,
    ).toBeGreaterThanOrEqual(2);
    const r = await book();
    await fanoutCreated(r);
    await fanoutCreated(r); // replay
    const sd = (await dispatchesFor(r.id)).filter(
      (d) => d.channel === 'whatsapp' && d.audience === 'staff',
    );
    expect(sd.map((d) => d.recipient_key)).toEqual([`user:${MGR_A1}`]);
    const m = await staffMsgs(r.id);
    expect(m).toHaveLength(1);
    expect(await worker.process(m[0].id)).toBe('accepted');
    expect(m[0].to_phone).toBe('966557770001');
  });

  it('#D16 #D19 targeted user WITHOUT consent / not targeted => blocked, provider not called, wallet unchanged', async () => {
    await q(`UPDATE users SET phone='0557770002' WHERE id=$1`, [CASH_A1]);
    await one(
      `SELECT fn_wa_staff_target_set($1,'staff_new_booking',NULL,NULL,$2,true,$3)`,
      [T_A, CASH_A1, OWNER_A],
    );
    const r = await book();
    await fanoutCreated(r);
    const m = (await staffMsgs(r.id)).find(
      (x) => x.recipient_user_id === CASH_A1,
    );
    const w = await wallet(T_A);
    const sent = provider.sent.length;
    expect(await worker.process(m.id)).toBe('blocked');
    expect(
      (await one(`SELECT block_reason FROM wa_messages WHERE id=$1`, [m.id]))
        .block_reason,
    ).toBe('staff_no_consent');
    expect(provider.sent.length).toBe(sent);
    expect(await wallet(T_A)).toEqual(w);
    // not targeted at all (other branch user, no target)
    const other = uid();
    await q(
      `INSERT INTO users (id, tenant_id, branch_id, name, email, password_hash, role, is_active, phone) VALUES ($1,$2,$3,'w',$4,'x','worker',true,'0557770009')`,
      [other, T_A, A1, `${other}@t.invalid`],
    );
    expect(
      await rpc('fn_wa__staff_targeted', [T_A, 'staff_new_booking', A1, other]),
    ).toBe(false);
  });

  it('#D17 #T11 customer consent on the employee number does NOT count as staff consent', async () => {
    await one(`SELECT fn_wa_consent_set($1,'0557770002',true,'pos',$2)`, [
      T_A,
      OWNER_A,
    ]);
    const r = await book();
    await fanoutCreated(r);
    const m = (await staffMsgs(r.id)).find(
      (x) => x.recipient_user_id === CASH_A1,
    );
    expect(await worker.process(m.id)).toBe('blocked');
    expect(
      (await one(`SELECT block_reason FROM wa_messages WHERE id=$1`, [m.id]))
        .block_reason,
    ).toBe('staff_no_consent');
  });

  it('#T9 phone change invalidates consent: a reserved message is voided at send start; new messages blocked', async () => {
    const r = await book();
    await fanoutCreated(r);
    const m = (await staffMsgs(r.id)).find(
      (x) => x.recipient_user_id === MGR_A1,
    );
    expect((await rpc('fn_wa_message_prepare', [m.id])).proceed).toBe(true);
    await q(`UPDATE users SET phone='0557770055' WHERE id=$1`, [MGR_A1]);
    const sent = provider.sent.length;
    expect(await worker.process(m.id)).not.toBe('accepted');
    expect(
      (await one(`SELECT block_reason FROM wa_messages WHERE id=$1`, [m.id]))
        .block_reason,
    ).toBe('voided:staff_no_consent');
    expect(
      (
        await one(`SELECT status FROM wa_reservations WHERE message_id=$1`, [
          m.id,
        ])
      ).status,
    ).toBe('released');
    expect(provider.sent.length).toBe(sent);
    await q(`UPDATE users SET phone=$2 WHERE id=$1`, [MGR_A1, STAFF_PHONE]); // back: consent valid again (same verified number)
    expect(
      await rpc('fn_wa__staff_consent_ok', [T_A, MGR_A1, '966557770001']),
    ).toBe(true);
    await assertWallet(T_A);
  });

  it("#T10 a former employee's number reused by a new employee: no inherited consent; removal kills the old one", async () => {
    const newbie = uid();
    await q(`UPDATE users SET is_active=false WHERE id=$1`, [MGR_A1]); // MGR leaves
    expect(
      await rpc('fn_wa__staff_consent_ok', [T_A, MGR_A1, '966557770001']),
    ).toBe(false);
    await q(
      `INSERT INTO users (id, tenant_id, branch_id, name, email, password_hash, role, is_active, phone)
       VALUES ($1,$2,$3,'new mgr',$4,'x','manager',true,$5)`,
      [newbie, T_A, A1, `${newbie}@t.invalid`, STAFF_PHONE],
    );
    expect(
      await rpc('fn_wa__staff_consent_ok', [T_A, newbie, '966557770001']),
    ).toBe(false);
    const r = await book();
    await fanoutCreated(r);
    const m = (await staffMsgs(r.id)).find(
      (x) => x.recipient_user_id === newbie,
    );
    expect(await worker.process(m.id)).toBe('blocked');
    expect(
      (await one(`SELECT block_reason FROM wa_messages WHERE id=$1`, [m.id]))
        .block_reason,
    ).toBe('staff_no_consent');
    expect(
      (await staffMsgs(r.id)).find((x) => x.recipient_user_id === MGR_A1),
    ).toBeUndefined();
    await q(`UPDATE users SET is_active=true WHERE id=$1`, [MGR_A1]);
    await q(`UPDATE users SET phone='0557770077' WHERE id=$1`, [newbie]);
  });

  it('#T12 STOP from a number that is both customer and employee: BOTH consents revoked, unsent messages voided', async () => {
    // CASH_A1 consents as staff on 0557770002 (also a customer consent on that number from #D17)
    expect(await confirmFor(CASH_A1)).toBe('granted');
    const r = await book();
    await fanoutCreated(r);
    const m = (await staffMsgs(r.id)).find(
      (x) => x.recipient_user_id === CASH_A1,
    );
    expect((await rpc('fn_wa_message_prepare', [m.id])).proceed).toBe(true);
    const acc = await one(
      `SELECT phone_number_id FROM wa_accounts WHERE tenant_id=$1`,
      [T_A],
    );
    expect(
      await rpc('fn_wa_webhook_ingest', [
        'fake',
        `in-${uid()}`,
        {
          type: 'inbound',
          phone_number_id: acc.phone_number_id,
          from: '966557770002',
          text: 'STOP',
        },
      ]),
    ).toBe('consent_revoked');
    expect(
      (
        await one(
          `SELECT status FROM wa_consents WHERE tenant_id=$1 AND phone_e164='966557770002'`,
          [T_A],
        )
      ).status,
    ).toBe('revoked');
    expect(
      await one(
        `SELECT status, revoke_source FROM wa_staff_consents WHERE tenant_id=$1 AND user_id=$2`,
        [T_A, CASH_A1],
      ),
    ).toEqual({
      status: 'revoked',
      revoke_source: 'stop_reply',
    });
    expect(
      await one(
        `SELECT delivery_status, block_reason FROM wa_messages WHERE id=$1`,
        [m.id],
      ),
    ).toEqual({
      delivery_status: 'blocked',
      block_reason: 'voided:staff_consent_revoked',
    });
    expect(
      (
        await one(`SELECT status FROM wa_reservations WHERE message_id=$1`, [
          m.id,
        ])
      ).status,
    ).toBe('released');
    await assertWallet(T_A);
  });

  it('#T7b the employee withdraws consent: their unsent messages stop immediately', async () => {
    const r = await book();
    await fanoutCreated(r);
    const m = (await staffMsgs(r.id)).find(
      (x) => x.recipient_user_id === MGR_A1,
    );
    expect((await rpc('fn_wa_message_prepare', [m.id])).proceed).toBe(true);
    expect(
      await err(`SELECT fn_wa_staff_consent_revoke($1,$2,$3,NULL)`, [
        T_A,
        MGR_A1,
        OWNER_A,
      ]),
    ).toMatch(/only the employee/);
    expect(
      await rpc('fn_wa_staff_consent_revoke', [T_A, MGR_A1, MGR_A1, null]),
    ).toBeGreaterThanOrEqual(1);
    expect(
      (await one(`SELECT block_reason FROM wa_messages WHERE id=$1`, [m.id]))
        .block_reason,
    ).toBe('voided:staff_consent_revoked');
    expect(await confirmFor(MGR_A1)).toBe('granted');
  });

  it('#T8 disabling staff WhatsApp with reserved staff messages: voided + released; customers unaffected', async () => {
    const r = await book();
    await fanoutCreated(r);
    const m = (await staffMsgs(r.id)).find(
      (x) => x.recipient_user_id === MGR_A1,
    );
    expect((await rpc('fn_wa_message_prepare', [m.id])).proceed).toBe(true);
    const cust = (await waFor(r.id)).find((x) => x.audience === 'customer');
    await one(
      `SELECT * FROM fn_wa_staff_settings_set($1,false,NULL,false,$2)`,
      [T_A, OWNER_A],
    );
    expect(
      (await one(`SELECT block_reason FROM wa_messages WHERE id=$1`, [m.id]))
        .block_reason,
    ).toBe('voided:staff_disabled');
    expect(
      (
        await one(`SELECT status FROM wa_reservations WHERE message_id=$1`, [
          m.id,
        ])
      ).status,
    ).toBe('released');
    expect(await worker.process(cust.id)).toBe('accepted');
    // in-app is independent of staff WhatsApp
    expect(
      (await dispatchesFor(r.id)).filter((d) => d.channel === 'in_app').length,
    ).toBeGreaterThan(0);
    await one(`SELECT * FROM fn_wa_staff_settings_set($1,true,NULL,false,$2)`, [
      T_A,
      OWNER_A,
    ]);
    await assertWallet(T_A);
  });

  it('#T13 #T14 staff monthly cap under concurrency: never exceeded; customer messages continue', async () => {
    const price = num(
      (
        await one(
          `SELECT sell_price_mr FROM fn_wa_rate_effective('test','SA','UTILITY')`,
        )
      ).sell_price_mr,
    );
    const used = num(
      (
        await one(
          `SELECT coalesce(sum(r.amount_mr),0) s FROM wa_reservations r JOIN wa_messages m ON m.id=r.message_id
            WHERE r.tenant_id=$1 AND m.audience='staff' AND r.status IN ('reserved','settled')`,
          [T_A],
        )
      ).s,
    );
    const cap = used + 3 * price;
    await one(`SELECT * FROM fn_wa_staff_settings_set($1,NULL,$2,false,$3)`, [
      T_A,
      cap,
      OWNER_A,
    ]);
    const ids: string[] = [];
    for (let i = 0; i < 8; i += 1)
      ids.push(
        (
          await rpc('fn_wa_message_create', [
            T_A,
            A1,
            'restaurant',
            'staff_new_booking',
            'reservation',
            uid(),
            `cap${i}`,
            null,
            '{}',
            'ar',
            'staff',
            MGR_A1,
            null,
            null,
          ])
        ).id,
      );
    const out = await Promise.all(
      ids.map((id) => rpc('fn_wa_message_prepare', [id])),
    );
    expect(out.filter((o) => o.proceed)).toHaveLength(3);
    const blocked = await q(
      `SELECT block_reason FROM wa_messages WHERE id = ANY($1) AND delivery_status='blocked'`,
      [ids],
    );
    expect(blocked.every((b) => b.block_reason === 'staff_monthly_cap')).toBe(
      true,
    );
    // customers: not limited by the staff cap
    const r = await book();
    const c = (await waFor(r.id)).find((x) => x.audience === 'customer');
    expect(await worker.process(c.id)).toBe('accepted');
    // cap removable
    await one(`SELECT * FROM fn_wa_staff_settings_set($1,NULL,NULL,true,$2)`, [
      T_A,
      OWNER_A,
    ]);
    expect(
      (
        await one(
          `SELECT monthly_cap_mr FROM wa_staff_settings WHERE tenant_id=$1`,
          [T_A],
        )
      ).monthly_cap_mr,
    ).toBeNull();
    await assertWallet(T_A);
  });

  it('#T15 #D22 one wallet; usage report splits customers and staff and adds up to the wallet', async () => {
    const rep = await q(
      `SELECT * FROM fn_wa_usage_report($1, now() - interval '1 day', now() + interval '1 day')`,
      [T_A],
    );
    const aud = new Set(rep.map((x) => x.audience));
    expect(aud).toEqual(new Set(['customer', 'staff']));
    const reservedSum = rep.reduce((s, x) => s + num(x.reserved_mr), 0);
    expect(reservedSum).toBe((await wallet(T_A)).r);
    expect(
      (await q(`SELECT 1 FROM wa_wallets WHERE tenant_id=$1`, [T_A])).length,
    ).toBe(1);
    await assertWallet(T_A);
  });
});

// ═══════════════════════════════════════════════════════════ 7. isolation, live
// ═════════════════════════════════════════════════════════ 8. closure corrections
describe('8. closure: durable recovery, effective permissions, atomic in-app, cap edge cases', () => {
  const backdate = async (entityId: string, hours: number) => {
    await q(`SET session_replication_role = replica`);
    try {
      await q(
        `UPDATE booking_events SET created_at = now() - make_interval(hours => $2) WHERE entity_id = $1`,
        [entityId, hours],
      );
    } finally {
      await q(`SET session_replication_role = origin`);
    }
  };
  const blockOutbox = () =>
    q(
      `ALTER TABLE domain_events_outbox ADD CONSTRAINT tmp_block_notify CHECK (event_type NOT LIKE 'notify.%') NOT VALID`,
    );
  const unblockOutbox = () =>
    q(
      `ALTER TABLE domain_events_outbox DROP CONSTRAINT IF EXISTS tmp_block_notify`,
    );
  const waitlistCall = async () => {
    const w = await one(
      `SELECT * FROM fn_booking_waitlist_add($1,$2,'restaurant','R wait',$3,2,NULL,NULL,NULL,NULL)`,
      [T_A, A1, PHONE],
    );
    await one(`SELECT * FROM fn_booking_waitlist_call($1,$2,NULL)`, [
      T_A,
      w.id,
    ]);
    return w;
  };
  const drain = async () => {
    for (let i = 0; i < 20; i += 1) {
      const r = await rpc('fn_notify_recover', []);
      if (!r.booking_scanned && !r.wash_emitted) break;
    }
  };

  for (const hours of [48, 72])
    it(`#R1 system down ${hours} h: every event is recovered from the checkpoint; stale ones are recorded EXPIRED, valid ones sent`, async () => {
      await platform(null, false); // orchestrator-only (the legacy direct path would mask the outage)
      await drain();
      // the platform was activated long before the outage
      await q(
        `UPDATE notification_recovery_state SET activated_at = now() - interval '100 hours'`,
      );
      await blockOutbox();
      let res: any;
      let w: any;
      try {
        res = await book(); // reservation in the future: still valid after the outage
        w = await waitlistCall(); // a "your turn" call: stale after the outage
      } finally {
        await unblockOutbox();
      }
      await backdate(res.id, hours);
      await backdate(w.id, hours);
      expect(await outboxFor(res.id)).toHaveLength(0);
      await drain();
      expect((await outboxFor(res.id)).length).toBe(2);
      expect((await outboxFor(w.id)).length).toBe(1);
      await orch.processTick();
      const dw = await dispatchesFor(w.id);
      expect(dw.length).toBeGreaterThan(0);
      expect(dw.every((d) => d.status === 'expired')).toBe(true); // recorded, not sent
      expect(await waFor(w.id)).toHaveLength(0);
      const inApp = (await dispatchesFor(res.id)).filter(
        (d) => d.channel === 'in_app',
      );
      expect(inApp.every((d) => d.status === 'expired')).toBe(true); // in-app validity 24 h from the EVENT time
      // the reservation confirmation (valid until its start) is delivered once
      expect(
        (await waFor(res.id)).filter((m) => m.audience === 'customer'),
      ).toHaveLength(1);
      // processed events are never re-sent
      const before = (
        await q(`SELECT count(*)::int c FROM notification_dispatches`)
      )[0].c;
      await drain();
      await orch.processTick();
      expect(
        (await q(`SELECT count(*)::int c FROM notification_dispatches`))[0].c,
      ).toBe(before);
      await platform(null, true);
    });

  it('#R2 no historical replay: events from before (re)activation are never emitted; batches bound the work', async () => {
    await platform(false, null);
    const old = await book(); // service OFF
    await platform(true, null); // activation = now
    await drain();
    expect(await outboxFor(old.id)).toHaveLength(0);
    // batches: 5 events with the outbox blocked, recovered 2 per call
    await blockOutbox();
    const ids: string[] = [];
    try {
      for (let i = 0; i < 5; i += 1) ids.push((await book()).id);
    } finally {
      await unblockOutbox();
    }
    const r1 = await rpc('fn_notify_recover', [2]);
    expect(r1.booking_scanned).toBeLessThanOrEqual(2);
    await drain();
    for (const id of ids) expect((await outboxFor(id)).length).toBe(2);
  });

  it('#R3 gaps: a late-committing transaction is picked up; a rolled-back id is closed as abandoned', async () => {
    await drain();
    const late = await pool.connect();
    const rolled = await pool.connect();
    let lateId: string;
    try {
      await late.query('BEGIN');
      await rolled.query('BEGIN');
      const rid = (
        await late.query(`SELECT id FROM booking_resources WHERE table_id=$1`, [
          tbl(7),
        ])
      ).rows[0].id;
      lateId = (
        await late.query(
          `SELECT * FROM fn_booking_reservation_create($1,$2,'restaurant',ARRAY[$3]::uuid[],'late',$4,2,
             date_trunc('hour', now()) + interval '20 days', NULL, NULL, NULL, NULL)`,
          [T_A, A2, rid, PHONE],
        )
      ).rows[0].id;
      // its notify write "failed" inside the same transaction (simulated without table locks)
      await late.query(
        `DELETE FROM domain_events_outbox WHERE event_type LIKE 'notify.%' AND payload->>'entity_id'=$1`,
        [lateId],
      );
      const rid2 = (
        await rolled.query(
          `SELECT id FROM booking_resources WHERE table_id=$1`,
          [tbl(4)],
        )
      ).rows[0].id;
      await rolled.query(
        `SELECT * FROM fn_booking_reservation_create($1,$2,'restaurant',ARRAY[$3]::uuid[],'rolled',$4,2,
           date_trunc('hour', now()) + interval '21 days', NULL, NULL, NULL, NULL)`,
        [T_A, A1, rid2, PHONE],
      );
      await rolled.query('ROLLBACK');
      const after = await book(); // a committed event with a higher id
      await drain();
      expect((await outboxFor(after.id)).length).toBe(2);
      const open = await q(
        `SELECT missing_id FROM notification_recovery_gaps WHERE status='open'`,
      );
      expect(open.length).toBeGreaterThanOrEqual(2);
      await late.query('COMMIT'); // committed AFTER the checkpoint moved past it, with no notify event
      expect(await outboxFor(lateId)).toHaveLength(0);
      await rpc('fn_notify_recover', [500, 0]); // grace 0: what is still missing now is abandoned
      expect((await outboxFor(lateId)).length).toBe(2);
      expect(
        (
          await q(
            `SELECT 1 FROM notification_recovery_gaps WHERE status='open'`,
          )
        ).length,
      ).toBe(0);
      expect(
        (
          await q(
            `SELECT 1 FROM notification_recovery_gaps WHERE status='abandoned'`,
          )
        ).length,
      ).toBeGreaterThanOrEqual(1);
      expect(
        (
          await q(
            `SELECT 1 FROM notification_recovery_gaps WHERE status='filled'`,
          )
        ).length,
      ).toBeGreaterThanOrEqual(1);
    } finally {
      await unblockOutbox();
      late.release();
      rolled.release();
    }
  });

  describe('#W wash "car ready" recovery: state-based, no time window', () => {
    const carOutbox = (jobId: string) =>
      q(
        `SELECT id FROM domain_events_outbox WHERE event_type='notify.wash.car_ready' AND payload->>'occurrence_key'=$1`,
        ['wash_job:' + jobId + ':ready'],
      );
    const readyAt = (id: string, minutes: number) =>
      q(
        `UPDATE wash_jobs SET ready_at = now() - make_interval(mins => $2) WHERE id=$1`,
        [id, minutes],
      );
    beforeAll(async () => {
      await platform(true, null);
      await q(
        `UPDATE notification_recovery_state SET activated_at = now() - interval '100 hours'`,
      );
      await drain();
    });

    it('a transaction committing 30 min late (ready_at far behind the checkpoint) is still recovered, once', async () => {
      const late = await pool.connect();
      try {
        await late.query('BEGIN');
        const tenantCustomer = await one(
          `SELECT id FROM customers WHERE tenant_id=$1 LIMIT 1`,
          [T_A],
        );
        hour += 1;
        const j = (
          await late.query(
            `INSERT INTO wash_jobs (tenant_id, branch_id, customer_id, plate, status, queue_number, ready_at)
             VALUES ($1,$2,$3,'LATE ' || $4::text,'ready',$4::int, now() - interval '30 minutes') RETURNING id`,
            [T_A, A1, tenantCustomer.id, hour],
          )
        ).rows[0];
        await drain(); // checkpoint moves on while the transaction is still open
        await drain();
        expect(await carOutbox(j.id)).toHaveLength(0);
        await late.query('COMMIT');
        await drain();
        expect(await carOutbox(j.id)).toHaveLength(1);
        await drain(); // re-run / restart: no duplicate
        await drain();
        expect(await carOutbox(j.id)).toHaveLength(1);
      } finally {
        late.release();
      }
    });

    it('a rolled-back transaction never produces an event', async () => {
      const c = await pool.connect();
      let id: string;
      try {
        await c.query('BEGIN');
        hour += 1;
        id = (
          await c.query(
            `INSERT INTO wash_jobs (tenant_id, branch_id, plate, status, queue_number, ready_at)
             VALUES ($1,$2,'RB','ready',$3::int, now()) RETURNING id`,
            [T_A, A1, hour],
          )
        ).rows[0].id;
        await c.query('ROLLBACK');
      } finally {
        c.release();
      }
      await drain();
      expect(await carOutbox(id)).toHaveLength(0);
    });

    it('a car already delivered before recovery runs is never notified (stale)', async () => {
      const j = await washJob();
      await q(`UPDATE wash_jobs SET status='delivered' WHERE id=$1`, [j.id]);
      await drain();
      expect(await carOutbox(j.id)).toHaveLength(0);
    });

    it('long outage (72 h): a car still waiting is recovered once; event time = ready_at; repeated passes add nothing', async () => {
      const j = await washJob();
      await readyAt(j.id, 72 * 60);
      await drain();
      const ev = await q(
        `SELECT payload->>'occurred_at' oa FROM domain_events_outbox WHERE event_type='notify.wash.car_ready' AND payload->>'occurrence_key'=$1`,
        ['wash_job:' + j.id + ':ready'],
      );
      expect(ev).toHaveLength(1);
      expect(new Date(ev[0].oa).getTime()).toBeLessThan(
        Date.now() - 71 * 3600e3,
      );
      await orch.processTick();
      const cnt = (
        await q(`SELECT count(*)::int c FROM notification_dispatches`)
      )[0].c;
      for (let i = 0; i < 3; i += 1) await drain();
      await orch.processTick();
      expect(
        (await q(`SELECT count(*)::int c FROM notification_dispatches`))[0].c,
      ).toBe(cnt);
    });

    it('cars ready before activation are not replayed; the scan uses the partial index', async () => {
      const j = await washJob();
      await readyAt(j.id, 200 * 60); // before activated_at (100 h)
      await drain();
      expect(await carOutbox(j.id)).toHaveLength(0);
      expect(
        (
          await one(
            `SELECT indexdef FROM pg_indexes WHERE indexname='idx_wash_jobs_notify_ready'`,
          )
        ).indexdef,
      ).toMatch(/status = 'ready'/);
    });
  });

  it('#P1 effective permissions: tenant role override and revocation AFTER the event, BEFORE the send', async () => {
    const mgrRole = (
      await one(
        `SELECT id FROM roles WHERE name='manager' AND tenant_id IS NULL`,
      )
    ).id;
    const r = await book();
    const ev = (await outboxFor(r.id)).find(
      (e) => e.event_type === 'notify.booking.reservation_created',
    );
    await db.fanout(ev.id); // dispatch rows exist (pending) for the manager
    const d = (await dispatchesFor(r.id)).find(
      (x) => x.channel === 'in_app' && x.recipient_key === `user:${MGR_A1}`,
    );
    expect(d.status).toBe('pending');
    // the tenant revokes booking.view from its managers (the real access-control write path also invalidates)
    await q(
      `INSERT INTO tenant_role_permissions (tenant_id, role_id, permission_key, is_granted) VALUES ($1,$2,'booking.view',false)
       ON CONFLICT (tenant_id, role_id, permission_key) DO UPDATE SET is_granted=false`,
      [T_A, mgrRole],
    );
    await perms.invalidateRole('manager', T_A);
    await orch.runDispatch(d.id);
    expect(
      await one(
        `SELECT status, last_error FROM notification_dispatches WHERE id=$1`,
        [d.id],
      ),
    ).toEqual({
      status: 'skipped',
      last_error: 'no_permission',
    });
    expect(
      (
        await q(`SELECT 1 FROM notifications WHERE data->>'dispatch_key'=$1`, [
          d.dispatch_key,
        ])
      ).length,
    ).toBe(0);
    // owner keeps everything (owner rule of the engine)
    const own = (await dispatchesFor(r.id)).find(
      (x) => x.channel === 'in_app' && x.recipient_key === `user:${OWNER_A}`,
    );
    await orch.runDispatch(own.id);
    expect(
      (
        await one(`SELECT status FROM notification_dispatches WHERE id=$1`, [
          own.id,
        ])
      ).status,
    ).toBe('sent');
    // grant back
    await q(
      `UPDATE tenant_role_permissions SET is_granted=true WHERE tenant_id=$1 AND role_id=$2 AND permission_key='booking.view'`,
      [T_A, mgrRole],
    );
    await perms.invalidateRole('manager', T_A);
  });

  it('#P2 custom role grant, user DENY override (hybrid on), deactivated member, branch move — all decided at send time', async () => {
    const custom = (
      await one(
        `INSERT INTO roles (tenant_id, name) VALUES ($1,'Host') RETURNING id`,
        [T_A],
      )
    ).id;
    const host = uid();
    await q(
      `INSERT INTO users (id, tenant_id, branch_id, name, email, password_hash, role, is_active) VALUES ($1,$2,$3,'host',$4,'x','worker',true)`,
      [host, T_A, A1, `${host}@t.invalid`],
    );
    await q(
      `INSERT INTO user_roles (user_id, role_id, is_primary) VALUES ($1,$2,false)`,
      [host, custom],
    );
    await q(
      `INSERT INTO tenant_role_permissions (tenant_id, role_id, permission_key, is_granted) VALUES ($1,$2,'booking.view',true)`,
      [T_A, custom],
    );
    process.env.ENFORCE_HYBRID_PERMISSIONS = 'true';
    try {
      const r = await book();
      const ev = (await outboxFor(r.id)).find(
        (e) => e.event_type === 'notify.booking.reservation_created',
      );
      await db.fanout(ev.id);
      const byUser = async (u: string) =>
        (await dispatchesFor(r.id)).find(
          (x) => x.channel === 'in_app' && x.recipient_key === `user:${u}`,
        );
      // custom role (via user_roles + tenant_role_permissions) => receives
      const dh = await byUser(host);
      expect(await orch.runDispatch(dh.id)).toBe('sent');
      // user-level DENY override => not received
      await q(
        `INSERT INTO user_permissions_override (user_id, permission_key, action) VALUES ($1,'booking.view','DENY')`,
        [CASH_A1],
      );
      await perms.invalidateUserPermissions(CASH_A1, T_A);
      const dc = await byUser(CASH_A1);
      expect(await orch.runDispatch(dc.id)).toBe('skipped');
      // deactivated after the event => not received
      await q(`UPDATE users SET is_active=false WHERE id=$1`, [MGR_A1]);
      const dm = await byUser(MGR_A1);
      expect(await orch.runDispatch(dm.id)).toBe('skipped');
      expect(
        (
          await one(
            `SELECT last_error FROM notification_dispatches WHERE id=$1`,
            [dm.id],
          )
        ).last_error,
      ).toBe('not_an_active_member');
    } finally {
      delete process.env.ENFORCE_HYBRID_PERMISSIONS;
      await q(`UPDATE users SET is_active=true WHERE id=$1`, [MGR_A1]);
      await q(
        `UPDATE user_permissions_override SET is_active=false WHERE user_id=$1`,
        [CASH_A1],
      );
      await perms.invalidateUserPermissions(CASH_A1, T_A);
    }
  });

  it('#I1 in-app idempotency is atomic: 10 concurrent workers + a crash after insert => exactly one row', async () => {
    const r = await book();
    const ev = (await outboxFor(r.id)).find(
      (e) => e.event_type === 'notify.booking.reservation_created',
    );
    await db.fanout(ev.id);
    const d = (await dispatchesFor(r.id)).find(
      (x) => x.channel === 'in_app' && x.recipient_key === `user:${OWNER_A}`,
    );
    // two adapters past the fast-path check at the same moment: the unique index decides
    const adapter = new InAppChannelAdapter(
      db,
      makeRegistry(),
      new PermissionEngineAuthorizer(perms),
    );
    const out = await Promise.all(
      Array.from({ length: 10 }, () => adapter.dispatch(d)),
    );
    expect(out.every((o) => o.status === 'sent')).toBe(true);
    expect(
      (
        await q(`SELECT 1 FROM notifications WHERE data->>'dispatch_key'=$1`, [
          d.dispatch_key,
        ])
      ).length,
    ).toBe(1);
    // the dispatch row itself was never finished (crash) -> the tick retries it -> still one row
    await rpc('fn_notify_tick', [new Date(Date.now() + 3600e3)]);
    await orch.runDispatch(d.id);
    expect(
      (
        await q(`SELECT 1 FROM notifications WHERE data->>'dispatch_key'=$1`, [
          d.dispatch_key,
        ])
      ).length,
    ).toBe(1);
    expect(
      await err(
        `INSERT INTO notifications (user_id, tenant_id, type, title, body, data) VALUES ($1,$2,'x','t','b',$3)`,
        [OWNER_A, T_A, { dispatch_key: d.dispatch_key }],
      ),
    ).toMatch(/uq_notifications_dispatch_key/);
  });

  describe('#F staff monthly cap: month policy (Asia/Riyadh calendar month of reserved_at) and edge cases', () => {
    let price = 0;
    const monthStart = async () =>
      (
        await one(
          `SELECT (date_trunc('month', now() AT TIME ZONE 'Asia/Riyadh') AT TIME ZONE 'Asia/Riyadh') m`,
        )
      ).m as Date;
    const staffMsg = async () =>
      (
        await rpc('fn_wa_message_create', [
          T_A,
          A1,
          'restaurant',
          'staff_new_booking',
          'reservation',
          uid(),
          `f${uid()}`,
          null,
          '{}',
          'ar',
          'staff',
          MGR_A1,
          null,
          null,
        ])
      ).id as string;
    const usedThisMonth = async () =>
      num(
        (
          await one(
            `SELECT coalesce(sum(r.amount_mr),0) s FROM wa_reservations r JOIN wa_messages m ON m.id=r.message_id
              WHERE r.tenant_id=$1 AND m.audience='staff' AND r.status IN ('reserved','settled')
                AND r.reserved_at >= (date_trunc('month', now() AT TIME ZONE 'Asia/Riyadh') AT TIME ZONE 'Asia/Riyadh')`,
            [T_A],
          )
        ).s,
      );
    const setCap = (cap: number | null, clear = false) =>
      one(`SELECT * FROM fn_wa_staff_settings_set($1,true,$2,$3,$4)`, [
        T_A,
        cap,
        clear,
        OWNER_A,
      ]);

    beforeAll(async () => {
      await one(
        `SELECT * FROM fn_wa_staff_settings_set($1,true,NULL,true,$2)`,
        [T_A, OWNER_A],
      );
      if (
        (
          await one(
            `SELECT status FROM wa_staff_consents WHERE tenant_id=$1 AND user_id=$2`,
            [T_A, MGR_A1],
          )
        ).status !== 'granted'
      ) {
        const c = await rpc('fn_wa_staff_consent_request', [
          T_A,
          MGR_A1,
          MGR_A1,
        ]);
        await rpc('fn_wa_staff_consent_confirm', [
          T_A,
          MGR_A1,
          MGR_A1,
          c.test_code,
        ]);
      }
      price = num(
        (
          await one(
            `SELECT sell_price_mr FROM fn_wa_rate_effective('test','SA','UTILITY')`,
          )
        ).sell_price_mr,
      );
    });

    it('month boundary: a reservation 1 s before the Riyadh month start does not count; 1 s after does', async () => {
      const ms = await monthStart();
      const a = await staffMsg();
      const b = await staffMsg();
      await setCap(null, true);
      expect((await rpc('fn_wa_message_prepare', [a])).proceed).toBe(true);
      expect((await rpc('fn_wa_message_prepare', [b])).proceed).toBe(true);
      await q(
        `UPDATE wa_reservations SET reserved_at = $2::timestamptz - interval '1 second' WHERE message_id=$1`,
        [a, ms],
      );
      await q(
        `UPDATE wa_reservations SET reserved_at = $2::timestamptz + interval '1 second' WHERE message_id=$1`,
        [b, ms],
      );
      // every other staff reservation of this month moves to the previous month too (clean slate)
      await q(
        `UPDATE wa_reservations r SET reserved_at = $1::timestamptz - interval '2 days' FROM wa_messages m
          WHERE m.id=r.message_id AND m.audience='staff' AND r.message_id <> $2 AND r.reserved_at >= $1::timestamptz`,
        [ms, b],
      );
      expect(await usedThisMonth()).toBe(price);
    });

    it('previous-month reservations (reserved, later released, or settled late) never count in the new month', async () => {
      const used0 = await usedThisMonth();
      await setCap(used0 + price); // exactly one more message this month
      const prev = await q(
        `SELECT r.message_id FROM wa_reservations r JOIN wa_messages m ON m.id=r.message_id
          WHERE m.audience='staff' AND r.status='reserved' AND r.reserved_at < (date_trunc('month', now() AT TIME ZONE 'Asia/Riyadh') AT TIME ZONE 'Asia/Riyadh') LIMIT 2`,
      );
      expect(prev.length).toBeGreaterThanOrEqual(2);
      // release one previous-month reservation after the new month started; settle another one late
      await rpc('fn_wa_release', [
        prev[0].message_id,
        'test_release_new_month',
      ]);
      await rpc('fn_wa_settle', [
        prev[1].message_id,
        'manual_ref',
        'TEST:late-settlement',
      ]);
      expect(await usedThisMonth()).toBe(used0);
      const m1 = await staffMsg();
      expect((await rpc('fn_wa_message_prepare', [m1])).proceed).toBe(true);
      const m2 = await staffMsg();
      expect((await rpc('fn_wa_message_prepare', [m2])).reason).toBe(
        'staff_monthly_cap',
      );
      await assertWallet(T_A);
    });

    it('lowering the cap below what is already reserved: existing reservations untouched, new ones blocked; clear + re-enable', async () => {
      const used = await usedThisMonth();
      const reservedBefore = (await wallet(T_A)).r;
      await setCap(Math.max(1, used - price));
      expect((await wallet(T_A)).r).toBe(reservedBefore);
      expect(
        (await rpc('fn_wa_message_prepare', [await staffMsg()])).reason,
      ).toBe('staff_monthly_cap');
      await setCap(null, true); // remove the cap
      expect(
        (await rpc('fn_wa_message_prepare', [await staffMsg()])).proceed,
      ).toBe(true);
      await setCap((await usedThisMonth()) + price); // re-enable
      expect(
        (await rpc('fn_wa_message_prepare', [await staffMsg()])).proceed,
      ).toBe(true);
      expect(
        (await rpc('fn_wa_message_prepare', [await staffMsg()])).reason,
      ).toBe('staff_monthly_cap');
      await assertWallet(T_A);
    });

    it('cap change racing reservations: serialised by one lock — the cap in force is never exceeded', async () => {
      const used = await usedThisMonth();
      await setCap(used + 10 * price);
      const ids: string[] = [];
      for (let i = 0; i < 8; i += 1) ids.push(await staffMsg());
      const newCap = used + 2 * price;
      const results = await Promise.all([
        ...ids.map((id) => rpc('fn_wa_message_prepare', [id])),
        setCap(newCap),
      ]);
      const after = await usedThisMonth();
      const proceeded = results
        .slice(0, 8)
        .filter((r: any) => r.proceed).length;
      // reservations made before the change may use the old cap; none made after may pass the new one
      expect(after).toBe(used + proceeded * price);
      expect(after).toBeLessThanOrEqual(used + 10 * price);
      expect(
        (await rpc('fn_wa_message_prepare', [await staffMsg()])).proceed,
      ).toBe(after + price <= newCap);
      await setCap(null, true);
      await assertWallet(T_A);
    });
  });

  it('#O1 the verification code is never returned for a non-test (live) account', async () => {
    await q(`UPDATE wa_accounts SET deleted_at=now() WHERE tenant_id=$1`, [
      T_A,
    ]);
    try {
      expect(
        await err(`SELECT fn_wa_staff_consent_request($1,$2,$2)`, [
          T_A,
          MGR_A1,
        ]),
      ).toMatch(/WA_NOT_AVAILABLE/);
    } finally {
      await q(`UPDATE wa_accounts SET deleted_at=NULL WHERE tenant_id=$1`, [
        T_A,
      ]);
    }
  });
});

describe('7. tenant / branch isolation; no real sending', () => {
  it('#T16 RLS: a tenant session sees only its own dispatches / staff consents; B settings independent', async () => {
    await connectWa(T_B, OWNER_B, '+966500000002');
    expect(await rpc('fn_wa__staff_enabled', [T_B])).toBe(false);
    await q(
      `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='nt_probe') THEN CREATE ROLE nt_probe; END IF; END $$`,
    );
    await q(
      `GRANT SELECT ON notification_dispatches, wa_staff_consents, wa_staff_settings TO nt_probe`,
    );
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      await c.query('SET LOCAL ROLE nt_probe');
      await c.query(`SELECT set_config('app.tenant_id',$1,true)`, [T_B]);
      for (const t of [
        'notification_dispatches',
        'wa_staff_consents',
        'wa_staff_settings',
      ])
        expect(
          (
            await c.query(
              `SELECT count(*)::int c FROM ${t} WHERE tenant_id=$1`,
              [T_A],
            )
          ).rows[0].c,
        ).toBe(0);
      await c.query(`SELECT set_config('app.tenant_id',$1,true)`, [T_A]);
      expect(
        (await c.query(`SELECT count(*)::int c FROM notification_dispatches`))
          .rows[0].c,
      ).toBeGreaterThan(0);
      await c.query('ROLLBACK');
    } finally {
      c.release();
    }
    expect(
      await err(
        `SELECT fn_wa_staff_target_set($1,'staff_new_booking',$2,'manager',NULL,true,$3)`,
        [T_B, A1, OWNER_B],
      ),
    ).toMatch(/branch/);
    expect(
      await err(
        `SELECT fn_wa_staff_target_set($1,'staff_new_booking',NULL,NULL,$2,true,$3)`,
        [T_B, MGR_A1, OWNER_B],
      ),
    ).toMatch(/user/);
  });

  it('#T20 no real send before Meta approval: platform not live, live staff verification refused, fake provider forbidden in production', async () => {
    expect(
      await one(
        `SELECT live_sending_enabled, meta_app_status FROM wa_platform`,
      ),
    ).toMatchObject({ live_sending_enabled: false });
    // only a TEST account can verify staff numbers (no live verification channel exists yet)
    await q(`UPDATE wa_accounts SET deleted_at=now() WHERE tenant_id=$1`, [
      T_B,
    ]);
    await q(`UPDATE users SET phone='0557770100' WHERE id=$1`, [OWNER_B]);
    expect(
      await err(`SELECT fn_wa_staff_consent_request($1,$2,$2)`, [T_B, OWNER_B]),
    ).toMatch(/WA_NOT_AVAILABLE/);
    await q(`UPDATE wa_accounts SET deleted_at=NULL WHERE tenant_id=$1`, [T_B]);
    // a fake (test-only) account can never be switched to live
    expect(
      await err(
        `UPDATE wa_accounts SET environment='live' WHERE tenant_id=$1`,
        [T_B],
      ),
    ).toMatch(/fake_only_test/);
    const prev = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    expect(() => new FakeWhatsAppProvider()).toThrow(/FORBIDDEN/);
    process.env.NODE_ENV = prev;
  });

  it('#T19 existing admin notifications are untouched (core channel CHECK / NotificationService not modified)', async () => {
    expect(
      (
        await one(
          `SELECT pg_get_constraintdef(oid) d FROM pg_constraint WHERE conname='notifications_channel_check'`,
        )
      ).d,
    ).toMatch(/in_app.*email/);
    expect(
      (
        await one(
          `SELECT count(*)::int c FROM notifications WHERE type NOT LIKE 'notify.%'`,
        )
      ).c,
    ).toBe(0);
  });
});

/**
 * 9. In-app candidate processing at scale — MEASUREMENT (not a pass/fail SLA). Real PermissionsService, real SQL.
 * Mixed roles (system manager/cashier + a tenant custom role), two branches, branch-less staff, concurrent events.
 * Results are printed as one JSON line per size (BENCH ...) and copied into NOTIFICATIONS_UNIFIED_CLOSURE.md.
 */
describe('9. in-app performance: 100 / 500 / 1000 staff', () => {
  let queries = 0;
  let realQuery: Pool['query'];
  beforeAll(async () => {
    realQuery = pool.query.bind(pool);
    (pool as any).query = (...a: unknown[]) => {
      queries += 1;
      return (realQuery as any)(...a);
    };
    await platform(true, null);
  });
  afterAll(() => {
    (pool as any).query = realQuery;
  });

  let made = 0;
  async function staff(total: number, custom: string) {
    const need = total - made;
    if (need <= 0) return;
    const rows: string[] = [];
    const args: unknown[] = [];
    for (let i = 0; i < need; i += 1) {
      const k = made + i;
      const id = uid();
      const role = k % 5 < 2 ? 'manager' : k % 5 < 4 ? 'cashier' : 'worker';
      const branch = k % 10 === 9 ? null : k % 2 ? A1 : A2; // 10 % branch-less (all branches)
      args.push(id, branch, role, `${id}@perf.invalid`);
      const b = args.length;
      rows.push(
        `($${b - 3},'${T_A}',$${b - 2},'perf',$${b},'x',$${b - 1},true)`,
      );
    }
    await q(
      `INSERT INTO users (id, tenant_id, branch_id, name, email, password_hash, role, is_active) VALUES ${rows.join(',')}`,
      args,
    );
    // the 'worker' fifth also holds the tenant custom role (granted booking.view)
    await q(
      `INSERT INTO user_roles (user_id, role_id, is_primary)
       SELECT id, $2, false FROM users WHERE tenant_id=$1 AND email LIKE '%@perf.invalid' AND role='worker'
       ON CONFLICT DO NOTHING`,
      [T_A, custom],
    );
    made = total;
  }

  for (const size of [100, 500, 1000])
    it(`staff = ${size}: fan-out + send of 3 concurrent booking events`, async () => {
      let custom = (
        await one(
          `SELECT id FROM roles WHERE tenant_id=$1 AND name='PerfHost'`,
          [T_A],
        )
      )?.id;
      if (!custom) {
        custom = (
          await one(
            `INSERT INTO roles (tenant_id, name) VALUES ($1,'PerfHost') RETURNING id`,
            [T_A],
          )
        ).id;
        await q(
          `INSERT INTO tenant_role_permissions (tenant_id, role_id, permission_key, is_granted) VALUES ($1,$2,'booking.view',true)`,
          [T_A, custom],
        );
      }
      await staff(size, custom);
      await orch.processTick(); // drain anything older
      memCache.clear(); // cold permission cache: worst case
      const evs: string[] = [];
      for (let i = 0; i < 3; i += 1) {
        const r = await book();
        const e = (await outboxFor(r.id)).find(
          (x) => x.event_type === 'notify.booking.reservation_created',
        );
        evs.push(e.id);
      }
      const mem0 = process.memoryUsage().heapUsed;
      const cpu0 = process.cpuUsage();
      queries = 0;
      let t = Date.now();
      // three events fanned out and processed CONCURRENTLY (as three relay deliveries would be)
      const ids = (await Promise.all(evs.map((id) => db.fanout(id)))).flatMap(
        (r: any) => r.dispatches ?? [],
      );
      const fanoutMs = Date.now() - t;
      const fanoutQ = queries;
      const backlogAfterFanout = (
        await one(
          `SELECT count(*)::int c FROM notification_dispatches WHERE status IN ('pending','retry') AND channel='in_app'`,
        )
      ).c;
      queries = 0;
      t = Date.now();
      const chunks = [0, 1, 2].map((w) => ids.filter((_, i) => i % 3 === w));
      await Promise.all(
        chunks.map(async (c) => {
          for (const id of c) await orch.runDispatch(id);
        }),
      );
      const sendMs = Date.now() - t;
      const sendQ = queries;
      const cpu = process.cpuUsage(cpu0);
      const st = await q(
        `SELECT status, last_error, count(*)::int c FROM notification_dispatches WHERE id = ANY($1) AND channel='in_app' GROUP BY 1,2 ORDER BY 1,2`,
        [ids],
      );
      const inApp = st.reduce((a, x) => a + x.c, 0);
      const r = {
        staff: size,
        events: 3,
        dispatch_rows_total: ids.length,
        in_app_rows: inApp,
        sent: st
          .filter((x) => x.status === 'sent')
          .reduce((a, x) => a + x.c, 0),
        excluded: st
          .filter((x) => x.status !== 'sent')
          .map((x) => `${x.status}:${x.last_error}=${x.c}`),
        fanout_ms: fanoutMs,
        fanout_queries: fanoutQ,
        send_ms: sendMs,
        send_queries: sendQ,
        queries_per_in_app_row: +(sendQ / Math.max(inApp, 1)).toFixed(2),
        ms_per_in_app_row: +(sendMs / Math.max(inApp, 1)).toFixed(2),
        backlog_after_fanout: backlogAfterFanout,
        backlog_after_send: (
          await one(
            `SELECT count(*)::int c FROM notification_dispatches WHERE status IN ('pending','retry','sending') AND channel='in_app' AND id = ANY($1)`,
            [ids],
          )
        ).c,
        node_cpu_ms: Math.round((cpu.user + cpu.system) / 1000),
        heap_delta_mb: +(
          (process.memoryUsage().heapUsed - mem0) /
          1048576
        ).toFixed(1),
        dispatch_table_mb: +(
          (
            await one(
              `SELECT pg_total_relation_size('notification_dispatches') s`,
            )
          ).s / 1048576
        ).toFixed(2),
      };
      console.log('BENCH ' + JSON.stringify(r));
      // correctness under load: one notification per sent dispatch, none for an excluded one
      expect(
        (
          await one(
            `SELECT count(*)::int c FROM notifications WHERE data->>'dispatch_key' IN
               (SELECT dispatch_key FROM notification_dispatches WHERE id = ANY($1) AND channel='in_app')`,
            [ids],
          )
        ).c,
      ).toBe(r.sent);
      expect(r.backlog_after_send).toBe(0);
    }, 600000);

  it('plans: candidate + due-dispatch lookups use indexes', async () => {
    await q(`ANALYZE users`);
    await q(`ANALYZE notification_dispatches`);
    const plan = async (sql: string, a: unknown[]) =>
      (await q(`EXPLAIN ${sql}`, a))
        .map((x: any) => x['QUERY PLAN'])
        .join('\n');
    const p1 = await plan(
      `SELECT u.id FROM users u WHERE u.tenant_id = $1 AND u.is_active AND u.deleted_at IS NULL`,
      [T_A],
    );
    const p2 = await plan(
      `SELECT id FROM notification_dispatches WHERE status IN ('pending','retry') AND next_attempt_at <= now() ORDER BY next_attempt_at LIMIT 500`,
      [],
    );
    console.log('PLAN candidates\n' + p1 + '\nPLAN due\n' + p2);
    expect(p2).not.toMatch(/Seq Scan on notification_dispatches/);
  });
});
