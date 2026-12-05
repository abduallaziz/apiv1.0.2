/**
 * WhatsApp phase C — messaging engine, real integration tests on an ISOLATED throw-away database.
 *
 * Upgrade path exactly like production: every migration, legacy data (booking legacy-seed), booking
 * migrations 340–346, then WhatsApp 347–352. Bookings / waitlist calls go through the REAL booking engine
 * SQL functions; messages are sent by the REAL SendWorkerService with the FakeWhatsAppProvider (no network).
 * After money-moving steps the wallet equation + ledger rebuild are asserted.
 * Loopback only (process.env.DATABASE_URL, if set, must be loopback too).
 *
 * Run: node test/local-db/run-integration.js src/modules/whatsapp/__tests__/wa-messaging-engine.integration.spec.ts
 */
import * as fs from 'fs';
import * as path from 'path';
import { Client, Pool } from 'pg';
import { SendWorkerService } from '../messaging/send-worker.service';
import { FakeWhatsAppProvider } from '../messaging/whatsapp-provider';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const bdb = require('../../../../test/local-db/booking/booking-db.js');

const ROOT = path.resolve(__dirname, '../../../..');
const DB = `wa_msg_it_${Date.now().toString(36)}`;
const SEED = fs.readFileSync(
  path.join(ROOT, 'test/local-db/booking/legacy-seed.sql'),
  'utf8',
);
const WA_RE = /^3(4[7-9]|5[0-9])_(whatsapp|notification)_/;

const T_A = 'a0000000-0000-4000-8000-000000000000'; // restaurant (legacy seed)
const T_B = 'b0000000-0000-4000-8000-000000000000'; // cafe (legacy seed)
const A1 = 'a0000000-0000-4000-8000-0000000000a1';
const A2 = 'a0000000-0000-4000-8000-0000000000a2';
const OWNER_A = 'a0000000-0000-4000-8000-000000007100';
const ADMIN = 'a0000000-0000-4000-8000-00000000ad00';
const tbl = (n: number) => `a0000000-0000-4000-8000-0000000000d${n}`;
const PHONE = '0551234567';
const E164 = '966551234567';

let pool: Pool;
let provider: FakeWhatsAppProvider;
let worker: SendWorkerService;
let n = 0;
const uid = () => {
  n += 1;
  return `c${n.toString(16).padStart(7, '0')}-0000-4000-8000-${Date.now().toString(16).slice(-12).padStart(12, '0')}`;
};
const phoneN = (i: number) => `05${(50000000 + i).toString()}`; // 0550000000 + i (Saudi mobile)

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

/** real SendWorkerService over a pg-backed repository (same SQL functions the API calls via PostgREST) */
function makeWorker() {
  const repo = {
    prepare: (id: string) =>
      one(`SELECT fn_wa_message_prepare($1) r`, [id]).then((x) => x.r),
    attemptStart: (id: string) =>
      one(`SELECT fn_wa_message_attempt_start($1) r`, [id]).then((x) => x.r),
    attemptResult: (a: string, o: string, p: string | null, e: string | null) =>
      one(`SELECT fn_wa_message_attempt_result($1,$2,$3,$4) r`, [
        a,
        o,
        p,
        e,
      ]).then((x) => x.r),
  };
  return new SendWorkerService(repo as never, provider);
}

async function assertWallet(tenant: string) {
  const w = await one('SELECT * FROM wa_wallets WHERE tenant_id=$1', [tenant]);
  if (!w || w.integrity_hold) return;
  const s = await one(
    `SELECT (SELECT coalesce(sum(credit_mr),0) FROM wa_purchases WHERE tenant_id=$1 AND status='paid') paid,
            (SELECT coalesce(sum(CASE kind WHEN 'admin_credit' THEN amount_mr WHEN 'admin_debit' THEN -amount_mr ELSE 0 END),0)
               FROM wa_wallet_ledger WHERE tenant_id=$1) adj,
            (SELECT coalesce(sum(amount_mr),0) FROM wa_refund_allocations WHERE tenant_id=$1 AND status='succeeded') refunded,
            (SELECT coalesce(sum(amount_mr),0) FROM wa_reservations WHERE tenant_id=$1 AND status='reserved') open_res,
            (SELECT coalesce(sum(amount_mr),0) FROM wa_reservations WHERE tenant_id=$1 AND status='settled' AND reconcile_credited_at IS NULL) consumed`,
    [tenant],
  );
  const lhs =
    num(w.available_mr) +
    num(w.reserved_mr) +
    num(w.refund_pending_mr) +
    num(w.consumed_mr) +
    num(s.refunded);
  expect({ tenant, lhs }).toEqual({ tenant, lhs: num(s.paid) + num(s.adj) });
  expect(num(w.reserved_mr)).toBe(num(s.open_res));
  expect(num(w.consumed_mr)).toBe(num(s.consumed));
  expect((await one('SELECT fn_wa_wallet_rebuild($1) r', [tenant])).r.ok).toBe(
    true,
  );
}
const assertWallets = async () => {
  await assertWallet(T_A);
  await assertWallet(T_B);
};
const wallet = (t: string) =>
  one(
    'SELECT available_mr a, reserved_mr r, consumed_mr c FROM wa_wallets WHERE tenant_id=$1',
    [t],
  ).then((w) => ({
    a: num(w.a),
    r: num(w.r),
    c: num(w.c),
  }));
const msg = (id: string) => one('SELECT * FROM wa_messages WHERE id=$1', [id]);
const res = (id: string) =>
  one('SELECT * FROM wa_reservations WHERE message_id=$1', [id]);

async function fund(tenant: string, code = 'starter') {
  const pk = (
    await one(
      `SELECT id FROM wa_packages WHERE code=$1 AND environment='test'`,
      [code],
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
const consent = (tenant: string, phone: string, granted = true) =>
  one(`SELECT fn_wa_consent_set($1,$2,$3,'booking_form',$4)`, [
    tenant,
    phone,
    granted,
    OWNER_A,
  ]);
const create = (o: {
  tenant?: string;
  branch?: string | null;
  activity?: string;
  event?: string;
  entity?: string;
  entityId?: string;
  ref: string;
  phone?: string | null;
}) =>
  one(
    `SELECT fn_wa_message_create($1,$2,$3,$4,$5,$6,$7,$8,'{"business":"A","number":1}') r`,
    [
      o.tenant ?? T_A,
      o.branch === undefined ? A1 : o.branch,
      o.activity ?? 'restaurant',
      o.event ?? 'waitlist_called',
      o.entity ?? 'waitlist',
      o.entityId ?? uid(),
      o.ref,
      o.phone === undefined ? PHONE : o.phone,
    ],
  ).then((x) => x.r);
const hook = (
  provider: string,
  key: string,
  payload: Record<string, unknown>,
) =>
  one(`SELECT fn_wa_webhook_ingest($1,$2,$3) r`, [provider, key, payload]).then(
    (x) => x.r,
  );
const status = (
  m: { provider_message_id: string },
  st: string,
  extra: Record<string, unknown> = {},
) =>
  hook('fake', `${m.provider_message_id}:${st}:${uid()}`, {
    type: 'status',
    provider_message_id: m.provider_message_id,
    status: st,
    ...extra,
  });

let hour = 0;
async function bookReservation(phone: string | null = PHONE) {
  hour += 3;
  const rid = (
    await one(
      `SELECT id FROM booking_resources WHERE table_id=$1 AND deleted_at IS NULL`,
      [tbl(5)],
    )
  ).id;
  return one(
    `SELECT * FROM fn_booking_reservation_create($1,$2,'restaurant',ARRAY[$3]::uuid[],'WA guest',$4,2,
       date_trunc('hour', now()) + make_interval(days => 2, hours => $5), NULL, NULL, $6, NULL)`,
    [T_A, A1, rid, phone, hour, OWNER_A],
  );
}
async function waitlistAddCall(phone = PHONE) {
  const w = await one(
    `SELECT * FROM fn_booking_waitlist_add($1,$2,'restaurant','WA wait',$3,2,NULL,NULL,NULL,NULL)`,
    [T_A, A1, phone],
  );
  await one(`SELECT * FROM fn_booking_waitlist_call($1,$2,NULL)`, [T_A, w.id]);
  return w;
}
const messagesFor = (entityId: string) =>
  q(`SELECT * FROM wa_messages WHERE entity_id=$1 ORDER BY created_at`, [
    entityId,
  ]);

beforeAll(async () => {
  bdb.assertLoopback(bdb.ADMIN_URL);
  if (process.env.DATABASE_URL) bdb.assertLoopback(process.env.DATABASE_URL);
  const c: Client = await bdb.createDb(DB);
  const all = bdb.allMigrations();
  await bdb.applyFiles(
    c,
    all.filter((m: any) => !bdb.BOOKING_RE.test(m.f) && !WA_RE.test(m.f)),
  );
  await c.query(SEED);
  await bdb.applyFiles(
    c,
    all.filter((m: any) => bdb.BOOKING_RE.test(m.f)),
  );
  await c.query(`SELECT fn_booking_engine_activate($1,$2)`, [T_A, OWNER_A]);
  await bdb.applyFiles(
    c,
    all.filter((m: any) => WA_RE.test(m.f)),
  );
  await c.end();
  pool = new Pool({ connectionString: bdb.dbUrl(DB), max: 40 });
  pool.on('error', () => undefined);
  provider = new FakeWhatsAppProvider();
  worker = makeWorker();
}, 300000);

afterAll(async () => {
  await pool?.end();
  await bdb.dropDb(DB);
}, 60000);

// ════════════════════════════════════════════════════════════ 0. optional service
describe('0. optional: a tenant without WhatsApp gets zero work', () => {
  it('booking works and creates NO message when the tenant has no account', async () => {
    const r = await bookReservation();
    expect(r.id).toBeTruthy();
    expect(await messagesFor(r.id)).toHaveLength(0);
  });

  it('migrations: tables SELECT-only for service_role, nothing for anon; internal fns not callable', async () => {
    const g =
      await one(`SELECT has_table_privilege('service_role','wa_messages','INSERT') i,
                                has_table_privilege('service_role','wa_messages','SELECT') s,
                                has_table_privilege('anon','wa_consents','SELECT') a,
                                has_function_privilege('service_role','fn_wa__inbox_process(bigint)','EXECUTE') h,
                                has_function_privilege('authenticated','fn_wa_message_create(uuid,uuid,text,text,text,uuid,text,text,jsonb,text,text,uuid,timestamptz,jsonb)','EXECUTE') au`);
    expect(g).toEqual({ i: false, s: true, a: false, h: false, au: false });
  });

  it('351 permission: consent capture for owner/manager/cashier/superadmin only', async () => {
    const r = await q(
      `SELECT role FROM role_permissions WHERE permission_key='whatsapp.consent.capture' AND is_granted ORDER BY role`,
    );
    expect(r.map((x) => x.role)).toEqual([
      'cashier',
      'manager',
      'owner',
      'superadmin',
    ]);
  });

  it('setup: fake connect + enable + fund + consent', async () => {
    await one(
      `SELECT fn_wa_account_connect_fake($1,'+966500000001','Legacy Restaurant A',$2)`,
      [T_A, OWNER_A],
    );
    expect((await one(`SELECT fn_wa_account_state($1) s`, [T_A])).s).toBe(
      'suspended',
    ); // not enabled yet
    await one(
      `SELECT fn_wa_account_update($1,'{"enabled":true}',$2,'enable')`,
      [T_A, OWNER_A],
    );
    expect((await one(`SELECT fn_wa_account_state($1) s`, [T_A])).s).toBe(
      'ready_for_subscription',
    );
    await fund(T_A, 'starter');
    expect((await one(`SELECT fn_wa_account_state($1) s`, [T_A])).s).toBe(
      'active',
    );
    await consent(T_A, PHONE);
    expect(
      (
        await one(
          `SELECT status FROM wa_consents WHERE tenant_id=$1 AND phone_e164=$2`,
          [T_A, E164],
        )
      ).status,
    ).toBe('granted');
  });
});

// ════════════════════════════════════════════════════════ 1. happy path end-to-end
describe('1. booking -> event -> gates -> reserve -> fake send -> delivered -> settle', () => {
  it('#1 a confirmed booking creates ONE queued notification after it commits', async () => {
    const r = await bookReservation();
    const ms = await messagesFor(r.id);
    expect(ms).toHaveLength(1);
    expect(ms[0]).toMatchObject({
      event_key: 'reservation_confirmed',
      delivery_status: 'queued',
      to_phone: E164,
      branch_id: A1,
    });
  });

  it('#16 accepted keeps money RESERVED; delivered settles exactly once (test-tagged evidence)', async () => {
    const r = await bookReservation();
    const [m0] = await messagesFor(r.id);
    const before = await wallet(T_A);
    expect(await worker.process(m0.id)).toBe('accepted');
    let m = await msg(m0.id);
    expect(m).toMatchObject({
      delivery_status: 'accepted',
      billing_status: 'pending',
    });
    expect((await wallet(T_A)).r - before.r).toBe(65);
    expect(await status(m, 'sent')).toBe('delivery_only');
    expect(await status(m, 'delivered')).toBe('settled');
    expect(await status(m, 'read')).toBe('already_settled');
    expect(
      await status(m, 'delivered', {
        pricing: { billable: true, category: 'UTILITY' },
      }),
    ).toBe('already_settled');
    m = await msg(m0.id);
    expect(m).toMatchObject({
      delivery_status: 'read',
      billing_status: 'billable',
      evidence_is_test: true,
    });
    expect((await res(m0.id)).evidence_reference).toMatch(
      /^TEST:fake-provider:/,
    );
    expect(
      (
        await one(
          `SELECT count(*)::int c FROM wa_wallet_ledger WHERE message_id=$1 AND kind='settle'`,
          [m0.id],
        )
      ).c,
    ).toBe(1);
    const after = await wallet(T_A);
    expect([
      after.a - before.a,
      after.c - before.c,
      after.r - before.r,
    ]).toEqual([-65, 65, 0]);
    await assertWallets();
  });
});

// ════════════════════════════════════════════════ 2. WhatsApp can never fail an operation
describe('2. a WhatsApp failure never fails the booking / waitlist', () => {
  it('#2 even if the messaging tables are broken, the booking commits (hook is exception-safe)', async () => {
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      await c.query('ALTER TABLE wa_messages RENAME TO wa_messages_broken');
      const rid = (
        await c.query(`SELECT id FROM booking_resources WHERE table_id=$1`, [
          tbl(4),
        ])
      ).rows[0].id;
      const r = await c.query(
        `SELECT * FROM fn_booking_reservation_create($1,$2,'restaurant',ARRAY[$3]::uuid[],'broken wa',$4,2,
           date_trunc('hour', now()) + interval '5 days', NULL, NULL, NULL, NULL)`,
        [T_A, A1, rid, PHONE],
      );
      expect(r.rows[0].status).toBe('confirmed');
    } finally {
      await c.query('ROLLBACK');
      c.release();
    }
  });

  it('#2c a failed hook is RECORDED (not lost), replayed by reconcile once, and the booking still commits', async () => {
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      await c.query('ALTER TABLE wa_messages RENAME TO wa_messages_broken');
      const rid = (
        await c.query(`SELECT id FROM booking_resources WHERE table_id=$1`, [
          tbl(4),
        ])
      ).rows[0].id;
      const r = await c.query(
        `SELECT * FROM fn_booking_reservation_create($1,$2,'restaurant',ARRAY[$3]::uuid[],'hook fail',$4,2,
           date_trunc('hour', now()) + interval '6 days', NULL, NULL, NULL, NULL)`,
        [T_A, A1, rid, PHONE],
      );
      expect(r.rows[0].status).toBe('confirmed');
      await c.query('ALTER TABLE wa_messages_broken RENAME TO wa_messages');
      const f = (
        await c.query(
          `SELECT f.booking_event_id, f.resolved_at FROM wa_hook_failures f
             JOIN booking_events e ON e.id = f.booking_event_id WHERE e.entity_id=$1`,
          [r.rows[0].id],
        )
      ).rows;
      expect(f).toHaveLength(1);
      expect(f[0].resolved_at).toBeNull();
      const count = async () =>
        (
          await c.query(
            `SELECT count(*)::int c FROM wa_messages WHERE entity_id=$1`,
            [r.rows[0].id],
          )
        ).rows[0].c;
      expect(await count()).toBe(0);
      const t1 = (await c.query(`SELECT fn_wa_reconcile_tick() r`)).rows[0].r;
      expect(t1.hook_replayed).toBeGreaterThanOrEqual(1);
      expect(await count()).toBe(1);
      // a second replay / re-run never duplicates (occurrence_key)
      await c.query(
        `UPDATE wa_hook_failures SET resolved_at=NULL WHERE booking_event_id=$1`,
        [f[0].booking_event_id],
      );
      await c.query(`SELECT fn_wa_reconcile_tick()`);
      expect(await count()).toBe(1);
    } finally {
      await c.query('ROLLBACK');
      c.release();
    }
  });

  it('#2b a provider failure leaves the waitlist call intact and releases the money', async () => {
    const w = await waitlistAddCall();
    const [m0] = await messagesFor(w.id);
    provider.scriptFor(E164, 'permanent');
    const before = await wallet(T_A);
    expect(await worker.process(m0.id)).toBe('failed');
    expect(
      (await one(`SELECT status FROM waitlist_entries WHERE id=$1`, [w.id]))
        .status,
    ).toBe('called');
    expect(await wallet(T_A)).toEqual(before);
    expect((await msg(m0.id)).billing_status).toBe('not_billable');
    await assertWallets();
  });
});

// ════════════════════════════════════════════════════════════════ 3. gates
describe('3. gates: balance, consent, account, template, activity, country, live', () => {
  it('#4 no consent -> blocked, nothing reserved', async () => {
    const m = await create({ ref: 'no-consent', phone: '0559999999' });
    expect(await worker.process(m.id)).toBe('blocked');
    expect((await msg(m.id)).block_reason).toBe('no_consent');
    expect(
      await one(
        `SELECT count(*)::int c FROM wa_reservations WHERE message_id=$1`,
        [m.id],
      ),
    ).toEqual({ c: 0 });
  });

  it('#5 consent withdrawn (API) and STOP / «إيقاف» (inbound) -> blocked', async () => {
    const p1 = '0551110001';
    const p2 = '0551110002';
    await consent(T_A, p1);
    await consent(T_A, p2);
    await consent(T_A, p1, false);
    const m1 = await create({ ref: 'revoked-api', phone: p1 });
    expect(await worker.process(m1.id)).toBe('blocked');
    expect((await msg(m1.id)).block_reason).toBe('no_consent');
    const pn = (
      await one(`SELECT phone_number_id FROM wa_accounts WHERE tenant_id=$1`, [
        T_A,
      ])
    ).phone_number_id;
    expect(
      await hook('fake', `in:${uid()}`, {
        type: 'inbound',
        phone_number_id: pn,
        from: '966551110002',
        text: ' إيقاف ',
      }),
    ).toBe('consent_revoked');
    const m2 = await create({ ref: 'revoked-stop', phone: p2 });
    expect(await worker.process(m2.id)).toBe('blocked');
    expect(
      (
        await one(
          `SELECT revoke_source FROM wa_consents WHERE tenant_id=$1 AND phone_e164='966551110002'`,
          [T_A],
        )
      ).revoke_source,
    ).toBe('customer_reply');
    // consent is per tenant: B's consent registry is untouched
    expect(
      await one(`SELECT count(*)::int c FROM wa_consents WHERE tenant_id=$1`, [
        T_B,
      ]),
    ).toEqual({ c: 0 });
  });

  it('#21 suspended account / flagged number -> blocked', async () => {
    await one(
      `SELECT fn_wa_account_update($1,'{"admin_suspended":true}',$2,'it')`,
      [T_A, ADMIN],
    );
    const m1 = await create({ ref: 'suspended' });
    expect(await worker.process(m1.id)).toBe('blocked');
    expect((await msg(m1.id)).block_reason).toBe('suspended');
    await one(
      `SELECT fn_wa_account_update($1,'{"admin_suspended":false,"phone_status":"FLAGGED"}',$2,'it')`,
      [T_A, ADMIN],
    );
    const m2 = await create({ ref: 'flagged' });
    expect(await worker.process(m2.id)).toBe('blocked');
    expect((await msg(m2.id)).block_reason).toBe('phone_not_ready');
    await one(
      `SELECT fn_wa_account_update($1,'{"phone_status":"CONNECTED"}',$2,'it')`,
      [T_A, ADMIN],
    );
  });

  it('#23 template not approved -> blocked', async () => {
    await one(
      `SELECT fn_wa_template_set_status($1,'sefay_waitlist_called','ar','REJECTED')`,
      [T_A],
    );
    const m = await create({ ref: 'tpl' });
    expect(await worker.process(m.id)).toBe('blocked');
    expect((await msg(m.id)).block_reason).toBe('template_not_approved');
    await one(
      `SELECT fn_wa_template_set_status($1,'sefay_waitlist_called','ar','APPROVED')`,
      [T_A],
    );
  });

  it('#24 an event outside the tenant activity can be neither enabled nor sent', async () => {
    expect(
      await err(`SELECT fn_wa_tenant_event_set($1,'car_ready',true,$2)`, [
        T_A,
        OWNER_A,
      ]),
    ).toMatch(/WA_EVENT_NOT_FOR_ACTIVITY/);
    const m = await create({
      ref: 'wrong-activity',
      activity: 'car_wash',
      event: 'car_ready',
      entity: 'wash_job',
    });
    expect(await worker.process(m.id)).toBe('blocked');
    expect((await msg(m.id)).block_reason).toBe('event_not_allowed');
    // a disabled event of its own activity is blocked too
    await one(
      `SELECT fn_wa_tenant_event_set($1,'reservation_reminder',false,$2)`,
      [T_A, OWNER_A],
    );
    const m2 = await create({
      ref: 'disabled-ev',
      event: 'reservation_reminder',
      entity: 'reservation',
    });
    expect(await worker.process(m2.id)).toBe('blocked');
    expect((await msg(m2.id)).block_reason).toBe('event_disabled');
    await one(
      `SELECT fn_wa_tenant_event_set($1,'reservation_reminder',true,$2)`,
      [T_A, OWNER_A],
    );
  });

  it('#24b events with no operational source: hidden, cannot be enabled, never create a message', async () => {
    const off = await q(
      `SELECT event_key FROM wa_event_catalog WHERE NOT has_source AND NOT default_enabled ORDER BY 1`,
    );
    expect(off.map((r: any) => r.event_key)).toEqual([
      'job_done',
      'order_ready',
      'vehicle_ready',
      'wash_done',
    ]);
    expect(
      await err(`SELECT fn_wa_tenant_event_set($1,'order_ready',true,$2)`, [
        T_A,
        OWNER_A,
      ]),
    ).toMatch(/WA_EVENT_NO_SOURCE/);
    const r = await create({
      ref: 'no-src',
      event: 'order_ready',
      entity: 'order',
    });
    expect(r).toEqual({ created: false, skipped: 'no_source' });
    expect(
      await one(
        `SELECT count(*)::int c FROM wa_messages WHERE event_key='order_ready'`,
      ),
    ).toEqual({ c: 0 });
  });

  it('#4b no consent: the worker never calls the provider and the wallet is unchanged', async () => {
    const before = await wallet(T_A);
    const sentBefore = provider.sent.length;
    const m = await create({ ref: 'no-consent-2', phone: '0559999998' });
    expect(await worker.process(m.id)).toBe('blocked');
    expect((await msg(m.id)).block_reason).toBe('no_consent');
    expect(provider.sent.length).toBe(sentBefore);
    expect(await wallet(T_A)).toEqual(before);
    // re-processing (restart) still sends nothing
    await worker.process(m.id);
    expect(provider.sent.length).toBe(sentBefore);
    await assertWallets();
  });

  it('non-Saudi recipients and marketing are never sent', async () => {
    const m = await create({ ref: 'foreign', phone: '+447700900123' });
    expect(await worker.process(m.id)).toBe('blocked');
    expect((await msg(m.id)).block_reason).toBe('country_not_allowed');
    expect(
      await err(`INSERT INTO wa_event_catalog (event_key, activity_codes, template_key, meta_category, body_ar, body_en)
                       VALUES ('promo', ARRAY['restaurant'], 'promo', 'MARKETING', 'x', 'x')`),
    ).toMatch(/check/i);
  });

  it('#29 no real (live) sending before Meta approval: live message blocked platform_not_live', async () => {
    // a live Meta account can only exist at DB level here (no Meta in phase C); the gate must still hold
    await pool.query(
      `INSERT INTO wa_accounts (tenant_id, provider, environment, link_status, enabled, phone_status, name_status, phone_number_id)
                      VALUES ($1,'meta','live','connected',true,'CONNECTED','APPROVED','live-pn-b')`,
      [T_B],
    );
    await pool.query(
      `INSERT INTO wa_wallets (tenant_id, environment) VALUES ($1,'live') ON CONFLICT DO NOTHING`,
      [T_B],
    );
    await one(`SELECT fn_wa_consent_set($1,$2,true,'pos',NULL)`, [T_B, PHONE]);
    const m = await create({
      tenant: T_B,
      branch: null,
      activity: 'cafe',
      ref: 'live-1',
    });
    expect((await msg(m.id)).environment).toBe('live');
    expect(await worker.process(m.id)).toBe('blocked');
    expect((await msg(m.id)).block_reason).toBe('platform_not_live');
    // and the fake provider can never act on a live message (webhook rejected)
    await pool.query(
      `UPDATE wa_messages SET provider_message_id='live-x' WHERE id=$1`,
      [m.id],
    );
    expect(
      await hook('fake', `live:${uid()}`, {
        type: 'status',
        provider_message_id: 'nope',
        message_ref: m.id,
        status: 'delivered',
      }),
    ).toBe('unmatched');
  });

  it('#3 / #22 balance runs out: later messages blocked insufficient_balance, never debt', async () => {
    const w = await wallet(T_A);
    await one(
      `SELECT fn_wa_admin_adjust($1,'debit',$2,'it: leave 2 messages','IT',$3,$4)`,
      [T_A, w.a - 130, ADMIN, uid()],
    );
    const ids = [];
    for (let i = 0; i < 4; i++)
      ids.push((await create({ ref: `drain-${i}` })).id);
    // separate events per entity (cooldown is per entity+recipient)
    const out = [];
    for (const id of ids) out.push(await worker.process(id));
    expect(out).toEqual(['accepted', 'accepted', 'blocked', 'blocked']);
    expect((await msg(ids[3])).block_reason).toBe('insufficient_balance');
    expect((await wallet(T_A)).a).toBe(0);
    await assertWallets();
    await fund(T_A, 'business'); // refill for the rest of the suite
  });
});

// ═══════════════════════════════════════════════ 4. occurrences, duplicates, cooldown
describe('4. occurrence_key: duplicates, intended re-calls, double taps', () => {
  it('#6 the same occurrence (retry, concurrency x20) yields ONE message', async () => {
    const entity = uid();
    const rs = await Promise.all(
      Array.from({ length: 20 }, () =>
        create({ ref: 'event:same', entityId: entity }),
      ),
    );
    expect(rs.filter((r) => r.created)).toHaveLength(1);
    expect(rs.filter((r) => r.duplicate)).toHaveLength(19);
    expect(await messagesFor(entity)).toHaveLength(1);
  });

  it('#7 an intended new call (new booking event) > 5 s later is a new message', async () => {
    const w = await waitlistAddCall();
    const first = await messagesFor(w.id);
    expect(first).toHaveLength(1);
    await pool.query(
      `UPDATE wa_messages SET created_at = now() - interval '6 seconds' WHERE id=$1`,
      [first[0].id],
    );
    await one(`SELECT * FROM fn_booking_waitlist_call($1,$2,NULL)`, [
      T_A,
      w.id,
    ]);
    const two = await messagesFor(w.id);
    expect(two).toHaveLength(2);
    expect(two[1].delivery_status).toBe('queued');
    expect(two[0].occurrence_key).not.toBe(two[1].occurrence_key);
  });

  it('#8 double tap within 5 s: second occurrence recorded as blocked cooldown; the call itself succeeds', async () => {
    const w = await waitlistAddCall();
    const again = await one(
      `SELECT * FROM fn_booking_waitlist_call($1,$2,NULL)`,
      [T_A, w.id],
    );
    expect(again.status).toBe('called');
    const ms = await messagesFor(w.id);
    expect(ms.map((m) => [m.delivery_status, m.block_reason])).toEqual([
      ['queued', null],
      ['blocked', 'cooldown'],
    ]);
  });

  it('re-saving a reservation without a time change sends nothing new; a new time does', async () => {
    const r = await bookReservation();
    await one(
      `SELECT * FROM fn_booking_reservation_edit($1,$2,$3,NULL,'WA guest',$4,3,NULL,NULL,'note',NULL)`,
      [T_A, r.id, r.version, PHONE],
    );
    expect(await messagesFor(r.id)).toHaveLength(1);
    await pool.query(
      `UPDATE wa_messages SET created_at = now() - interval '6 seconds' WHERE entity_id=$1`,
      [r.id],
    );
    const cur = await one(`SELECT * FROM table_reservations WHERE id=$1`, [
      r.id,
    ]);
    await one(
      `SELECT * FROM fn_booking_reservation_edit($1,$2,$3,NULL,'WA guest',$4,3,$5::timestamptz + interval '1 hour',NULL,'moved',NULL)`,
      [T_A, r.id, cur.version, PHONE, cur.start_at],
    );
    expect(await messagesFor(r.id)).toHaveLength(2);
  });
});

// ═══════════════════════════════════════════ 5. crash, restart, connection drop
describe('5. worker crash / restart / connection drop — no duplicate sends', () => {
  it('#9 crash after the reservation (before sending): reconcile re-dispatches, sent exactly once', async () => {
    const m = await create({ ref: 'crash-1' });
    expect(
      (await one(`SELECT fn_wa_message_prepare($1) r`, [m.id])).r.proceed,
    ).toBe(true); // ...worker dies here
    const t = (await one(`SELECT fn_wa_reconcile_tick() r`)).r;
    expect(t.dispatch).toContain(m.id);
    const sentBefore = provider.sent.length;
    expect(await makeWorker().process(m.id)).toBe('accepted'); // "restarted" worker
    expect(await makeWorker().process(m.id)).toBe('skipped');
    expect(provider.sent.length - sentBefore).toBe(1);
    expect(
      (
        await one(
          `SELECT count(*)::int c FROM wa_wallet_ledger WHERE message_id=$1 AND kind='reserve'`,
          [m.id],
        )
      ).c,
    ).toBe(1);
  });

  it('#9b crash DURING send (attempt open): becomes unknown, NEVER resent', async () => {
    const m = await create({ ref: 'crash-2' });
    await one(`SELECT fn_wa_message_prepare($1)`, [m.id]);
    await one(`SELECT fn_wa_message_attempt_start($1)`, [m.id]); // ...worker dies mid-HTTP
    expect(await makeWorker().process(m.id)).toBe('skipped'); // busy message is not re-sent
    const t = (
      await one(`SELECT fn_wa_reconcile_tick(now() + interval '10 minutes') r`)
    ).r;
    expect(t.lost).toBeGreaterThanOrEqual(1);
    expect(t.dispatch).not.toContain(m.id);
    expect((await msg(m.id)).delivery_status).toBe('unknown');
    expect((await res(m.id)).status).toBe('reserved');
  });

  it('#13 connection drops after Meta accepted: ambiguous -> unknown, money reserved, no resend', async () => {
    const p = '0551110013';
    await consent(T_A, p);
    const m = await create({ ref: 'drop', phone: p });
    provider.scriptFor('966551110013', 'throw');
    expect(await worker.process(m.id)).toBe('unknown');
    expect(
      (await one(`SELECT fn_wa_reconcile_tick() r`)).r.dispatch,
    ).not.toContain(m.id);
    expect(await worker.process(m.id)).toBe('skipped');
    expect((await res(m.id)).status).toBe('reserved');
  });

  it('#14 / #12 unknown resolved by a LATE webhook (matched by our message ref)', async () => {
    const m = (
      await q(`SELECT * FROM wa_messages WHERE occurrence_key LIKE '%:drop' `)
    )[0];
    expect(
      await hook('fake', `late:${uid()}`, {
        type: 'status',
        provider_message_id: 'fake.lost',
        message_ref: m.id,
        status: 'delivered',
      }),
    ).toBe('settled');
    expect(await msg(m.id)).toMatchObject({
      delivery_status: 'delivered',
      billing_status: 'billable',
    });
    await assertWallets();
  });

  it('#26 restart: re-running the worker over every message sends nothing new', async () => {
    const all = await q(`SELECT id FROM wa_messages WHERE tenant_id=$1`, [T_A]);
    const sentBefore = provider.sent.length;
    const w2 = makeWorker();
    const queued = (
      await q(
        `SELECT id FROM wa_messages WHERE tenant_id=$1 AND delivery_status='queued'`,
        [T_A],
      )
    ).length;
    for (const m of all) await w2.process(m.id);
    expect(provider.sent.length - sentBefore).toBeLessThanOrEqual(queued); // only never-sent queued ones
    const again = provider.sent.length;
    for (const m of all) await w2.process(m.id);
    expect(provider.sent.length).toBe(again);
    await assertWallets();
  });
});

// ═════════════════════════════════════════════════════════════════ 6. webhooks
describe('6. webhooks: duplicate, out of order, late, failure, 72 h review', () => {
  async function sentMessage(ref: string) {
    const m = await create({ ref });
    expect(await worker.process(m.id)).toBe('accepted');
    return msg(m.id);
  }

  it('#10 duplicate webhook (same event key) is processed once', async () => {
    const m = await sentMessage('dup-hook');
    const key = `${m.provider_message_id}:delivered`;
    const p = {
      type: 'status',
      provider_message_id: m.provider_message_id,
      status: 'delivered',
    };
    expect(await hook('fake', key, p)).toBe('settled');
    expect(await hook('fake', key, p)).toBe('duplicate');
    expect(
      (
        await one(
          `SELECT count(*)::int c FROM wa_webhook_inbox WHERE event_key=$1`,
          [key],
        )
      ).c,
    ).toBe(1);
  });

  it('#11 out of order: read before delivered settles once and never moves backwards', async () => {
    const m = await sentMessage('ooo');
    expect(await status(m, 'read')).toBe('settled');
    expect(await status(m, 'sent')).toBe('delivery_only'); // no billing meaning, no regression
    expect(await status(m, 'delivered')).toBe('already_settled');
    expect((await msg(m.id)).delivery_status).toBe('read');
    expect(
      (
        await one(
          `SELECT count(*)::int c FROM wa_wallet_ledger WHERE message_id=$1 AND kind='settle'`,
          [m.id],
        )
      ).c,
    ).toBe(1);
  });

  it('webhook arriving BEFORE the send result is kept and applied by the reconcile job', async () => {
    const m = await create({ ref: 'early' });
    await one(`SELECT fn_wa_message_prepare($1)`, [m.id]);
    const at = (await one(`SELECT fn_wa_message_attempt_start($1) r`, [m.id]))
      .r;
    expect(
      await hook('fake', `early:${uid()}`, {
        type: 'status',
        provider_message_id: 'fake.early',
        status: 'delivered',
      }),
    ).toBe('unmatched');
    await one(
      `SELECT fn_wa_message_attempt_result($1,'accepted','fake.early',NULL)`,
      [at],
    );
    expect(
      (await one(`SELECT fn_wa_reconcile_tick() r`)).r.inbox_processed,
    ).toBeGreaterThanOrEqual(1);
    expect(await msg(m.id)).toMatchObject({
      delivery_status: 'delivered',
      billing_status: 'billable',
    });
  });

  it('#17 confirmed failure, not billed -> released; billable failure -> settled', async () => {
    const m1 = await sentMessage('fail-nb');
    const before = await wallet(T_A);
    expect(
      await status(m1, 'failed', {
        pricing: { billable: false, category: 'UTILITY' },
      }),
    ).toBe('released');
    expect((await wallet(T_A)).a - before.a).toBe(65);
    const m2 = await sentMessage('fail-b');
    expect(
      await status(m2, 'failed', {
        pricing: { billable: true, category: 'UTILITY' },
      }),
    ).toBe('settled');
    await assertWallets();
  });

  it('#15 after 72 h without evidence: under review, NO debit and NO release; late delivery then settles', async () => {
    const m = await sentMessage('review-72');
    const before = await wallet(T_A);
    const t = (
      await one(`SELECT fn_wa_reconcile_tick(now() + interval '73 hours') r`)
    ).r;
    expect(t.under_review).toBeGreaterThanOrEqual(1);
    expect(await msg(m.id)).toMatchObject({
      delivery_status: 'unknown_delivery',
      billing_status: 'under_review',
    });
    expect(await wallet(T_A)).toEqual(before);
    expect(
      (
        await one(
          `SELECT count(*)::int c FROM wa_reconciliation_items WHERE ref_id=$1 AND status='open'`,
          [m.id],
        )
      ).c,
    ).toBe(1);
    expect(await status(m, 'delivered')).toBe('settled');
    expect(
      (
        await one(
          `SELECT status FROM wa_reconciliation_items WHERE ref_id=$1`,
          [m.id],
        )
      ).status,
    ).toBe('resolved');
    await assertWallets();
  });

  it('failed AFTER settlement opens a review (customer credit is a reviewed reconcile, never silent)', async () => {
    const m = await sentMessage('fail-after');
    await status(m, 'delivered');
    expect(await status(m, 'failed')).toBe('review_failed_after_settlement');
  });

  it('Meta pricing in a non-UTILITY category: review + template paused, no extra charge', async () => {
    const m = await sentMessage('cat');
    expect(
      await status(m, 'sent', {
        pricing: { billable: true, category: 'MARKETING' },
      }),
    ).toBe('category_review');
    expect((await res(m.id)).status).toBe('reserved');
    expect(
      (
        await one(
          `SELECT status FROM wa_templates WHERE tenant_id=$1 AND template_key='sefay_waitlist_called' AND language='ar'`,
          [T_A],
        )
      ).status,
    ).toBe('PAUSED');
    await one(
      `SELECT fn_wa_template_set_status($1,'sefay_waitlist_called','ar','APPROVED')`,
      [T_A],
    );
  });
});

// ══════════════════════════════════════════════════════ 7. tariff, branches, isolation
describe('7. tariff change, multi-branch concurrency, tenant isolation', () => {
  it('#18 tariff change during sending: the reserved price is charged', async () => {
    const m = await create({ ref: 'tariff' });
    expect(await worker.process(m.id)).toBe('accepted');
    await one(
      `SELECT fn_wa_rate_create('SA','UTILITY',0.040125,'SAR',1,90,'test',now()+interval '1 second',$1,'it')`,
      [ADMIN],
    );
    await new Promise((r) => setTimeout(r, 1200));
    const before = await wallet(T_A);
    await status(await msg(m.id), 'delivered');
    expect((await wallet(T_A)).c - before.c).toBe(65);
    const m2 = await create({ ref: 'tariff-2' });
    expect(await worker.process(m2.id)).toBe('accepted');
    expect(num((await res(m2.id)).amount_mr)).toBe(90);
    await one(
      `SELECT fn_wa_rate_create('SA','UTILITY',0.040125,'SAR',1,65,'test',now()+interval '1 second',$1,'it restore')`,
      [ADMIN],
    );
    await new Promise((r) => setTimeout(r, 1200));
  });

  it('#19 concurrent sends from two branches share one wallet correctly', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 20; i++) {
      const ph = phoneN(1000 + i);
      await consent(T_A, ph);
      ids.push(
        (await create({ ref: `br-${i}`, branch: i % 2 ? A2 : A1, phone: ph }))
          .id,
      );
    }
    const before = await wallet(T_A);
    const out = await Promise.all(ids.map((id) => makeWorker().process(id)));
    expect(out.filter((o) => o === 'accepted')).toHaveLength(20);
    expect((await wallet(T_A)).r - before.r).toBe(20 * 65);
    const by = await q(
      `SELECT branch_id, count(*)::int c FROM wa_messages WHERE id = ANY($1) GROUP BY branch_id ORDER BY 1`,
      [ids],
    );
    expect(by.map((b) => b.c)).toEqual([10, 10]);
    await assertWallets();
  });

  it('#20 RLS: a tenant session sees only its own messages, consents and inbox-linked rows', async () => {
    await one(`SELECT fn_wa_consent_set($1,'0557770000',true,'pos',NULL)`, [
      T_B,
    ]);
    const c = await pool.connect();
    try {
      await c.query(
        `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='wa_rls_probe2') THEN CREATE ROLE wa_rls_probe2 NOLOGIN; END IF; END $$`,
      );
      await c.query(
        `GRANT SELECT ON wa_messages, wa_consents, wa_message_attempts, wa_accounts TO wa_rls_probe2`,
      );
      await c.query('BEGIN');
      await c.query('SET LOCAL ROLE wa_rls_probe2');
      await c.query(`SELECT set_config('app.tenant_id',$1,true)`, [T_B]);
      for (const t of ['wa_messages', 'wa_consents', 'wa_accounts']) {
        const r = await c.query(`SELECT DISTINCT tenant_id FROM ${t}`);
        expect(r.rows.map((x) => x.tenant_id)).toEqual([T_B]);
      }
      await c.query('ROLLBACK');
    } finally {
      c.release();
    }
  });

  it('#20b a webhook can only touch the message of its own provider id; another tenant is untouched', async () => {
    const a = (
      await q(
        `SELECT * FROM wa_messages WHERE tenant_id=$1 AND delivery_status='accepted' LIMIT 1`,
        [T_A],
      )
    )[0];
    const bBefore = await q(
      `SELECT id, delivery_status FROM wa_messages WHERE tenant_id=$1 ORDER BY id`,
      [T_B],
    );
    await status(a, 'delivered');
    expect(
      await q(
        `SELECT id, delivery_status FROM wa_messages WHERE tenant_id=$1 ORDER BY id`,
        [T_B],
      ),
    ).toEqual(bBefore);
  });
});

// ════════════════════════════════════════════════════════════════ 8. load
describe('8. load: 500 concurrent messages', () => {
  it('#25 500 concurrent sends on a balance for 300: exactly 300 sent, 200 blocked, wallet exact', async () => {
    const w = await wallet(T_A);
    if (w.a > 300 * 65)
      await one(
        `SELECT fn_wa_admin_adjust($1,'debit',$2,'it load','IT',$3,$4)`,
        [T_A, w.a - 300 * 65, ADMIN, uid()],
      );
    else
      await one(
        `SELECT fn_wa_admin_adjust($1,'credit',$2,'it load','IT',$3,$4)`,
        [T_A, 300 * 65 - w.a, ADMIN, uid()],
      );
    expect((await wallet(T_A)).a).toBe(19500);
    const ids: string[] = [];
    for (let i = 0; i < 500; i++) {
      const ph = phoneN(20000 + i);
      await consent(T_A, ph);
      ids.push((await create({ ref: `load-${i}`, phone: ph })).id);
    }
    const sentBefore = provider.sent.length;
    const out = await Promise.all(ids.map((id) => makeWorker().process(id)));
    expect(out.filter((o) => o === 'accepted')).toHaveLength(300);
    expect(out.filter((o) => o === 'blocked')).toHaveLength(200);
    expect(provider.sent.length - sentBefore).toBe(300);
    expect((await wallet(T_A)).a).toBe(0);
    // deliver all 300, settle once each
    const acc = await q(
      `SELECT * FROM wa_messages WHERE id = ANY($1) AND delivery_status='accepted'`,
      [ids],
    );
    await Promise.all(acc.map((m) => status(m, 'delivered')));
    expect(
      (
        await one(
          `SELECT count(*)::int c FROM wa_wallet_ledger WHERE message_id = ANY($1) AND kind='settle'`,
          [ids],
        )
      ).c,
    ).toBe(300);
    await assertWallets();
  }, 240000);
});

// ═══════════════════════════════════════════════════════════════ 9. final ledger
describe('9. #30 wallet and ledger still match after everything', () => {
  it('rebuild ok + verify finds no mismatch', async () => {
    await assertWallets();
    expect((await one(`SELECT fn_wa_wallet_verify_all() bad`)).bad).toBe(0);
  });
});
