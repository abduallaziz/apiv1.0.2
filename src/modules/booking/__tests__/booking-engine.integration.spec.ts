/**
 * Booking engine (phase 3) — real integration tests on ISOLATED throw-away databases.
 *
 * Each run creates its own databases inside the LOCAL docker Postgres (loopback only, derived from
 * process.env.DATABASE_URL which run-integration.js points at 127.0.0.1): it applies every existing
 * migration, loads legacy-shaped data (test/local-db/booking/legacy-seed.sql), then applies the
 * booking migrations 340–346 on top — exactly the production upgrade path — and exercises them.
 * Nothing here can reach a remote database.
 *
 * Run: node test/local-db/run-integration.js src/modules/booking/__tests__/booking-engine.integration.spec.ts
 */
import * as fs from 'fs';
import * as path from 'path';
import { Client, Pool, PoolClient } from 'pg';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const bdb = require('../../../../test/local-db/booking/booking-db.js');

const ROOT = path.resolve(__dirname, '../../../..');
const DB = `booking_it_${Date.now().toString(36)}`;
const DB_ORDER = `${DB}_order`;
const SEED = fs.readFileSync(
  path.join(ROOT, 'test/local-db/booking/legacy-seed.sql'),
  'utf8',
);

const T_A = 'a0000000-0000-4000-8000-000000000000';
const T_B = 'b0000000-0000-4000-8000-000000000000';
const A1 = 'a0000000-0000-4000-8000-0000000000a1';
const A2 = 'a0000000-0000-4000-8000-0000000000a2';
const B1 = 'b0000000-0000-4000-8000-0000000000b1';
const tbl = (n: number) => `a0000000-0000-4000-8000-0000000000d${n}`;
const C1 = 'b0000000-0000-4000-8000-0000000000c1';
const C2 = 'b0000000-0000-4000-8000-0000000000c2';
const O1 = 'a0000000-0000-4000-8000-0000000000f1';
const R1 = 'a0000000-0000-4000-8000-0000000000e1';
const R2 = 'a0000000-0000-4000-8000-0000000000e2';
const OWNER_A = 'a0000000-0000-4000-8000-000000007100';
const CASHIER_A = 'a0000000-0000-4000-8000-000000007300';

let pool: Pool;
let snapshot: { reservations: number; waitlist: number; orders: number };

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
async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}
const resOf = async (tableId: string) =>
  (
    await one<{ id: string }>(
      'SELECT id FROM booking_resources WHERE table_id = $1 AND deleted_at IS NULL',
      [tableId],
    )
  ).id;
const tableStatus = async (tableId: string) =>
  (
    await one<{ status: string }>('SELECT status FROM tables WHERE id = $1', [
      tableId,
    ])
  ).status;
const iso = (minsFromNow: number) =>
  new Date(Date.now() + minsFromNow * 60000).toISOString();

function adminUrlFromEnv(): string {
  const raw = process.env.DATABASE_URL || bdb.ADMIN_URL;
  const u = new URL(raw);
  u.pathname = '/postgres';
  return u.toString();
}

beforeAll(async () => {
  process.env.BOOKING_TEST_ADMIN_URL = adminUrlFromEnv();
  bdb.assertLoopback(process.env.BOOKING_TEST_ADMIN_URL);
  const c: Client = await bdb.createDb(DB);
  const all = bdb.allMigrations();
  await bdb.applyFiles(
    c,
    all.filter((m: any) => !bdb.BOOKING_RE.test(m.f)),
  );
  await c.query(SEED);
  snapshot = (
    await c.query(`SELECT (SELECT count(*) FROM table_reservations)::int reservations,
                          (SELECT count(*) FROM waitlist_entries)::int waitlist,
                          (SELECT count(*) FROM orders)::int orders`)
  ).rows[0];
  await bdb.applyFiles(
    c,
    all.filter((m: any) => bdb.BOOKING_RE.test(m.f)),
  );
  await c.end();
  pool = new Pool({ connectionString: bdb.dbUrl(DB), max: 30 });
}, 180000);

afterAll(async () => {
  await pool?.end();
  await bdb.dropDb(DB);
  await bdb.dropDb(DB_ORDER);
}, 60000);

// ───────────────────────────────────────────── 1. migration on legacy data
describe('migration 340–346 on legacy data', () => {
  it('keeps every historical row and original value (no loss)', async () => {
    const now =
      await one(`SELECT (SELECT count(*) FROM table_reservations)::int reservations,
                                  (SELECT count(*) FROM waitlist_entries)::int waitlist,
                                  (SELECT count(*) FROM orders)::int orders`);
    expect(now).toEqual(snapshot);
    const hist = await q(
      `SELECT status FROM table_reservations WHERE customer_name LIKE '%history' ORDER BY status`,
    );
    expect(hist.map((r) => r.status)).toEqual([
      'cancelled',
      'no_show',
      'seated',
    ]);
  });

  it('creates exactly one resource per live table, none for the deleted one, with the tenant activity', async () => {
    const rows = await q(
      `SELECT t.name, r.activity_code, r.type_code FROM booking_resources r JOIN tables t ON t.id = r.table_id ORDER BY t.name`,
    );
    expect(rows.map((r) => r.name)).toEqual([
      'C1',
      'C2',
      'T1',
      'T2',
      'T3',
      'T4',
      'T5',
      'T7',
    ]);
    expect(rows.find((r) => r.name === 'C1')!.activity_code).toBe('cafe');
    expect(rows.find((r) => r.name === 'T1')!.activity_code).toBe('restaurant');
  });

  it('fills the new reservation / waitlist columns from legacy data', async () => {
    const r = await one(
      `SELECT branch_id, start_at = reservation_time ok, end_at - start_at dur, legacy FROM table_reservations WHERE id = $1`,
      [R1],
    );
    expect(r.branch_id).toBe(A1);
    expect(r.ok).toBe(true);
    expect(r.dur.hours ?? 0).toBe(1);
    expect(r.legacy).toBe(true);
    const w = await q(
      `SELECT number FROM waitlist_entries WHERE tenant_id = $1 AND status = 'waiting' ORDER BY queue_key`,
      [T_A],
    );
    expect(w.map((x) => x.number)).toEqual([1, 2]);
  });

  it('leaves every tenant non-activated, legacy release on, guard in warn mode', async () => {
    const f = await q(
      `SELECT booking_engine_enabled, engine_activated_at, legacy_release_on_checkout, guard_mode FROM booking_tenant_flags WHERE tenant_id IN ($1,$2)`,
      [T_A, T_B],
    );
    expect(f).toHaveLength(2);
    for (const x of f) {
      expect(x).toMatchObject({
        booking_engine_enabled: false,
        engine_activated_at: null,
        legacy_release_on_checkout: true,
        guard_mode: 'warn',
      });
    }
  });

  it('is idempotent: re-applying 340–346 changes nothing', async () => {
    const before = await one(
      `SELECT (SELECT count(*) FROM booking_resources)::int r, (SELECT count(*) FROM booking_settings)::int s`,
    );
    const c = new Client({ connectionString: bdb.dbUrl(DB) });
    await c.connect();
    await bdb.applyFiles(
      c,
      bdb.allMigrations().filter((m: any) => bdb.BOOKING_RE.test(m.f)),
    );
    await c.end();
    const after = await one(
      `SELECT (SELECT count(*) FROM booking_resources)::int r, (SELECT count(*) FROM booking_settings)::int s`,
    );
    expect(after).toEqual(before);
  });
});

// ───────────────────────────────────────────── 2. stage B/C: legacy behaviour unchanged
describe('non-activated tenant keeps the legacy behaviour byte-for-byte', () => {
  it('open (fn_open_dine_in_table) + pay (072) frees the table on payment, no engine session', async () => {
    const [o] = await q(`SELECT * FROM fn_open_dine_in_table($1,$2,$3,$4)`, [
      T_B,
      C2,
      B1,
      null,
    ]);
    expect(await tableStatus(C2)).toBe('occupied');
    await q(`SELECT * FROM fn_checkout_dine_in_table($1,$2,$3,'cash',NULL)`, [
      T_B,
      o.id,
      C2,
    ]);
    expect(await tableStatus(C2)).toBe('available');
    expect(
      (
        await one(
          `SELECT count(*)::int n FROM booking_sessions WHERE tenant_id = $1`,
          [T_B],
        )
      ).n,
    ).toBe(0);
  });

  it('a direct legacy reservation insert still works in warn mode and is logged as guard.bypass', async () => {
    await q(
      `INSERT INTO table_reservations (tenant_id, table_id, customer_name, reservation_time) VALUES ($1,$2,'legacy write', now() + interval '2 days')`,
      [T_B, C2],
    );
    const e = await one(
      `SELECT count(*)::int n FROM booking_events WHERE tenant_id = $1 AND action = 'guard.bypass'`,
      [T_B],
    );
    expect(e.n).toBeGreaterThanOrEqual(1);
  });
});

// ───────────────────────────────────────────── 3. activation (stage D)
describe('activation of tenant A', () => {
  let report: any;
  beforeAll(async () => {
    report = (
      await one(`SELECT fn_booking_engine_activate($1, $2) r`, [T_A, OWNER_A])
    ).r;
  });

  it('builds occupancy from legacy state and logs conflicts without deleting', async () => {
    expect(report.backfill).toMatchObject({
      sessions: 1,
      sessions_without_order: 1,
      cleaning: 1,
      booked: 2,
      conflicts: 1,
    });
    expect(report.health).toEqual([]);
    const s = await one(
      `SELECT order_id, status FROM booking_sessions WHERE order_id = $1`,
      [O1],
    );
    expect(s.status).toBe('active');
    const conflict = await one(
      `SELECT entity_id FROM booking_events WHERE tenant_id = $1 AND action = 'migration.conflict'`,
      [T_A],
    );
    expect(conflict.entity_id).toBe(R2);
    expect(
      (await one(`SELECT status FROM table_reservations WHERE id = $1`, [R2]))
        .status,
    ).toBe('confirmed');
  });

  it('is permanent: release-on-checkout cannot be re-enabled and activation cannot be cleared', async () => {
    expect(
      await err(
        `UPDATE booking_tenant_flags SET legacy_release_on_checkout = true WHERE tenant_id = $1`,
        [T_A],
      ),
    ).toMatch(/BOOKING_ACTIVATION_PERMANENT/);
    expect(
      await err(
        `UPDATE booking_tenant_flags SET engine_activated_at = NULL WHERE tenant_id = $1`,
        [T_A],
      ),
    ).toMatch(/BOOKING_ACTIVATION_PERMANENT/);
  });
});

// ───────────────────────────────────────────── 4. payment is separate from releasing the table
describe('activated tenant: payment never frees the table', () => {
  it('072 checkout (frees then completes) keeps the table occupied and the session active', async () => {
    await q(`SELECT * FROM fn_checkout_dine_in_table($1,$2,$3,'cash',NULL)`, [
      T_A,
      O1,
      tbl(1),
    ]);
    expect(
      (await one(`SELECT status FROM orders WHERE id = $1`, [O1])).status,
    ).toBe('completed');
    expect(await tableStatus(tbl(1))).toBe('occupied');
    expect(
      (
        await one(`SELECT status FROM booking_sessions WHERE order_id = $1`, [
          O1,
        ])
      ).status,
    ).toBe('active');
  });

  it('259 checkout v2 (completes then frees) keeps the table occupied too', async () => {
    const [o] = await q(`SELECT * FROM fn_open_dine_in_table($1,$2,$3,$4)`, [
      T_A,
      tbl(5),
      A1,
      CASHIER_A,
    ]);
    const s = await one(
      `SELECT id, source FROM booking_sessions WHERE order_id = $1`,
      [o.id],
    );
    expect(s.source).toBe('legacy');
    await q(
      `SELECT * FROM fn_checkout_dine_in_table_v2($1,$2,$3,'cash',NULL,NULL,NULL,NULL)`,
      [T_A, o.id, tbl(5)],
    );
    expect(await tableStatus(tbl(5))).toBe('occupied');
  });

  it('ending the session (customer left) moves the table to cleaning, then the tick frees it', async () => {
    const s = await one(
      `SELECT s.id FROM booking_sessions s JOIN orders o ON o.id = s.order_id WHERE o.table_id = $1 AND s.status = 'active'`,
      [tbl(5)],
    );
    await q(`SELECT fn_booking_end_session($1,$2,$3,false)`, [
      T_A,
      s.id,
      CASHIER_A,
    ]);
    expect(await tableStatus(tbl(5))).toBe('cleaning');
    await tx(async (c) => {
      await c.query(`SELECT fn_booking__engine_on()`);
      await c.query(
        `UPDATE booking_assignments SET period = tstzrange(now() - interval '10 minutes', now() - interval '1 minute') WHERE resource_id = $1 AND kind = 'cleaning' AND released_at IS NULL`,
        [await resOf(tbl(5))],
      );
    });
    const t = (await one(`SELECT fn_booking_tick($1) r`, [T_A])).r;
    expect(t.cleaning_done).toBeGreaterThanOrEqual(1);
    expect(await tableStatus(tbl(5))).toBe('available');
  });

  it('a legacy release (UPDATE tables -> available, no payment) = customer left: session ends + cleaning', async () => {
    const s = await one(`SELECT id FROM booking_sessions WHERE order_id = $1`, [
      O1,
    ]);
    await q(`UPDATE tables SET status = 'available' WHERE id = $1`, [tbl(1)]);
    expect(
      (await one(`SELECT status FROM booking_sessions WHERE id = $1`, [s.id]))
        .status,
    ).toBe('ended');
    expect(await tableStatus(tbl(1))).toBe('cleaning');
  });

  it('ending a session whose bill is still open is refused without force', async () => {
    await q(`SELECT fn_booking_finish_cleaning($1,$2,$3)`, [
      T_A,
      await resOf(tbl(1)),
      CASHIER_A,
    ]);
    const [o] = await q(`SELECT * FROM fn_open_dine_in_table($1,$2,$3,$4)`, [
      T_A,
      tbl(1),
      A1,
      CASHIER_A,
    ]);
    const s = await one(`SELECT id FROM booking_sessions WHERE order_id = $1`, [
      o.id,
    ]);
    expect(
      await err(`SELECT fn_booking_end_session($1,$2,$3,false)`, [
        T_A,
        s.id,
        CASHIER_A,
      ]),
    ).toMatch(/SESSION_HAS_OPEN_ORDER/);
  });
});

// ───────────────────────────────────────────── 5. overlap + concurrency
describe('no double booking (DB-enforced) and concurrency', () => {
  const T4 = tbl(4);
  async function book(
    rid: string,
    start: string,
    end: string,
    key: string | null = null,
  ) {
    return pool.query(
      `SELECT * FROM fn_booking_reservation_create($1,$2,'restaurant',ARRAY[$3]::uuid[],'x',NULL,2,$4,$5,NULL,NULL,$6)`,
      [T_A, A1, rid, start, end, key],
    );
  }

  it('overlapping future periods are rejected; touching periods are allowed (half-open)', async () => {
    const r = await resOf(T4);
    await book(r, iso(24 * 60), iso(25 * 60));
    await expect(book(r, iso(24 * 60 + 30), iso(25 * 60 + 30))).rejects.toThrow(
      /BOOKING_CONFLICT/,
    );
    await expect(book(r, iso(25 * 60), iso(26 * 60))).resolves.toBeDefined();
  });

  it('a reservation over a running session or a cleaning window is rejected', async () => {
    const busy = await resOf(tbl(1)); // has an active session (open bill) from the previous block
    await expect(book(busy, iso(5), iso(60))).rejects.toThrow(
      /BOOKING_CONFLICT/,
    );
    const t3 = await resOf(tbl(3)); // cleaning from migration
    await expect(book(t3, iso(0.1), iso(30))).rejects.toThrow(
      /BOOKING_CONFLICT/,
    );
  });

  it('20 parallel requests for the same slot: exactly one succeeds', async () => {
    const r = await resOf(T4);
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () => book(r, iso(48 * 60), iso(49 * 60))),
    );
    expect(results.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    for (const x of results.filter((x) => x.status === 'rejected')) {
      expect(String(x.reason.message)).toMatch(/BOOKING_CONFLICT/);
    }
  });

  it('two devices seating on the same free table at once: one wins', async () => {
    const r = await resOf(tbl(7));
    const go = () =>
      pool.query(
        `SELECT fn_booking_start_session($1,$2,'restaurant',ARRAY[$3]::uuid[],2,NULL,NULL,NULL)`,
        [T_A, A2, r],
      );
    const res = await Promise.allSettled([go(), go(), go()]);
    expect(res.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
  });

  it('same request_key twice -> one reservation (idempotent), even in parallel', async () => {
    const r = await resOf(T4);
    const key = `k-${Date.now()}`;
    const [a, b] = await Promise.all([
      book(r, iso(72 * 60), iso(73 * 60), key),
      book(r, iso(72 * 60), iso(73 * 60), key),
    ]);
    expect(a.rows[0].id).toBe(b.rows[0].id);
    expect(
      (
        await one(
          `SELECT count(*)::int n FROM table_reservations WHERE start_at = $1`,
          [a.rows[0].start_at],
        )
      ).n,
    ).toBe(1);
  });

  it('stale version is rejected', async () => {
    const r = await resOf(T4);
    const created = (await book(r, iso(96 * 60), iso(97 * 60))).rows[0];
    await q(
      `SELECT * FROM fn_booking_reservation_edit($1,$2,$3,NULL,'renamed',NULL,NULL,NULL,NULL,NULL,NULL)`,
      [T_A, created.id, created.version],
    );
    expect(
      await err(
        `SELECT * FROM fn_booking_reservation_edit($1,$2,$3,NULL,'again',NULL,NULL,NULL,NULL,NULL,NULL)`,
        [T_A, created.id, created.version],
      ),
    ).toMatch(/STALE_VERSION/);
  });

  it('cancel racing check-in: exactly one outcome, consistent state', async () => {
    const r = await resOf(T4);
    const created = (await book(r, iso(1), iso(61))).rows[0];
    const res = await Promise.allSettled([
      pool.query(`SELECT * FROM fn_booking_reservation_cancel($1,$2,NULL)`, [
        T_A,
        created.id,
      ]),
      pool.query(`SELECT * FROM fn_booking_reservation_check_in($1,$2,NULL)`, [
        T_A,
        created.id,
      ]),
    ]);
    expect(res.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    const final = await one(
      `SELECT status FROM table_reservations WHERE id = $1`,
      [created.id],
    );
    const live = await one(
      `SELECT count(*)::int n FROM booking_assignments WHERE reservation_id = $1 AND released_at IS NULL`,
      [created.id],
    );
    if (final.status === 'cancelled') expect(live.n).toBe(0);
    else expect(final.status).toBe('seated');
  });
});

// ───────────────────────────────────────────── 6. multi-resource atomicity + activity rules
describe('multi-resource services and activity restrictions', () => {
  let bay: string, bay2: string, tech: string;
  beforeAll(async () => {
    await tx(async (c) => {
      const mk = async (type: string, name: string) =>
        (
          await c.query(
            `INSERT INTO booking_resources (tenant_id, branch_id, activity_code, type_code, name) VALUES ($1,$2,'workshop',$3,$4) RETURNING id`,
            [T_A, A1, type, name],
          )
        ).rows[0].id;
      bay = await mk('bay', 'Bay 1');
      bay2 = await mk('bay', 'Bay 2');
      tech = await mk('technician', 'Tech 1');
    });
  });

  it('bay free + technician busy -> nothing is assigned (atomic)', async () => {
    await q(
      `SELECT fn_booking_start_session($1,$2,'workshop',ARRAY[$3]::uuid[],1,NULL,NULL,NULL)`,
      [T_A, A1, tech],
    );
    await expect(
      pool.query(
        `SELECT fn_booking_start_session($1,$2,'workshop',ARRAY[$3,$4]::uuid[],1,NULL,NULL,NULL)`,
        [T_A, A1, bay, tech],
      ),
    ).rejects.toThrow(/BOOKING_CONFLICT/);
    expect(
      (
        await one(
          `SELECT count(*)::int n FROM booking_assignments WHERE resource_id = $1 AND released_at IS NULL`,
          [bay],
        )
      ).n,
    ).toBe(0);
  });

  it('opposite lock orders in parallel never deadlock', async () => {
    const r1 = bay2,
      r2 = bay;
    const run = (ids: string[]) =>
      pool
        .query(`SELECT fn_booking__assign_pair_test($1,$2,$3::uuid[])`, [
          T_A,
          A1,
          ids,
        ])
        .catch((e) => e);
    await q(`CREATE OR REPLACE FUNCTION fn_booking__assign_pair_test(p_t uuid, p_b uuid, p_ids uuid[]) RETURNS void LANGUAGE plpgsql AS $f$
              DECLARE r booking_resources; BEGIN
                PERFORM fn_booking__engine_on();
                FOR r IN SELECT * FROM fn_booking__lock_resources(p_t, p_b, 'workshop', p_ids) LOOP
                  PERFORM pg_sleep(0.05);
                  PERFORM fn_booking__assign(p_t, p_b, r.id, 'booked', tstzrange(now() + interval '300 hours', now() + interval '301 hours'), NULL, NULL, NULL);
                END LOOP; END $f$`);
    const out = await Promise.all([
      run([r1, r2]),
      run([r2, r1]),
      run([r1, r2]),
      run([r2, r1]),
    ]);
    for (const o of out)
      if (o instanceof Error) expect(o.message).not.toMatch(/deadlock/i);
    await q(`DROP FUNCTION fn_booking__assign_pair_test(uuid, uuid, uuid[])`);
  });

  it('a lane cannot be created for a restaurant (FK-enforced allowed types)', async () => {
    expect(
      await err(
        `INSERT INTO booking_resources (tenant_id, branch_id, activity_code, type_code, name) VALUES ($1,$2,'restaurant','lane','L1')`,
        [T_A, A1],
      ),
    ).toMatch(/foreign key/);
  });

  it('a car-wash service cannot require a table', async () => {
    const s = await one(
      `INSERT INTO booking_services (tenant_id, activity_code, name) VALUES ($1,'car_wash','Wash') RETURNING id`,
      [T_A],
    );
    expect(
      await err(
        `INSERT INTO booking_service_resource_types (service_id, activity_code, type_code) VALUES ($1,'car_wash','table')`,
        [s.id],
      ),
    ).toMatch(/foreign key/);
  });

  it('wrong activity / wrong branch / other tenant are refused', async () => {
    const t5 = await resOf(tbl(5));
    expect(
      await err(
        `SELECT fn_booking_start_session($1,$2,'workshop',ARRAY[$3]::uuid[],1,NULL,NULL,NULL)`,
        [T_A, A1, t5],
      ),
    ).toMatch(/RESOURCE_WRONG_ACTIVITY/);
    expect(
      await err(
        `SELECT fn_booking_start_session($1,$2,'restaurant',ARRAY[$3]::uuid[],1,NULL,NULL,NULL)`,
        [T_A, A2, t5],
      ),
    ).toMatch(/WRONG_BRANCH/);
    expect(
      await err(
        `SELECT fn_booking_start_session($1,$2,'restaurant',ARRAY[$3]::uuid[],1,NULL,NULL,NULL)`,
        [T_B, B1, t5],
      ),
    ).toMatch(/RESOURCE_NOT_FOUND/);
  });
});

// ───────────────────────────────────────────── 7. settings, no-show, waitlist
describe('settings (tenant + branch override), no-show and waitlist', () => {
  it('default no-show is 10 minutes; branch overrides tenant; NULL inherits', async () => {
    expect(
      (
        await one(
          `SELECT no_show_minutes n FROM fn_booking_effective_settings($1,$2)`,
          [T_A, A1],
        )
      ).n,
    ).toBe(10);
    await q(
      `UPDATE booking_settings SET no_show_minutes = 15 WHERE tenant_id = $1 AND branch_id IS NULL`,
      [T_A],
    );
    await q(
      `INSERT INTO booking_settings (tenant_id, branch_id, no_show_minutes) VALUES ($1,$2,7)`,
      [T_A, A2],
    );
    expect(
      (
        await one(
          `SELECT no_show_minutes n FROM fn_booking_effective_settings($1,$2)`,
          [T_A, A1],
        )
      ).n,
    ).toBe(15);
    expect(
      (
        await one(
          `SELECT no_show_minutes n FROM fn_booking_effective_settings($1,$2)`,
          [T_A, A2],
        )
      ).n,
    ).toBe(7);
    expect(
      (
        await one(
          `SELECT no_show_minutes n FROM fn_booking_effective_settings($1,$2)`,
          [T_B, B1],
        )
      ).n,
    ).toBe(10);
  });

  it('tick marks a late reservation no_show by its own branch setting; accepting it needs the override', async () => {
    const r = await resOf(tbl(7));
    await q(
      `SELECT fn_booking_end_session($1, s.id, NULL, true) FROM booking_sessions s
              JOIN booking_assignments a ON a.session_id = s.id WHERE a.resource_id = $2 AND s.status = 'active'`,
      [T_A, r],
    );
    await q(`SELECT fn_booking_finish_cleaning($1,$2,NULL)`, [T_A, r]);
    const late = (
      await pool.query(
        `SELECT * FROM fn_booking_reservation_create($1,$2,'restaurant',ARRAY[$3]::uuid[],'late',NULL,2,$4,$5,NULL,NULL,NULL)`,
        [T_A, A2, r, iso(-8), iso(40)],
      )
    ).rows[0];
    await q(`SELECT fn_booking_tick($1)`, [T_A]); // 8 min late > 7 (A2 override)
    expect(
      (
        await one(`SELECT status FROM table_reservations WHERE id = $1`, [
          late.id,
        ])
      ).status,
    ).toBe('no_show');
    expect(
      await err(
        `SELECT * FROM fn_booking_reservation_check_in($1,$2,NULL,false)`,
        [T_A, late.id],
      ),
    ).toMatch(/NO_SHOW_OVERRIDE_REQUIRED/);
    const ok = await one(
      `SELECT * FROM fn_booking_reservation_check_in($1,$2,$3,true)`,
      [T_A, late.id, OWNER_A],
    );
    expect(ok.status).toBe('seated');
    expect(ok.late_accepted_by).toBe(OWNER_A);
  });

  it('waitlist: numbers per branch/day, call deadline -> no_show, assign is atomic', async () => {
    const w = await one(
      `SELECT * FROM fn_booking_waitlist_add($1,$2,'restaurant','new guest',NULL,2,'كنب',NULL,NULL,NULL)`,
      [T_A, A1],
    );
    expect(w.number).toBe(3); // A1 today: legacy #1, #2 (older history is another day) -> next is 3
    await q(`SELECT * FROM fn_booking_waitlist_call($1,$2,NULL)`, [T_A, w.id]);
    await tx(async (c) => {
      await c.query(`SELECT fn_booking__engine_on()`);
      await c.query(
        `UPDATE waitlist_entries SET call_deadline = now() - interval '1 second' WHERE id = $1`,
        [w.id],
      );
    });
    await q(`SELECT fn_booking_tick($1)`, [T_A]);
    expect(
      (await one(`SELECT status FROM waitlist_entries WHERE id = $1`, [w.id]))
        .status,
    ).toBe('no_show');
    const busy = await resOf(tbl(1));
    await expect(
      pool.query(
        `SELECT * FROM fn_booking_waitlist_assign($1,$2,ARRAY[$3]::uuid[],NULL,true)`,
        [T_A, w.id, busy],
      ),
    ).rejects.toThrow(/BOOKING_CONFLICT/);
    expect(
      (await one(`SELECT status FROM waitlist_entries WHERE id = $1`, [w.id]))
        .status,
    ).toBe('no_show'); // unchanged
  });
});

// ───────────────────────────────────────────── 8. permissions migration
describe('permissions (no sensitive auto-grant from tables.manage)', () => {
  const has = async (role: string, key: string) =>
    !!(await one(
      `SELECT 1 x FROM role_permissions WHERE role = $1 AND permission_key = $2 AND is_granted`,
      [role, key],
    ));

  it('cashier: view/operate/cancel yes; override/reorder/resources/settings/all-branches no', async () => {
    for (const k of ['booking.view', 'booking.operate', 'booking.cancel'])
      expect(await has('cashier', k)).toBe(true);
    for (const k of [
      'booking.override_no_show',
      'booking.reorder',
      'booking.resources.manage',
      'booking.settings',
      'booking.settings.branch',
      'branches.access_all',
    ])
      expect(await has('cashier', k)).toBe(false);
  });

  it('manager: sensitive ops + branch settings only; owner: tenant settings', async () => {
    expect(await has('manager', 'booking.override_no_show')).toBe(true);
    expect(await has('manager', 'booking.settings.branch')).toBe(true);
    expect(await has('manager', 'booking.settings')).toBe(false);
    expect(await has('owner', 'booking.settings')).toBe(true);
    expect(await has('worker', 'booking.view')).toBe(false);
  });

  it('custom role and user override holding tables.manage get view+operate only', async () => {
    const keys = (
      await q(
        `SELECT permission_key FROM tenant_role_permissions WHERE role_id = 'a0000000-0000-4000-8000-000000006601' ORDER BY 1`,
      )
    ).map((r) => r.permission_key);
    expect(keys).toEqual(['booking.operate', 'booking.view', 'tables.manage']);
    const ukeys = (
      await q(
        `SELECT permission_key FROM user_permissions_override WHERE user_id = 'a0000000-0000-4000-8000-000000007400' ORDER BY 1`,
      )
    ).map((r) => r.permission_key);
    expect(ukeys).toEqual(['booking.operate', 'booking.view', 'tables.manage']);
  });

  it('tables.manage grants themselves are untouched', async () => {
    expect(
      (
        await one(
          `SELECT count(*)::int n FROM role_permissions WHERE permission_key = 'tables.manage'`,
        )
      ).n,
    ).toBe(4);
  });
});

// ───────────────────────────────────────────── 9. tenant / branch isolation (RLS as the browser sees it)
describe('isolation: realtime RLS deny-by-default, tenant and branch scoped', () => {
  async function seenAs(claims: object | null): Promise<string[]> {
    return tx(async (c) => {
      await c.query(`SELECT set_config('request.jwt.claims', $1, true)`, [
        claims ? JSON.stringify(claims) : '',
      ]);
      await c.query(`SET LOCAL ROLE anon`);
      const r = await c.query(
        `SELECT DISTINCT branch_id FROM table_reservations ORDER BY 1`,
      );
      return r.rows.map((x: any) => x.branch_id);
    });
  }

  it('branch_ids=[A1] sees only A1', async () => {
    expect(
      await seenAs({ app_metadata: { tenant_id: T_A, branch_ids: [A1] } }),
    ).toEqual([A1]);
  });
  it('empty or missing branch_ids sees nothing (not everything)', async () => {
    expect(
      await seenAs({ app_metadata: { tenant_id: T_A, branch_ids: [] } }),
    ).toEqual([]);
    expect(await seenAs({ app_metadata: { tenant_id: T_A } })).toEqual([]);
    expect(await seenAs(null)).toEqual([]);
  });
  it('all_branches=true sees all branches of its own tenant only', async () => {
    expect(
      await seenAs({ app_metadata: { tenant_id: T_A, all_branches: true } }),
    ).toEqual([A1, A2].sort());
    expect(
      await seenAs({ app_metadata: { tenant_id: T_B, all_branches: true } }),
    ).toEqual([B1]);
  });
  it('a forged branch id from another tenant gives nothing', async () => {
    expect(
      await seenAs({ app_metadata: { tenant_id: T_B, branch_ids: [A1] } }),
    ).toEqual([]);
  });
  it('anon cannot call engine functions', async () => {
    const m = await tx(async (c) => {
      await c.query(`SET LOCAL ROLE anon`);
      return c.query(`SELECT fn_booking_tick($1)`, [T_A]).then(
        () => 'ok',
        (e) => e.message,
      );
    }).catch((e) => e.message);
    expect(m).toMatch(/permission denied/);
  });
  it('tick of tenant B touches nothing of tenant A', async () => {
    const before = await one(
      `SELECT count(*)::int n FROM booking_events WHERE tenant_id = $1`,
      [T_A],
    );
    await q(`SELECT fn_booking_tick($1)`, [T_B]);
    const after = await one(
      `SELECT count(*)::int n FROM booking_events WHERE tenant_id = $1`,
      [T_A],
    );
    expect(after.n).toBe(before.n);
  });
});

// ───────────────────────────────────────────── 10. safe rollback (§9.1)
describe('rollback to fallback mode keeps the new table logic and all data', () => {
  it('healthy -> rollback ok; payment still never frees; sessions/reservations/assignments kept', async () => {
    const counts = () =>
      one(
        `SELECT (SELECT count(*) FROM booking_sessions WHERE tenant_id = $1)::int s,
                                     (SELECT count(*) FROM table_reservations WHERE tenant_id = $1)::int r,
                                     (SELECT count(*) FROM booking_assignments WHERE tenant_id = $1 AND released_at IS NULL)::int a`,
        [T_A],
      );
    await q(`SELECT fn_booking_engine_reconcile($1)`, [T_A]);
    const before = await counts();
    const rb = (
      await one(`SELECT fn_booking_engine_rollback($1,$2) r`, [T_A, OWNER_A])
    ).r;
    expect(rb).toMatchObject({ ok: true, mode: 'fallback' });
    expect(await counts()).toEqual(before);
    const f = await one(
      `SELECT booking_engine_enabled, engine_activated_at, legacy_release_on_checkout FROM booking_tenant_flags WHERE tenant_id = $1`,
      [T_A],
    );
    expect(f.booking_engine_enabled).toBe(false);
    expect(f.engine_activated_at).not.toBeNull();
    expect(f.legacy_release_on_checkout).toBe(false);
    // pay on the still-open bill of T1: table stays occupied in fallback mode
    const o = await one(
      `SELECT id FROM orders WHERE table_id = $1 AND status = 'pending'`,
      [tbl(1)],
    );
    await q(`SELECT * FROM fn_checkout_dine_in_table($1,$2,$3,'cash',NULL)`, [
      T_A,
      o.id,
      tbl(1),
    ]);
    expect(await tableStatus(tbl(1))).toBe('occupied');
  });

  it('unhealthy state -> rollback refused (not executed); reconcile restores safely; then rollback works', async () => {
    await q(`SELECT fn_booking_engine_activate($1)`, [T_A]); // re-enable
    await tx(async (c) => {
      await c.query(`SELECT fn_booking__engine_on()`);
      // corrupt: a session ended behind the engine's back while its table assignment stays live
      await c.query(
        `UPDATE booking_sessions SET status = 'ended', ended_at = now()
                      WHERE id = (SELECT s.id FROM booking_sessions s JOIN booking_assignments a ON a.session_id = s.id
                                   WHERE s.tenant_id = $1 AND s.status = 'active' AND a.released_at IS NULL LIMIT 1)`,
        [T_A],
      );
    });
    const refused = (
      await one(`SELECT fn_booking_engine_rollback($1) r`, [T_A])
    ).r;
    expect(refused.ok).toBe(false);
    expect(refused.issues.length).toBeGreaterThan(0);
    expect(
      (
        await one(
          `SELECT booking_engine_enabled e FROM booking_tenant_flags WHERE tenant_id = $1`,
          [T_A],
        )
      ).e,
    ).toBe(true);
    const rec = (await one(`SELECT fn_booking_engine_reconcile($1) r`, [T_A]))
      .r;
    expect(rec.after).toEqual([]);
    expect(
      (await one(`SELECT fn_booking_engine_rollback($1) r`, [T_A])).r.ok,
    ).toBe(true);
  });
});

// ───────────────────────────────────────────── 11. guard enforce + history
describe('guard enforce mode and history protection', () => {
  it('enforce rejects direct writes; the engine path still works', async () => {
    await q(
      `UPDATE booking_tenant_flags SET guard_mode = 'enforce' WHERE tenant_id = $1`,
      [T_B],
    );
    expect(
      await err(
        `INSERT INTO table_reservations (tenant_id, table_id, customer_name, reservation_time) VALUES ($1,$2,'direct', now() + interval '5 days')`,
        [T_B, C2],
      ),
    ).toMatch(/BOOKING_GUARD/);
    expect(
      await err(`DELETE FROM waitlist_entries WHERE tenant_id = $1`, [T_B]),
    ).toMatch(/BOOKING_GUARD/);
    await expect(
      pool.query(
        `SELECT * FROM fn_booking_waitlist_add($1,$2,'cafe','via engine',NULL,2,NULL,NULL,NULL,NULL)`,
        [T_B, B1],
      ),
    ).resolves.toBeDefined();
  });

  it('deleting a reservation through the engine is a soft delete (row kept)', async () => {
    const r = await resOf(tbl(4));
    const created = (
      await pool.query(
        `SELECT * FROM fn_booking_reservation_create($1,$2,'restaurant',ARRAY[$3]::uuid[],'del',NULL,2,$4,$5,NULL,NULL,NULL)`,
        [T_A, A1, r, iso(500 * 60), iso(501 * 60)],
      )
    ).rows[0];
    await q(`SELECT * FROM fn_booking_reservation_cancel($1,$2,NULL,true)`, [
      T_A,
      created.id,
    ]);
    const row = await one(
      `SELECT status, deleted_at FROM table_reservations WHERE id = $1`,
      [created.id],
    );
    expect(row.status).toBe('cancelled');
    expect(row.deleted_at).not.toBeNull();
  });

  it('booking_events is append-only', async () => {
    expect(await err(`DELETE FROM booking_events`)).toMatch(/APPEND_ONLY/);
  });
});

// ───────────────────────────────────────────── 12. migration order vs 320–323 (other session)
describe('independence from 320–323', () => {
  it('340–346 apply before 320–323 and 320–323 apply after them', async () => {
    const c: Client = await bdb.createDb(DB_ORDER);
    const all = bdb.allMigrations();
    await bdb.applyFiles(
      c,
      all.filter((m: any) => !bdb.WASH_RE.test(m.f)),
    );
    await bdb.applyFiles(
      c,
      all.filter((m: any) => bdb.WASH_RE.test(m.f)),
    );
    const n = (
      await c.query(
        `SELECT count(*)::int n FROM schema_migrations WHERE filename ~ '^(32[0-3]|34[0-6])_'`,
      )
    ).rows[0].n;
    await c.end();
    expect(n).toBe(11);
  }, 180000);
});
