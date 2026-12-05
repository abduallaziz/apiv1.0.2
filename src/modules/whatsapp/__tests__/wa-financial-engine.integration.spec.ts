/**
 * WhatsApp phase B — financial engine, real integration tests on an ISOLATED throw-away database.
 *
 * Creates its own database inside the LOCAL docker Postgres (loopback only), applies EVERY migration
 * (incl. 347/348/349/352), and exercises the SQL functions — the single write path for WhatsApp money.
 * After every money-moving call the wallet equation + ledger rebuild are asserted (assertAll).
 * Nothing here can reach a remote database, send a message or charge real money (provider = mock).
 *
 * Run: node test/local-db/run-integration.js src/modules/whatsapp/__tests__/wa-financial-engine.integration.spec.ts
 */
import { Client, Pool, PoolClient } from 'pg';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const bdb = require('../../../../test/local-db/booking/booking-db.js');

const DB = `wa_fin_it_${Date.now().toString(36)}`;
const T_A = 'a1000000-0000-4000-8000-000000000000';
const T_B = 'b1000000-0000-4000-8000-000000000000';
const T_C = 'c1000000-0000-4000-8000-000000000000'; // live-environment probe tenant
const T_R = 'd1000000-0000-4000-8000-000000000000'; // refund scenarios
const T_X = 'e1000000-0000-4000-8000-000000000000'; // integrity scenarios
const T_P = 'f1000000-0000-4000-8000-000000000000'; // property test
const BR_A1 = 'a1000000-0000-4000-8000-0000000000a1';
const BR_A2 = 'a1000000-0000-4000-8000-0000000000a2';
const BR_B1 = 'b1000000-0000-4000-8000-0000000000b1';
const ADMIN = 'a1000000-0000-4000-8000-00000000ad00';
const ALL_TENANTS = [T_A, T_B, T_C, T_R, T_X, T_P];

let pool: Pool;
let seq = 0;
const uid = () => {
  seq += 1;
  return `9${seq.toString(16).padStart(7, '0')}-0000-4000-8000-${Date.now().toString(16).slice(-12).padStart(12, '0')}`;
};

async function q<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await pool.query(sql, params)).rows as T[];
}
async function one<T = any>(sql: string, params: unknown[] = []): Promise<T> {
  return (await q<T>(sql, params))[0];
}
async function err(sql: string, params: unknown[] = []): Promise<string> {
  try {
    await pool.query(sql, params);
  } catch (e) {
    return (e as Error).message;
  }
  return 'NO_ERROR';
}
const n = (v: unknown) => Number(v);

// ── invariants ────────────────────────────────────────────────────────────────
// Equation (§18 #54), from INDEPENDENT sources (not the ledger):
//   available + reserved + refund_pending + consumed + Σ succeeded refund allocations
//     = Σ paid purchases credit + Σ admin credits − Σ admin debits + Σ integrity_fix net deltas
// plus: reserved = Σ open reservations, refund_pending = Σ open allocations,
//       consumed = Σ settled reservations not reconcile-credited, and the ledger rebuild matches.
async function assertWallet(tenant: string) {
  const w = await one('SELECT * FROM wa_wallets WHERE tenant_id = $1', [
    tenant,
  ]);
  if (!w) return;
  const s = await one(
    `SELECT
       (SELECT coalesce(sum(credit_mr),0) FROM wa_purchases WHERE tenant_id=$1 AND status='paid') paid,
       (SELECT coalesce(sum(amount_mr),0) FROM wa_wallet_ledger WHERE tenant_id=$1 AND kind='admin_credit') ac,
       (SELECT coalesce(sum(amount_mr),0) FROM wa_wallet_ledger WHERE tenant_id=$1 AND kind='admin_debit') ad,
       (SELECT coalesce(sum(d_available_mr+d_reserved_mr+d_refund_pending_mr+d_consumed_mr),0)
          FROM wa_wallet_ledger WHERE tenant_id=$1 AND kind='integrity_fix') fix,
       (SELECT coalesce(sum(amount_mr),0) FROM wa_refund_allocations WHERE tenant_id=$1 AND status='succeeded') refunded,
       (SELECT coalesce(sum(amount_mr),0) FROM wa_reservations WHERE tenant_id=$1 AND status='reserved') open_res,
       (SELECT coalesce(sum(amount_mr),0) FROM wa_reservations WHERE tenant_id=$1 AND status='settled'
           AND reconcile_credited_at IS NULL) consumed_src,
       (SELECT coalesce(sum(amount_mr),0) FROM wa_refund_allocations WHERE tenant_id=$1
           AND status IN ('pending','submitted','manual_required')) open_alloc`,
    [tenant],
  );
  const lhs =
    n(w.available_mr) +
    n(w.reserved_mr) +
    n(w.refund_pending_mr) +
    n(w.consumed_mr) +
    n(s.refunded);
  const rhs = n(s.paid) + n(s.ac) - n(s.ad) + n(s.fix);
  // a wallet on integrity hold is the deliberately broken one (§7): it must NOT balance — it is
  // excluded until its incident is resolved, then checked again like every other wallet
  if (w.integrity_hold) {
    expect({ tenant, balanced: lhs === rhs }).toEqual({
      tenant,
      balanced: false,
    });
  } else {
    expect({ tenant, lhs }).toEqual({ tenant, lhs: rhs });
    expect(n(w.reserved_mr)).toBe(n(s.open_res));
    expect(n(w.refund_pending_mr)).toBe(n(s.open_alloc));
    expect(n(w.consumed_mr)).toBe(n(s.consumed_src));
    const rb = (await one('SELECT fn_wa_wallet_rebuild($1) r', [tenant])).r;
    expect(rb.ok).toBe(true);
  }
  for (const k of [
    'available_mr',
    'reserved_mr',
    'refund_pending_mr',
    'consumed_mr',
  ])
    expect(n(w[k])).toBeGreaterThanOrEqual(0);
}
async function assertAll() {
  for (const t of ALL_TENANTS) await assertWallet(t);
}
/** money-moving call: run it, then check every wallet invariant (§18 #54 "after every movement") */
async function fin<T = any>(sql: string, params: unknown[] = []): Promise<T> {
  const r = await one<T>(sql, params);
  await assertAll();
  return r;
}

const wallet = (t: string) =>
  one(
    'SELECT available_mr::bigint a, reserved_mr::bigint r, refund_pending_mr::bigint p, consumed_mr::bigint c, integrity_hold h FROM wa_wallets WHERE tenant_id=$1',
    [t],
  ).then((w) => ({ a: n(w.a), r: n(w.r), p: n(w.p), c: n(w.c), h: w.h }));
const pkg = (code: string) =>
  one(`SELECT id FROM wa_packages WHERE code=$1 AND environment='test'`, [
    code,
  ]).then((r) => r.id as string);

/** buy a package with the mock provider and confirm the payment; returns the purchase */
async function buy(
  tenant: string,
  code = 'starter',
  branch: string | null = null,
) {
  const p = await fin(
    `SELECT * FROM fn_wa_purchase_create($1,$2,$3,$4,$5,'test','mock')`,
    [tenant, branch, await pkg(code), uid(), ADMIN],
  );
  const res = await fin(
    `SELECT fn_wa_payment_event('mock',$1,$2,$3,$4,true) r`,
    [uid(), p.id, `pay_${p.id}`, p.total_mr],
  );
  expect(res.r).toBe('credited');
  return p;
}
const reserve = (tenant: string, msg: string, branch: string | null = null) =>
  fin(`SELECT fn_wa_reserve($1,$2,$3,'SA','UTILITY','test') r`, [
    tenant,
    branch,
    msg,
  ]).then((x) => x.r);

beforeAll(async () => {
  bdb.assertLoopback(bdb.ADMIN_URL);
  // safety: if the runner exported a DB url, it must be loopback too (never a shared/prod database)
  if (process.env.DATABASE_URL) bdb.assertLoopback(process.env.DATABASE_URL);
  const c: Client = await bdb.createDb(DB);
  await bdb.applyFiles(c, bdb.allMigrations());
  await c.query(
    `INSERT INTO tenants (id, name, business_type, status) VALUES
       ($1,'WA A','restaurant','active'), ($2,'WA B','restaurant','active'), ($3,'WA C','cafe','active'),
       ($4,'WA R','restaurant','active'), ($5,'WA X','restaurant','active'), ($6,'WA P','restaurant','active')`,
    ALL_TENANTS,
  );
  await c.query(
    `INSERT INTO branches (id, tenant_id, name) VALUES ($1,$2,'A1'), ($3,$2,'A2'), ($4,$5,'B1')`,
    [BR_A1, T_A, BR_A2, BR_B1, T_B],
  );
  await c.end();
  pool = new Pool({ connectionString: bdb.dbUrl(DB), max: 40 });
  pool.on('error', () => undefined);
}, 240000);

afterAll(async () => {
  await pool?.end();
  await bdb.dropDb(DB);
}, 60000);

// ════════════════════════════════════════════════════════════════════ 1. schema
describe('1. migrations 347/348/349/352 — defaults, gates, grants', () => {
  it('all commercial gates are CLOSED by default and no live tax policy exists', async () => {
    const p = await one('SELECT * FROM wa_platform');
    expect(p).toMatchObject({
      live_sending_enabled: false,
      commercial_sales_enabled: false,
      central_billing_status: 'not_requested',
      meta_app_status: 'development',
      cooldown_seconds: 5,
    });
    expect(n(p.default_low_balance_threshold_mr)).toBe(10000);
    expect(n(p.safety_margin_pct)).toBe(10);
    expect(
      (
        await one(
          `SELECT count(*)::int c FROM wa_tax_policies WHERE environment='live'`,
        )
      ).c,
    ).toBe(0);
  });

  it('only TEST packages/rates are seeded (prices are test values)', async () => {
    expect(
      (await q(`SELECT DISTINCT environment FROM wa_packages`)).map(
        (r) => r.environment,
      ),
    ).toEqual(['test']);
    const r = await one(
      `SELECT meta_cost::text, sell_price_mr::int FROM wa_rates`,
    );
    expect(r).toEqual({ meta_cost: '0.040125', sell_price_mr: 65 });
  });

  it('service_role can only SELECT wa_* tables (writes go through the functions)', async () => {
    const c = await pool.connect();
    try {
      await c.query('SET ROLE service_role');
      await c.query('SELECT count(*) FROM wa_wallets');
      for (const sql of [
        `UPDATE wa_wallets SET available_mr = available_mr + 1`,
        `INSERT INTO wa_wallets (tenant_id) VALUES ('${T_A}')`,
        `DELETE FROM wa_wallet_ledger`,
        `UPDATE wa_platform SET commercial_sales_enabled = true`,
        `UPDATE wa_purchases SET status = 'paid'`,
      ]) {
        await expect(c.query(sql)).rejects.toThrow(/permission denied/);
      }
    } finally {
      await c.query('RESET ROLE').catch(() => undefined);
      c.release();
    }
  });

  it('anon / authenticated cannot read wallets nor execute money functions', async () => {
    for (const role of ['anon', 'authenticated']) {
      const c = await pool.connect();
      try {
        await c.query(`SET ROLE ${role}`);
        await expect(c.query('SELECT * FROM wa_wallets')).rejects.toThrow(
          /permission denied/,
        );
        await expect(
          c.query(
            `SELECT fn_wa_admin_adjust('${T_A}','credit',1,'x','y',NULL,'k')`,
          ),
        ).rejects.toThrow(/permission denied/);
      } finally {
        await c.query('RESET ROLE').catch(() => undefined);
        c.release();
      }
    }
  });

  it('security: every SECURITY DEFINER function pins search_path = pg_catalog, public, pg_temp', async () => {
    const rows = await q(
      `SELECT p.proname, p.prosecdef, p.proconfig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.proname LIKE 'fn\\_wa\\_%'`,
    );
    expect(rows.length).toBeGreaterThanOrEqual(34); // 34 in phase B; phase C (350/351) adds more
    const definers = rows.filter((r) => r.prosecdef);
    expect(definers.length).toBeGreaterThanOrEqual(29);
    for (const r of definers)
      expect({ f: r.proname, cfg: r.proconfig }).toEqual({
        f: r.proname,
        cfg: ['search_path=pg_catalog, public, pg_temp'],
      });
  });

  it('security: anon/authenticated execute NO wa function; service_role cannot call internal helpers', async () => {
    const rows = await q(
      `SELECT p.proname, p.oid::regprocedure::text sig,
              has_function_privilege('anon', p.oid, 'EXECUTE') anon,
              has_function_privilege('authenticated', p.oid, 'EXECUTE') auth,
              has_function_privilege('service_role', p.oid, 'EXECUTE') svc
         FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.proname LIKE 'fn\\_wa\\_%'`,
    );
    for (const r of rows) {
      expect({ f: r.sig, anon: r.anon, auth: r.auth }).toEqual({
        f: r.sig,
        anon: false,
        auth: false,
      });
      const internal =
        r.proname.startsWith('fn_wa__') ||
        [
          'fn_wa_append_only',
          'fn_wa_rates_guard',
          'fn_wa_ledger_guard',
          'fn_wa_on_booking_event', // phase C trigger function
        ].includes(r.proname);
      expect({ f: r.sig, svc: r.svc }).toEqual({ f: r.sig, svc: !internal });
    }
    const c = await pool.connect();
    try {
      await c.query('SET ROLE service_role');
      await expect(
        c.query(`SELECT fn_wa__post($1,'admin_credit',999999,'forge')`, [T_A]),
      ).rejects.toThrow(/permission denied/);
      await expect(
        c.query(
          `SELECT fn_wa__post($1,'integrity_fix',0,'forge2','{}'::jsonb,ARRAY[999999,0,0,0]::bigint[])`,
          [T_A],
        ),
      ).rejects.toThrow(/permission denied/);
    } finally {
      await c.query('RESET ROLE').catch(() => undefined);
      c.release();
    }
  });

  it('security: a temp table cannot shadow a wa table inside a definer function (pg_temp searched last)', async () => {
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      await c.query(
        `CREATE TEMP TABLE wa_platform (LIKE public.wa_platform INCLUDING ALL) ON COMMIT DROP`,
      );
      await c.query(
        `INSERT INTO pg_temp.wa_platform SELECT * FROM public.wa_platform`,
      );
      await c.query(
        `SELECT fn_wa_platform_update('{"cooldown_seconds":6}',$1,'shadow probe','SEC')`,
        [ADMIN],
      );
      const real = (
        await c.query(`SELECT cooldown_seconds FROM public.wa_platform`)
      ).rows[0].cooldown_seconds;
      const temp = (
        await c.query(`SELECT cooldown_seconds FROM pg_temp.wa_platform`)
      ).rows[0].cooldown_seconds;
      expect({ real, temp }).toEqual({ real: 6, temp: 5 });
      await c.query('ROLLBACK');
    } finally {
      c.release();
    }
    expect(
      (await one(`SELECT cooldown_seconds FROM wa_platform`)).cooldown_seconds,
    ).toBe(5);
  });

  it('security: integrity_fix rows need an OPEN incident of the same tenant', async () => {
    await fin(`SELECT fn_wa_wallet_ensure($1,'test')`, [T_A]);
    expect(
      await err(
        `INSERT INTO wa_wallet_ledger (tenant_id, seq, kind, amount_mr, d_available_mr, d_reserved_mr,
           d_refund_pending_mr, d_consumed_mr, available_after_mr, reserved_after_mr, refund_pending_after_mr,
           consumed_after_mr, incident_id, reason, reference, idempotency_key, environment)
         VALUES ($1, 1, 'integrity_fix', 0, 5, 0, 0, 0, 5, 0, 0, 0, $2, 'forged fix', 'X', 'forge-fix', 'test')`,
        [T_A, 'a1000000-0000-4000-8000-00000000dead'],
      ),
    ).toMatch(/OPEN incident/);
  });

  it('352: role grants — owner view/manage/purchase, manager view only, cashier nothing, admin key is superadmin-resource', async () => {
    const g = await q(
      `SELECT role, string_agg(permission_key, ',' ORDER BY permission_key) k FROM role_permissions
        WHERE (permission_key LIKE 'whatsapp.%' OR permission_key = 'platform.whatsapp.manage') AND is_granted
          AND permission_key <> 'whatsapp.consent.capture' -- phase C key, asserted in the C spec
          AND permission_key <> 'whatsapp.staff.manage' -- 353 key, asserted in the notifications spec
        GROUP BY role ORDER BY role`,
    );
    expect(g).toEqual([
      { role: 'manager', k: 'whatsapp.view,whatsapp.view.branch' },
      { role: 'owner', k: 'whatsapp.manage,whatsapp.purchase,whatsapp.view' },
      {
        role: 'superadmin',
        k: 'platform.whatsapp.manage,whatsapp.manage,whatsapp.purchase,whatsapp.view,whatsapp.view.branch',
      },
    ]);
    expect(
      (
        await one(
          `SELECT resource FROM permissions WHERE name='platform.whatsapp.manage'`,
        )
      ).resource,
    ).toBe('superadmin');
  });

  it('a new tenant wallet starts at zero', async () => {
    await fin(`SELECT fn_wa_wallet_ensure($1,'test')`, [T_A]);
    expect(await wallet(T_A)).toEqual({ a: 0, r: 0, p: 0, c: 0, h: false });
  });
});

// ════════════════════════════════════════════════════════════════════ 2. purchases
describe('2. purchases (mock provider) — credit only after confirmed payment, once', () => {
  it('pending purchase snapshots price + 15% TEST VAT, adds no credit', async () => {
    const p = await fin(
      `SELECT * FROM fn_wa_purchase_create($1,$2,$3,'buy-1',$4,'test','mock')`,
      [T_A, BR_A1, await pkg('starter'), ADMIN],
    );
    expect(p).toMatchObject({ status: 'pending', provider: 'mock' });
    expect([
      n(p.price_mr),
      n(p.vat_amount_mr),
      n(p.total_mr),
      n(p.credit_mr),
    ]).toEqual([65000, 9750, 74750, 65000]);
    expect((await wallet(T_A)).a).toBe(0);
    // idempotent create
    const again = await one(
      `SELECT * FROM fn_wa_purchase_create($1,$2,$3,'buy-1',$4,'test','mock')`,
      [T_A, BR_A1, await pkg('starter'), ADMIN],
    );
    expect(again.id).toBe(p.id);
  });

  it('failed payment adds nothing; success adds credit exactly once', async () => {
    const p = await one(
      `SELECT * FROM wa_purchases WHERE idempotency_key='buy-1'`,
    );
    const failed = await fin(
      `SELECT * FROM fn_wa_purchase_create($1,NULL,$2,'buy-fail',$3,'test','mock')`,
      [T_A, await pkg('starter'), ADMIN],
    );
    expect(
      (
        await fin(
          `SELECT fn_wa_payment_event('mock','ev-f1',$1,'pf',$2,false) r`,
          [failed.id, failed.total_mr],
        )
      ).r,
    ).toBe('failed');
    expect((await wallet(T_A)).a).toBe(0);

    expect(
      (
        await fin(
          `SELECT fn_wa_payment_event('mock','ev-1',$1,'pay-1',74750,true) r`,
          [p.id],
        )
      ).r,
    ).toBe('credited');
    expect((await wallet(T_A)).a).toBe(65000);
  });

  it('duplicate / repeated / concurrent payment notifications never credit twice', async () => {
    const p = await one(
      `SELECT * FROM wa_purchases WHERE idempotency_key='buy-1'`,
    );
    expect(
      (
        await fin(
          `SELECT fn_wa_payment_event('mock','ev-1',$1,'pay-1',74750,true) r`,
          [p.id],
        )
      ).r,
    ).toBe('duplicate_event');
    expect(
      (
        await fin(
          `SELECT fn_wa_payment_event('mock','ev-1b',$1,'pay-1',74750,true) r`,
          [p.id],
        )
      ).r,
    ).toBe('already_paid');
    expect(
      (
        await fin(
          `SELECT fn_wa_payment_event('mock','ev-1c',$1,'pay-OTHER',74750,true) r`,
          [p.id],
        )
      ).r,
    ).toBe('second_payment_review');
    // 10 concurrent distinct events on a NEW pending purchase -> one credit
    const p2 = await fin(
      `SELECT * FROM fn_wa_purchase_create($1,NULL,$2,'buy-2',$3,'test','mock')`,
      [T_A, await pkg('starter'), ADMIN],
    );
    const res = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        one(`SELECT fn_wa_payment_event('mock',$1,$2,'pay-2',74750,true) r`, [
          `ev-2-${i}`,
          p2.id,
        ]),
      ),
    );
    expect(res.filter((r) => r.r === 'credited')).toHaveLength(1);
    await assertAll();
    expect((await wallet(T_A)).a).toBe(130000);
    expect(
      (
        await one(
          `SELECT count(*)::int c FROM wa_wallet_ledger WHERE purchase_id=$1`,
          [p2.id],
        )
      ).c,
    ).toBe(1);
    expect(
      (
        await one(
          `SELECT count(*)::int c FROM wa_reconciliation_items WHERE kind='payment_mismatch' AND ref_id=$1`,
          [p.id],
        )
      ).c,
    ).toBe(1);
  });

  it('amount mismatch keeps the purchase pending and opens a review item', async () => {
    const p = await fin(
      `SELECT * FROM fn_wa_purchase_create($1,NULL,$2,'buy-mm',$3,'test','mock')`,
      [T_B, await pkg('starter'), ADMIN],
    );
    expect(
      (
        await fin(
          `SELECT fn_wa_payment_event('mock','ev-mm',$1,'pm',1,true) r`,
          [p.id],
        )
      ).r,
    ).toBe('amount_mismatch');
    expect((await wallet(T_B)).a).toBe(0);
  });
});

// ════════════════════════════════════════════════════════════ 3. real money is impossible
describe('3. no real payment in test, no commercial sale before Meta approvals', () => {
  it('a real provider in the test environment is refused by the database', async () => {
    expect(
      await err(
        `SELECT fn_wa_purchase_create($1,NULL,$2,'real-1',$3,'test','stripe')`,
        [T_A, await pkg('starter'), ADMIN],
      ),
    ).toMatch(/wa_purchase_mock_in_test/);
  });

  it('a live purchase is refused while sales are disabled (default)', async () => {
    expect(
      await err(
        `SELECT fn_wa_purchase_create($1,NULL,$2,'live-1',$3,'live','stripe')`,
        [T_C, await pkg('starter'), ADMIN],
      ),
    ).toMatch(/WA_SALES_DISABLED/);
  });

  it('sales / sending cannot be switched on without Meta live + approved central billing', async () => {
    expect(
      await err(
        `SELECT fn_wa_platform_update('{"commercial_sales_enabled":true}',$1,'try')`,
        [ADMIN],
      ),
    ).toMatch(/wa_platform_live_needs_billing/);
    expect(
      await err(
        `SELECT fn_wa_platform_update('{"live_sending_enabled":true}',$1,'try')`,
        [ADMIN],
      ),
    ).toMatch(/wa_platform_live_needs_billing/);
    expect(
      await err(
        `SELECT fn_wa_platform_update('{"central_billing_status":"approved","central_billing_reference":"x"}',$1,'try')`,
        [ADMIN],
      ),
    ).toMatch(/wa_platform_billing_needs_meta/);
    expect(
      await err(
        `SELECT fn_wa_platform_update('{"meta_app_status":"live"}',$1,'')`,
        [ADMIN],
      ),
    ).toMatch(/WA_VALIDATION/);
  });

  it('even with every Meta gate open, live sales stay blocked without an approved live tax policy (G14)', async () => {
    await one(
      `SELECT fn_wa_platform_update('{"meta_app_status":"live","central_billing_status":"approved","central_billing_reference":"TEST-ONLY","commercial_sales_enabled":true}',$1,'probe G14','it')`,
      [ADMIN],
    );
    try {
      expect(
        await err(
          `SELECT fn_wa_purchase_create($1,NULL,$2,'live-2',$3,'live','stripe')`,
          [T_C, await pkg('starter'), ADMIN],
        ),
      ).toMatch(/WA_TAX_POLICY_MISSING/);
      expect(
        await err(
          `SELECT fn_wa_tax_policy_create('live',false,NULL,0.15,'none',NULL,NULL,$1,'probe')`,
          [ADMIN],
        ),
      ).toMatch(/wa_tax_live_approved/);
    } finally {
      await one(
        `SELECT fn_wa_platform_update('{"commercial_sales_enabled":false,"central_billing_status":"not_requested","central_billing_reference":null,"meta_app_status":"development"}',$1,'restore','it')`,
        [ADMIN],
      );
    }
    expect(
      (await one('SELECT commercial_sales_enabled s FROM wa_platform')).s,
    ).toBe(false);
    expect(
      (
        await one(
          `SELECT count(*)::int c FROM wa_platform_audit WHERE area='platform'`,
        )
      ).c,
    ).toBeGreaterThanOrEqual(2);
  });
});

// ════════════════════════════════════════════════════════ 4. reserve / settle / release
describe('4. message money: reserve, settle only with evidence, release, review', () => {
  it('reserve locks the CURRENT price; insufficient balance blocks without debt', async () => {
    const m = uid();
    const r = await reserve(T_A, m, BR_A1);
    expect(r).toMatchObject({ ok: true, amount_mr: 65 });
    expect(await reserve(T_A, m, BR_A1)).toMatchObject({
      ok: true,
      duplicate: true,
    });
    expect(await reserve(T_B, uid())).toMatchObject({
      ok: false,
      code: 'insufficient_balance',
    });
    expect(
      await err(`SELECT fn_wa_reserve($1,NULL,$2,'SA','UTILITY','test')`, [
        T_B,
        m,
      ]),
    ).toMatch(/WA_FORBIDDEN/);
  });

  it('settlement needs Meta billing evidence; acceptance alone moves no money', async () => {
    const m = uid();
    await reserve(T_A, m, BR_A2);
    expect(await err(`SELECT fn_wa_settle($1,NULL)`, [m])).toMatch(
      /WA_EVIDENCE_REQUIRED/,
    );
    expect(await err(`SELECT fn_wa_settle($1,'accepted')`, [m])).toMatch(
      /WA_EVIDENCE_REQUIRED/,
    );
    expect(await err(`SELECT fn_wa_settle($1,'manual_ref','')`, [m])).toMatch(
      /WA_EVIDENCE_REQUIRED/,
    );
    const before = await wallet(T_A);
    expect(
      (await fin(`SELECT fn_wa_settle($1,'delivered_webhook') r`, [m])).r,
    ).toBe('settled');
    const after = await wallet(T_A);
    expect([after.r - before.r, after.c - before.c]).toEqual([-65, 65]);
    expect(
      (await fin(`SELECT fn_wa_settle($1,'pricing_webhook') r`, [m])).r,
    ).toBe('already_settled');
    expect(await err(`SELECT fn_wa_release($1,'late fail')`, [m])).toMatch(
      /WA_INVALID_TRANSITION/,
    );
    expect(
      (
        await one(
          `SELECT count(*)::int c FROM wa_revenue_entries WHERE message_id=$1`,
          [m],
        )
      ).c,
    ).toBe(1);
  });

  it('failure before billing releases the reservation exactly once', async () => {
    const m = uid();
    await reserve(T_A, m);
    const before = await wallet(T_A);
    expect(
      (await fin(`SELECT fn_wa_release($1,'meta_rejected') r`, [m])).r,
    ).toBe('released');
    expect((await fin(`SELECT fn_wa_release($1,'again') r`, [m])).r).toBe(
      'already_released',
    );
    const after = await wallet(T_A);
    expect([after.a - before.a, after.r - before.r]).toEqual([65, -65]);
    // billed after release -> conflict for review, customer NOT re-debited
    expect(
      (await fin(`SELECT fn_wa_settle($1,'meta_invoice','INV-1') r`, [m])).r,
    ).toBe('released_conflict');
    expect((await wallet(T_A)).a).toBe(after.a);
  });

  it('unknown outcome past the window: under review, money stays reserved (no auto debit)', async () => {
    const m = uid();
    await reserve(T_A, m);
    const before = await wallet(T_A);
    expect(
      (await fin(`SELECT fn_wa_mark_under_review($1,'{"hours":72}') r`, [m])).r,
    ).toBe('under_review');
    expect(await wallet(T_A)).toEqual(before);
    // late delivered webhook resolves it and closes the review item
    expect(
      (await fin(`SELECT fn_wa_settle($1,'delivered_webhook') r`, [m])).r,
    ).toBe('settled');
    expect(
      (
        await one(
          `SELECT status FROM wa_reconciliation_items WHERE ref_id=$1`,
          [m],
        )
      ).status,
    ).toBe('resolved');
  });

  it('reconcile credit returns a settled-but-unbilled message to the customer, once', async () => {
    const m = uid();
    await reserve(T_A, m);
    await fin(`SELECT fn_wa_settle($1,'delivered_webhook')`, [m]);
    expect(
      await err(`SELECT fn_wa_reconcile_credit($1,'',$2)`, [m, ADMIN]),
    ).toMatch(/WA_VALIDATION/);
    const before = await wallet(T_A);
    expect(
      (
        await fin(`SELECT fn_wa_reconcile_credit($1,'INV-2026-11',$2) r`, [
          m,
          ADMIN,
        ])
      ).r,
    ).toBe('credited');
    expect(
      (
        await fin(`SELECT fn_wa_reconcile_credit($1,'INV-2026-11',$2) r`, [
          m,
          ADMIN,
        ])
      ).r,
    ).toBe('already_credited');
    const after = await wallet(T_A);
    expect([after.a - before.a, after.c - before.c]).toEqual([65, -65]);
    expect(
      (
        await one(
          `SELECT sum(amount_mr)::int s FROM wa_revenue_entries WHERE message_id=$1`,
          [m],
        )
      ).s,
    ).toBe(0);
  });

  it('500 concurrent reservations on a 100-message balance: exactly 100, never negative', async () => {
    await buy(T_B, 'starter'); // 65 000 mr = 1000 messages; spend down to exactly 100 left
    await fin(
      `SELECT fn_wa_admin_adjust($1,'debit',58500,'test setup','IT-500',$2,'it-500')`,
      [T_B, ADMIN],
    );
    expect((await wallet(T_B)).a).toBe(6500);
    const res = await Promise.all(
      Array.from({ length: 500 }, () =>
        one(`SELECT fn_wa_reserve($1,$2,$3,'SA','UTILITY','test') r`, [
          T_B,
          BR_B1,
          uid(),
        ]),
      ),
    );
    expect(res.filter((x) => x.r.ok)).toHaveLength(100);
    expect(res.filter((x) => x.r.code === 'insufficient_balance')).toHaveLength(
      400,
    );
    await assertAll();
    expect(await wallet(T_B)).toMatchObject({ a: 0, r: 6500 });
  });

  it('multiple branches share ONE wallet; usage is reported per branch', async () => {
    const before = (await wallet(T_A)).a;
    await reserve(T_A, uid(), BR_A1);
    await reserve(T_A, uid(), BR_A2);
    expect((await wallet(T_A)).a).toBe(before - 130);
    const usage = await q(
      `SELECT branch_id, count(*)::int c FROM wa_reservations WHERE tenant_id=$1 GROUP BY branch_id`,
      [T_A],
    );
    expect(usage.find((u) => u.branch_id === BR_A1)?.c).toBeGreaterThan(0);
    expect(usage.find((u) => u.branch_id === BR_A2)?.c).toBeGreaterThan(0);
  });
});

// ════════════════════════════════════════════════════════════════ 5. rates & precision
describe('5. rates — versions, no retroactivity, precision, margin', () => {
  it('Meta cost keeps full precision; sell price must be integer milli-riyal', async () => {
    const e = await one(
      `SELECT amount::text FROM wa_meta_cost_entries WHERE kind='estimate' LIMIT 1`,
    );
    expect(e.amount).toBe('0.040125');
    expect(
      await err(
        `SELECT fn_wa_rate_create('SA','UTILITY',0.04,'SAR',1,$2,'test',now()+interval '1 day',$1,'x')`,
        [ADMIN, '65.5'],
      ),
    ).toMatch(/invalid input syntax for type bigint/);
  });

  it('below cost x (1 + 10%) is refused unless an override reason is given', async () => {
    // 0.040125 * 1.10 = 0.0441375 SAR -> 44 mr is below, 45 mr passes
    expect(
      await err(
        `SELECT fn_wa_rate_create('SA','UTILITY',0.040125,'SAR',1,44,'test',now()+interval '10 days',$1,'r')`,
        [ADMIN],
      ),
    ).toMatch(/WA_PRICE_BELOW_MARGIN/);
  });

  it('a rate can never start in the past', async () => {
    expect(
      await err(
        `SELECT fn_wa_rate_create('SA','UTILITY',0.040125,'SAR',1,70,'test',now()-interval '1 hour',$1,'r')`,
        [ADMIN],
      ),
    ).toMatch(/WA_RATE_RETROACTIVE/);
  });

  it('tariff change between reservation and settlement: customer pays the reserved price', async () => {
    const m = uid();
    await reserve(T_A, m);
    // new version starting now (+1s) at 80 mr; prior version is closed, never rewritten
    await one(
      `SELECT fn_wa_rate_create('SA','UTILITY',0.050000,'USD',3.75,250,'test',now()+interval '1 second',$1,'it tariff')`,
      [ADMIN],
    );
    await new Promise((r) => setTimeout(r, 1200));
    const before = await wallet(T_A);
    await fin(`SELECT fn_wa_settle($1,'delivered_webhook')`, [m]);
    expect((await wallet(T_A)).c - before.c).toBe(65);
    const m2 = uid();
    expect(await reserve(T_A, m2)).toMatchObject({ ok: true, amount_mr: 250 });
    expect(
      await err(
        `UPDATE wa_rates SET sell_price_mr = 1 WHERE sell_price_mr = 65`,
      ),
    ).toMatch(/WA_RATE_IMMUTABLE/);
    const usd = await one(
      `SELECT currency, fx_rate::text FROM wa_meta_cost_entries WHERE message_id=$1`,
      [m2],
    );
    expect(usd).toEqual({ currency: 'USD', fx_rate: '3.75000000' });
    await fin(`SELECT fn_wa_release($1,'cleanup')`, [m2]);
    // restore the 65 mr test price as a NEW forward version (history is never rewritten)
    await one(
      `SELECT fn_wa_rate_create('SA','UTILITY',0.040125,'SAR',1,65,'test',now()+interval '1 second',$1,'it restore')`,
      [ADMIN],
    );
    await new Promise((r) => setTimeout(r, 1200));
    expect(
      (
        await one(
          `SELECT count(*)::int c FROM wa_rates WHERE country_code='SA' AND meta_category='UTILITY'`,
        )
      ).c,
    ).toBe(3);
  });
});

// ════════════════════════════════════════════════════════════════ 6. refunds
describe('6. refunds — available only, LIFO allocations, independent settlement', () => {
  let p1: any;
  let p2: any;
  beforeAll(async () => {
    p1 = await buy(T_R, 'starter'); // 65 000
    p2 = await buy(T_R, 'medium'); // 195 000 (newest)
  });

  it('reserved money is never refundable; request > available is refused', async () => {
    const m = uid();
    await reserve(T_R, m);
    const w = await wallet(T_R);
    expect(w.r).toBe(65);
    expect(
      await err(`SELECT fn_wa_refund_request($1,$2,$3,'rf-too-much')`, [
        T_R,
        w.a + 1,
        ADMIN,
      ]),
    ).toMatch(/WA_REFUND_EXCEEDS_AVAILABLE/);
    await fin(`SELECT fn_wa_release($1,'cleanup')`, [m]);
  });

  it('request holds only the amount; LIFO split over two purchases; one open request (R1)', async () => {
    // 200 000 = 195 000 from p2 (newest) + 5 000 from p1
    const f = await fin(
      `SELECT * FROM fn_wa_refund_request($1,200000,$2,'rf-1')`,
      [T_R, ADMIN],
    );
    expect(f.status).toBe('in_review');
    expect(f.flags).toContain('recent_purchase');
    const w = await wallet(T_R);
    expect([w.a, w.p]).toEqual([60000, 200000]);
    const al = await q(
      `SELECT purchase_id, amount_mr::int a, gateway_amount_mr::int g FROM wa_refund_allocations WHERE refund_id=$1 ORDER BY amount_mr DESC`,
      [f.id],
    );
    expect(al).toEqual([
      { purchase_id: p2.id, a: 195000, g: 224250 },
      { purchase_id: p1.id, a: 5000, g: 5750 },
    ]);
    expect(
      await err(`SELECT fn_wa_refund_request($1,1000,$2,'rf-second')`, [
        T_R,
        ADMIN,
      ]),
    ).toMatch(/WA_REFUND_OPEN_EXISTS/);
    // idempotent
    expect(
      (
        await one(`SELECT id FROM fn_wa_refund_request($1,200000,$2,'rf-1')`, [
          T_R,
          ADMIN,
        ])
      ).id,
    ).toBe(f.id);
    // messages during the pending refund only use `available`
    const m = uid();
    await reserve(T_R, m);
    expect((await wallet(T_R)).p).toBe(200000);
    await fin(`SELECT fn_wa_release($1,'cleanup')`, [m]);
  });

  it('partial: one allocation succeeds, the other fails — independent, exact amounts', async () => {
    const f = await one(
      `SELECT * FROM wa_refunds WHERE idempotency_key='rf-1'`,
    );
    await fin(`SELECT fn_wa_refund_approve($1,$2,'ok')`, [f.id, ADMIN]);
    const [big, small] = await q(
      `SELECT * FROM wa_refund_allocations WHERE refund_id=$1 ORDER BY amount_mr DESC`,
      [f.id],
    );
    await fin(`SELECT fn_wa_refund_allocation_submit($1)`, [big.id]);
    await fin(`SELECT fn_wa_refund_allocation_submit($1)`, [small.id]);
    expect(
      (
        await fin(
          `SELECT fn_wa_refund_allocation_result($1,'mock','rev-1',true,NULL,'RF-OK',0) r`,
          [big.id],
        )
      ).r,
    ).toBe('succeeded');
    expect(
      (await one(`SELECT status FROM wa_refunds WHERE id=$1`, [f.id])).status,
    ).toBe('in_progress');
    expect(
      (
        await fin(
          `SELECT fn_wa_refund_allocation_result($1,'mock','rev-2',false,NULL,NULL,0,'card_closed') r`,
          [small.id],
        )
      ).r,
    ).toBe('failed');
    const w = await wallet(T_R);
    expect([w.a, w.p]).toEqual([65000, 0]); // 60 000 + failed 5 000 back; 195 000 refunded
    expect(
      (await one(`SELECT status FROM wa_refunds WHERE id=$1`, [f.id])).status,
    ).toBe('partially_completed');
  });

  it('duplicate refund webhooks and contradicting results never move money', async () => {
    const [big, small] = await q(
      `SELECT a.* FROM wa_refund_allocations a JOIN wa_refunds r ON r.id=a.refund_id
        WHERE r.idempotency_key='rf-1' ORDER BY a.amount_mr DESC`,
    );
    const before = await wallet(T_R);
    expect(
      (
        await fin(
          `SELECT fn_wa_refund_allocation_result($1,'mock','rev-1',true,NULL,'RF-OK',0) r`,
          [big.id],
        )
      ).r,
    ).toBe('duplicate_event');
    expect(
      (
        await fin(
          `SELECT fn_wa_refund_allocation_result($1,'mock','rev-1x',true,NULL,'RF-OK',0) r`,
          [big.id],
        )
      ).r,
    ).toBe('already_resolved');
    expect(
      (
        await fin(
          `SELECT fn_wa_refund_allocation_result($1,'mock','rev-2x',true,NULL,'LATE',0) r`,
          [small.id],
        )
      ).r,
    ).toBe('conflict');
    expect(await wallet(T_R)).toEqual(before);
    expect(
      (
        await one(
          `SELECT count(*)::int c FROM wa_reconciliation_items WHERE kind='refund_conflict' AND ref_id=$1`,
          [small.id],
        )
      ).c,
    ).toBe(1);
  });

  it('gateway confirms LESS than asked: split, confirmed part completes, remainder back to available', async () => {
    const f = await fin(
      `SELECT * FROM fn_wa_refund_request($1,20000,$2,'rf-2')`,
      [T_R, ADMIN],
    );
    await fin(`SELECT fn_wa_refund_approve($1,$2,'ok')`, [f.id, ADMIN]);
    const a = await one(
      `SELECT * FROM wa_refund_allocations WHERE refund_id=$1`,
      [f.id],
    );
    expect(n(a.gateway_amount_mr)).toBe(23000);
    await fin(`SELECT fn_wa_refund_allocation_submit($1)`, [a.id]);
    const before = await wallet(T_R);
    // gateway refunds 11 500 of 23 000 money -> 10 000 wallet credit refunded, 10 000 returned, fee on Sefay
    expect(
      (
        await fin(
          `SELECT fn_wa_refund_allocation_result($1,'mock','rev-3',true,11500,'RF-HALF',350) r`,
          [a.id],
        )
      ).r,
    ).toBe('partially_succeeded');
    const after = await wallet(T_R);
    expect([after.a - before.a, after.p - before.p]).toEqual([10000, -20000]);
    const rows = await q(
      `SELECT status, amount_mr::int a, parent_allocation_id IS NOT NULL child FROM wa_refund_allocations WHERE refund_id=$1 ORDER BY child`,
      [f.id],
    );
    expect(rows).toEqual([
      { status: 'succeeded', a: 10000, child: false },
      { status: 'failed', a: 10000, child: true },
    ]);
    expect(
      (await one(`SELECT status FROM wa_refunds WHERE id=$1`, [f.id])).status,
    ).toBe('partially_completed');
  });

  it('refund gateway fees are Sefay expenses, never charged to the wallet', async () => {
    const e = await one(
      `SELECT kind, amount_mr::int a FROM wa_platform_expenses WHERE tenant_id=$1`,
      [T_R],
    );
    expect(e).toEqual({ kind: 'refund_gateway_fee', a: 350 });
    expect(
      (
        await one(
          `SELECT count(*)::int c FROM wa_wallet_ledger WHERE tenant_id=$1 AND reason ILIKE '%fee%'`,
          [T_R],
        )
      ).c,
    ).toBe(0);
  });

  it('reject returns the whole held amount (no confiscation); manual refund needs a reference', async () => {
    const f = await fin(
      `SELECT * FROM fn_wa_refund_request($1,5000,$2,'rf-3')`,
      [T_R, ADMIN],
    );
    expect(f.flags).toEqual(expect.arrayContaining(['below_min', 'frequent']));
    expect(
      await err(`SELECT fn_wa_refund_reject($1,$2,'')`, [f.id, ADMIN]),
    ).toMatch(/WA_VALIDATION/);
    const before = await wallet(T_R);
    await fin(
      `SELECT fn_wa_refund_reject($1,$2,'policy review: not eligible')`,
      [f.id, ADMIN],
    );
    const after = await wallet(T_R);
    expect([after.a - before.a, after.p - before.p]).toEqual([5000, -5000]);

    const g = await fin(
      `SELECT * FROM fn_wa_refund_request($1,3000,$2,'rf-4')`,
      [T_R, ADMIN],
    );
    await fin(`SELECT fn_wa_refund_approve($1,$2,'ok')`, [g.id, ADMIN]);
    const a = await one(
      `SELECT * FROM wa_refund_allocations WHERE refund_id=$1`,
      [g.id],
    );
    await fin(`SELECT fn_wa_refund_allocation_submit($1)`, [a.id]);
    await fin(
      `SELECT fn_wa_refund_allocation_manual($1,$2,'gateway window expired')`,
      [a.id, ADMIN],
    );
    expect(
      await err(
        `SELECT fn_wa_refund_allocation_result($1,'manual',NULL,true,NULL,NULL,0)`,
        [a.id],
      ),
    ).toMatch(/WA_VALIDATION/);
    expect(
      (
        await fin(
          `SELECT fn_wa_refund_allocation_result($1,'manual',NULL,true,NULL,'BANK-TRF-77',0) r`,
          [a.id],
        )
      ).r,
    ).toBe('succeeded');
    expect(
      (await one(`SELECT status FROM wa_refunds WHERE id=$1`, [g.id])).status,
    ).toBe('completed');
  });

  it('refund controls: admin-only edits, audited, and each request keeps its snapshot', async () => {
    const old = await one(
      `SELECT controls_snapshot FROM wa_refunds WHERE idempotency_key='rf-1'`,
    );
    await one(
      `SELECT fn_wa_platform_update('{"refund_controls":{"review_below_mr":20000}}',$1,'raise review floor','CR-1')`,
      [ADMIN],
    );
    expect(
      await err(
        `SELECT fn_wa_platform_update('{"refund_controls":{"auto_reject":true}}',$1,'x')`,
        [ADMIN],
      ),
    ).toMatch(/WA_VALIDATION/);
    expect(
      await err(
        `SELECT fn_wa_platform_update('{"refund_controls":{"review_below_mr":-1}}',$1,'x')`,
        [ADMIN],
      ),
    ).toMatch(/WA_VALIDATION/);
    expect(
      (
        await one(
          `SELECT controls_snapshot FROM wa_refunds WHERE idempotency_key='rf-1'`,
        )
      ).controls_snapshot,
    ).toEqual(old.controls_snapshot);
    const au = await one(
      `SELECT before->'refund_controls'->>'review_below_mr' b, after->'refund_controls'->>'review_below_mr' a, reference
         FROM wa_platform_audit WHERE area='platform' ORDER BY id DESC LIMIT 1`,
    );
    expect(au).toEqual({ b: '10000', a: '20000', reference: 'CR-1' });
    await one(
      `SELECT fn_wa_platform_update('{"refund_controls":{"review_below_mr":10000}}',$1,'restore','CR-2')`,
      [ADMIN],
    );
  });
});

// ═════════════════════════════════════════════════════════ 7. integrity / incidents
describe('7. ledger immutability, rebuild, mismatch handling', () => {
  beforeAll(async () => {
    await buy(T_X, 'starter');
    await reserve(T_X, uid());
  });

  it('ledger rows can never be updated or deleted; matrix violations are refused', async () => {
    expect(
      await err(
        `UPDATE wa_wallet_ledger SET amount_mr = 1 WHERE tenant_id=$1`,
        [T_X],
      ),
    ).toMatch(/WA_APPEND_ONLY/);
    expect(
      await err(`DELETE FROM wa_wallet_ledger WHERE tenant_id=$1`, [T_X]),
    ).toMatch(/WA_APPEND_ONLY/);
    expect(
      await err(
        `INSERT INTO wa_wallet_ledger (tenant_id, seq, kind, amount_mr, d_available_mr, d_reserved_mr,
           d_refund_pending_mr, d_consumed_mr, available_after_mr, reserved_after_mr, refund_pending_after_mr,
           consumed_after_mr, idempotency_key, environment)
         VALUES ($1, 999, 'credit_purchase', 100, 999, 0, 0, 0, 0, 0, 0, 0, 'forged', 'test')`,
        [T_X],
      ),
    ).toMatch(/WA_LEDGER_MATRIX/);
  });

  it('rebuild from the ledger reproduces all four balances', async () => {
    const r = (await one(`SELECT fn_wa_wallet_rebuild($1) r`, [T_X])).r;
    expect(r.ok).toBe(true);
    expect(r.chain_ok).toBe(true);
    expect(r.ledger).toMatchObject({
      available_mr: 64935,
      reserved_mr: 65,
      refund_pending_mr: 0,
    });
  });

  it('a deliberate wallet/ledger mismatch holds ONLY that tenant and opens a critical incident', async () => {
    await pool.query(
      `UPDATE wa_wallets SET available_mr = available_mr + 777 WHERE tenant_id=$1`,
      [T_X],
    );
    expect(await one(`SELECT fn_wa_wallet_verify_all() bad`)).toEqual({
      bad: 1,
    });
    expect((await wallet(T_X)).h).toBe(true);
    for (const t of [T_A, T_B, T_R]) expect((await wallet(t)).h).toBe(false);
    const inc = await one(
      `SELECT * FROM wa_wallet_incidents WHERE tenant_id=$1 AND status='open'`,
      [T_X],
    );
    expect(inc.diffs.diffs.available_mr).toBe(777);
    // sending stops for X only
    expect(
      await one(`SELECT fn_wa_reserve($1,NULL,$2,'SA','UTILITY','test') r`, [
        T_X,
        uid(),
      ]),
    ).toEqual({
      r: { ok: false, code: 'integrity_hold' },
    });
    expect((await reserve(T_A, uid())).ok).toBe(true);
    // no "fix it with an adjustment"
    expect(
      await err(
        `SELECT fn_wa_admin_adjust($1,'debit',777,'hide it','X',$2,'hide')`,
        [T_X, ADMIN],
      ),
    ).toMatch(/WA_INTEGRITY_HOLD/);
    // a second verify does not duplicate the incident
    await one(`SELECT fn_wa_wallet_verify($1)`, [T_X]);
    expect(
      (
        await one(
          `SELECT count(*)::int c FROM wa_wallet_incidents WHERE tenant_id=$1`,
          [T_X],
        )
      ).c,
    ).toBe(1);
  });

  it('resolution needs root cause + reference + consistent targets, keeps before/after, then releases the hold', async () => {
    const inc = await one(
      `SELECT id FROM wa_wallet_incidents WHERE tenant_id=$1 AND status='open'`,
      [T_X],
    );
    const target = {
      available_mr: 64935,
      reserved_mr: 65,
      refund_pending_mr: 0,
      consumed_mr: 0,
    };
    expect(
      await err(`SELECT fn_wa_incident_resolve($1,'oops','REF',$2,$3)`, [
        inc.id,
        ADMIN,
        target,
      ]),
    ).toMatch(/WA_VALIDATION/);
    expect(
      await err(
        `SELECT fn_wa_incident_resolve($1,'manual DB edit outside functions','INC-1',$2,$3)`,
        [inc.id, ADMIN, { ...target, reserved_mr: 0, available_mr: 65000 }],
      ),
    ).toMatch(/WA_INCIDENT_TARGET_INCONSISTENT/);
    const r = (
      await one(
        `SELECT fn_wa_incident_resolve($1,'manual DB edit outside functions','INC-1',$2,$3) r`,
        [inc.id, ADMIN, target],
      )
    ).r;
    expect(r.ok).toBe(true);
    const done = await one(`SELECT * FROM wa_wallet_incidents WHERE id=$1`, [
      inc.id,
    ]);
    expect(done.status).toBe('resolved');
    expect(n(done.before_values.available_mr)).toBe(65712);
    expect(n(done.after_values.available_mr)).toBe(64935);
    expect((await wallet(T_X)).h).toBe(false);
    const fix = await one(
      `SELECT * FROM wa_wallet_ledger WHERE tenant_id=$1 AND kind='integrity_fix'`,
      [T_X],
    );
    expect(n(fix.d_available_mr)).toBe(0); // ledger was right; the wallet row was put back
    await assertAll();
    expect((await reserve(T_X, uid())).ok).toBe(true);
  });
});

// ═════════════════════════════════════════════════════ 8. crash / restart / isolation
describe('8. crash, restart, tenant isolation', () => {
  it('a backend killed mid-transaction applies nothing; the retry applies exactly once', async () => {
    const m = uid();
    const before = await wallet(T_A);
    const c: PoolClient = await pool.connect();
    c.on('error', () => undefined); // the backend is killed on purpose below
    const pid = (await c.query('SELECT pg_backend_pid() p')).rows[0].p;
    await c.query('BEGIN');
    await c.query(`SELECT fn_wa_reserve($1,NULL,$2,'SA','UTILITY','test')`, [
      T_A,
      m,
    ]);
    await pool.query('SELECT pg_terminate_backend($1)', [pid]);
    c.release(true);
    await new Promise((r) => setTimeout(r, 300));
    expect(await wallet(T_A)).toEqual(before);
    expect(
      await one(
        `SELECT count(*)::int c FROM wa_reservations WHERE message_id=$1`,
        [m],
      ),
    ).toEqual({ c: 0 });
    await assertAll();
    expect((await reserve(T_A, m)).ok).toBe(true);
    expect((await reserve(T_A, m)).duplicate).toBe(true);
  });

  it('after a service restart, open reservations and refunds are intact and settle normally', async () => {
    const m = uid();
    await reserve(T_A, m);
    await pool.end();
    pool = new Pool({ connectionString: bdb.dbUrl(DB), max: 40 });
    pool.on('error', () => undefined);
    expect(
      (await one(`SELECT status FROM wa_reservations WHERE message_id=$1`, [m]))
        .status,
    ).toBe('reserved');
    expect(
      (await fin(`SELECT fn_wa_settle($1,'delivered_webhook') r`, [m])).r,
    ).toBe('settled');
  });

  it('RLS: a tenant session sees only its own wallet, ledger and purchases', async () => {
    const c = await pool.connect();
    try {
      await c.query(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='wa_rls_probe')
                     THEN CREATE ROLE wa_rls_probe NOLOGIN; END IF; END $$`);
      await c.query(
        `GRANT SELECT ON wa_wallets, wa_wallet_ledger, wa_purchases, wa_reservations TO wa_rls_probe`,
      );
      await c.query('BEGIN');
      await c.query('SET LOCAL ROLE wa_rls_probe');
      await c.query(`SELECT set_config('app.tenant_id',$1,true)`, [T_A]);
      for (const t of [
        'wa_wallets',
        'wa_wallet_ledger',
        'wa_purchases',
        'wa_reservations',
      ]) {
        const r = await c.query(`SELECT DISTINCT tenant_id FROM ${t}`);
        expect(r.rows.map((x) => x.tenant_id)).toEqual([T_A]);
      }
      await c.query('ROLLBACK');
    } finally {
      c.release();
    }
  });

  it('no function moves money across tenants', async () => {
    const mB = (
      await one(
        `SELECT message_id FROM wa_reservations WHERE tenant_id=$1 LIMIT 1`,
        [T_B],
      )
    ).message_id;
    expect(
      await err(`SELECT fn_wa_reserve($1,NULL,$2,'SA','UTILITY','test')`, [
        T_A,
        mB,
      ]),
    ).toMatch(/WA_FORBIDDEN/);
    const beforeA = await wallet(T_A);
    await fin(`SELECT fn_wa_settle($1,'delivered_webhook')`, [mB]); // settles on B's wallet only
    expect(await wallet(T_A)).toEqual(beforeA);
  });
});

// ═══════════════════════════════════════════════════════════ 9. randomized concurrency
describe('9. property test — thousands of random concurrent operations', () => {
  it('equation, rebuild and non-negativity hold after 3 000 mixed operations', async () => {
    await buy(T_P, 'business');
    await buy(T_P, 'advanced');
    const msgs: string[] = [];
    let rnd = 42;
    const rand = () => {
      rnd = (rnd * 1103515245 + 12345) % 2147483648;
      return rnd / 2147483648;
    };
    const op = async () => {
      const x = rand();
      try {
        if (x < 0.45) {
          const m = uid();
          const r = await one(
            `SELECT fn_wa_reserve($1,NULL,$2,'SA','UTILITY','test') r`,
            [T_P, m],
          );
          if (r.r.ok) msgs.push(m);
        } else if (x < 0.7 && msgs.length) {
          await one(`SELECT fn_wa_settle($1,'delivered_webhook')`, [
            msgs[Math.floor(rand() * msgs.length)],
          ]);
        } else if (x < 0.85 && msgs.length) {
          await one(`SELECT fn_wa_release($1,'random')`, [
            msgs[Math.floor(rand() * msgs.length)],
          ]);
        } else if (x < 0.9 && msgs.length) {
          await one(`SELECT fn_wa_reconcile_credit($1,'R',$2)`, [
            msgs[Math.floor(rand() * msgs.length)],
            ADMIN,
          ]);
        } else if (x < 0.95) {
          await one(`SELECT fn_wa_admin_adjust($1,$2,$3,'random','R',$4,$5)`, [
            T_P,
            rand() < 0.5 ? 'credit' : 'debit',
            1 + Math.floor(rand() * 500),
            ADMIN,
            uid(),
          ]);
        } else {
          await one(
            `SELECT fn_wa_payment_event('mock',$1,(SELECT id FROM wa_purchases WHERE tenant_id=$2 LIMIT 1),'x',1,true)`,
            [uid(), T_P],
          );
        }
      } catch (e) {
        // expected business refusals only
        expect((e as Error).message).toMatch(
          /WA_INSUFFICIENT_BALANCE|WA_INVALID_TRANSITION/,
        );
      }
    };
    for (let batch = 0; batch < 30; batch++) {
      await Promise.all(Array.from({ length: 100 }, op));
    }
    await assertAll();
    const r = (await one(`SELECT fn_wa_wallet_rebuild($1) r`, [T_P])).r;
    expect(r.ok).toBe(true);
    expect(n(r.ledger.rows)).toBeGreaterThan(500);
  }, 240000);
});
