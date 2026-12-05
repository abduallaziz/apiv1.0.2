/**
 * Old API compatibility through the REAL service classes + a real PostgREST, on an ISOLATED DB.
 * Starts a second local PostgREST (docker container, or the native binary when POSTGREST_BIN is set; loopback port 54341) pointed at a throw-away database
 * with legacy data + migrations 340–346, then drives ReservationsService / WaitlistService exactly as
 * the controllers do. Tenant B (not activated) must behave byte-for-byte as before; tenant A
 * (activated) must keep the same request/response contract while the engine enforces the rules.
 *
 * Run: node test/local-db/run-integration.js src/modules/booking/__tests__/booking-api-compat.integration.spec.ts
 */
import * as fs from 'fs';
import * as path from 'path';
import { ChildProcess, execSync, spawn } from 'child_process';
import { Client, Pool } from 'pg';
import { createClient } from '@supabase/supabase-js';
import { ConflictException } from '@nestjs/common';
import { TenantContext } from '../../../core/tenant/tenant-context';
import { ReservationsService } from '../../tables/reservations.service';
import { ReservationsRepository } from '../../tables/repositories/reservations.repository';
import { WaitlistService } from '../../tables/waitlist.service';
import { WaitlistRepository } from '../../tables/repositories/waitlist.repository';
import { TablesRepository } from '../../tables/repositories/tables.repository';
import { BookingEngineRepository } from '../booking-engine.repository';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const bdb = require('../../../../test/local-db/booking/booking-db.js');

const ROOT = path.resolve(__dirname, '../../../..');
const DB = 'booking_api_it';
const REST_PORT = Number(process.env.BOOKING_REST_PORT || 54341);
const REST_URL = `http://127.0.0.1:${REST_PORT}`;
const CONTAINER = 'sefay-booking-api-it-rest';
// Docker-free option: POSTGREST_BIN=<path to postgrest(.exe)> runs the native binary against the
// local Postgres instead of `docker run` (the default stays Docker, unchanged).
const PGRST_BIN = process.env.POSTGREST_BIN;
const PGRST_JWT = 'local-test-only-jwt-secret-0123456789abcdef';
let pgrstProc: ChildProcess | null = null;

const T_A = 'a0000000-0000-4000-8000-000000000000';
const T_B = 'b0000000-0000-4000-8000-000000000000';
const A1 = 'a0000000-0000-4000-8000-0000000000a1';
const B1 = 'b0000000-0000-4000-8000-0000000000b1';
const T4 = 'a0000000-0000-4000-8000-0000000000d4';
const T5 = 'a0000000-0000-4000-8000-0000000000d5';
const C2 = 'b0000000-0000-4000-8000-0000000000c2';
const W1 = 'a0000000-0000-4000-8000-000000000081';
const CASHIER_A = 'a0000000-0000-4000-8000-000000007300';

let pool: Pool;
let reservations: ReservationsService;
let waitlist: WaitlistService;
const tA = new TenantContext(T_A, null, false);
const tB = new TenantContext(T_B, null, false);
const inHours = (h: number) =>
  new Date(Date.now() + h * 3600_000).toISOString();

async function waitForRest() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(
        `${REST_URL}/booking_tenant_flags?select=tenant_id`,
        {
          headers: {
            Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
          },
        },
      );
      if (r.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((res) => setTimeout(res, 500));
  }
  throw new Error('isolated PostgREST did not come up');
}

beforeAll(async () => {
  const raw = process.env.DATABASE_URL || bdb.ADMIN_URL;
  const admin = new URL(raw);
  admin.pathname = '/postgres';
  process.env.BOOKING_TEST_ADMIN_URL = admin.toString();
  bdb.assertLoopback(process.env.BOOKING_TEST_ADMIN_URL);

  const c: Client = await bdb.createDb(DB);
  const all = bdb.allMigrations();
  await bdb.applyFiles(
    c,
    all.filter((m: any) => !bdb.BOOKING_RE.test(m.f)),
  );
  await c.query(
    fs.readFileSync(
      path.join(ROOT, 'test/local-db/booking/legacy-seed.sql'),
      'utf8',
    ),
  );
  await bdb.applyFiles(
    c,
    all.filter((m: any) => bdb.BOOKING_RE.test(m.f)),
  );
  await c.query(`SELECT fn_booking_engine_activate($1)`, [T_A]);
  await c.end();

  if (PGRST_BIN) {
    const dbUrl = new URL(bdb.dbUrl(DB));
    pgrstProc = spawn(PGRST_BIN, [], {
      stdio: 'ignore',
      env: {
        ...process.env,
        PGRST_DB_URI: `postgres://authenticator:authpass@${dbUrl.host}/${DB}`,
        PGRST_DB_SCHEMAS: 'public',
        PGRST_DB_ANON_ROLE: 'anon',
        PGRST_JWT_SECRET: PGRST_JWT,
        PGRST_SERVER_HOST: '127.0.0.1',
        PGRST_SERVER_PORT: String(REST_PORT),
      },
    });
  } else {
    execSync(`docker rm -f ${CONTAINER}`, { stdio: 'ignore' });
    execSync(
      `docker run -d --name ${CONTAINER} --network sefay-test-db_default -p 127.0.0.1:${REST_PORT}:3000 ` +
        `-e PGRST_DB_URI=postgres://authenticator:authpass@db:5432/${DB} -e PGRST_DB_SCHEMAS=public ` +
        `-e PGRST_DB_ANON_ROLE=anon -e PGRST_JWT_SECRET=local-test-only-jwt-secret-0123456789abcdef postgrest/postgrest:v12.2.3`,
      { stdio: 'ignore' },
    );
  }
  await waitForRest();

  const supabase = createClient(
    REST_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    {
      auth: { persistSession: false },
    },
  );
  const engine = new BookingEngineRepository(supabase as never);
  const tablesRepo = new TablesRepository(supabase as never);
  const dineInStub = {
    openTable: jest.fn(async () => ({ id: 'legacy-open' })),
  };
  reservations = new ReservationsService(
    new ReservationsRepository(supabase as never),
    dineInStub as never,
    engine,
  );
  waitlist = new WaitlistService(
    new WaitlistRepository(supabase as never),
    dineInStub as never,
    tablesRepo,
    engine,
  );
  pool = new Pool({ connectionString: bdb.dbUrl(DB), max: 5 });
}, 240000);

afterAll(async () => {
  await pool?.end();
  if (pgrstProc) pgrstProc.kill();
  else execSync(`docker rm -f ${CONTAINER}`, { stdio: 'ignore' });
  await bdb.dropDb(DB);
}, 60000);

const SHAPE = [
  'id',
  'table_id',
  'customer_name',
  'customer_phone',
  'party_size',
  'reservation_time',
  'status',
  'notes',
  'created_at',
  'table_name',
];

describe('non-activated tenant B: legacy contract unchanged', () => {
  it('create / list / update / delete reservation with the same response shape', async () => {
    const r = await reservations.create(tB, {
      table_id: C2,
      customer_name: 'Legacy',
      party_size: 2,
      reservation_time: inHours(30),
    });
    expect(
      Object.keys(r)
        .filter((k) => r[k as keyof typeof r] !== undefined)
        .sort(),
    ).toEqual([...SHAPE].sort());
    const list = await reservations.findAll(tB, {});
    expect(list.find((x) => x.id === r.id)).toBeDefined();
    const u = await reservations.update(
      r.id,
      tB,
      { status: 'cancelled' } as never,
      'u',
    );
    expect(u.status).toBe('cancelled');
    await reservations.remove(r.id, tB);
    expect(
      (
        await pool.query(
          `SELECT count(*)::int n FROM table_reservations WHERE id = $1`,
          [r.id],
        )
      ).rows[0].n,
    ).toBe(0); // legacy hard delete
    const sessions = (
      await pool.query(
        `SELECT count(*)::int n FROM booking_assignments WHERE tenant_id = $1`,
        [T_B],
      )
    ).rows[0].n;
    expect(sessions).toBe(0); // engine untouched for this tenant
  });

  it('waitlist create keeps the legacy insert (no engine numbering)', async () => {
    const w = await waitlist.create(tB, {
      branch_id: B1,
      customer_name: 'W',
      party_size: 2,
    });
    expect(w.status).toBe('waiting');
    const row = (
      await pool.query(`SELECT number FROM waitlist_entries WHERE id = $1`, [
        w.id,
      ])
    ).rows[0];
    expect(row.number).toBeNull();
  });
});

describe('activated tenant A: same contract, engine rules', () => {
  it('create returns the legacy shape and is backed by a booked assignment', async () => {
    const r = await reservations.create(tA, {
      table_id: T4,
      customer_name: 'Engine',
      party_size: 2,
      reservation_time: inHours(30),
    });
    expect(
      Object.keys(r)
        .filter((k) => r[k as keyof typeof r] !== undefined)
        .sort(),
    ).toEqual([...SHAPE].sort());
    const a = (
      await pool.query(
        `SELECT kind FROM booking_assignments WHERE reservation_id = $1 AND released_at IS NULL`,
        [r.id],
      )
    ).rows;
    expect(a).toEqual([{ kind: 'booked' }]);
  });

  it('an overlapping booking through the OLD endpoint is now a 409 (DB-enforced)', async () => {
    await expect(
      reservations.create(tA, {
        table_id: T4,
        customer_name: 'Clash',
        party_size: 2,
        reservation_time: inHours(30.5),
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('PATCH status=seated seats and opens the bill in one transaction', async () => {
    const r = await reservations.create(tA, {
      table_id: T5,
      customer_name: 'Now',
      party_size: 2,
      reservation_time: inHours(0.05),
    });
    const u = await reservations.update(
      r.id,
      tA,
      { status: 'seated' } as never,
      CASHIER_A,
    );
    expect(u.status).toBe('seated');
    const o = (
      await pool.query(
        `SELECT o.status, s.status s FROM orders o JOIN booking_sessions s ON s.order_id = o.id WHERE o.table_id = $1 AND o.status = 'pending'`,
        [T5],
      )
    ).rows;
    expect(o).toEqual([{ status: 'pending', s: 'active' }]);
    expect(
      (await pool.query(`SELECT status FROM tables WHERE id = $1`, [T5]))
        .rows[0].status,
    ).toBe('occupied');
  });

  it('DELETE keeps history (soft delete) and the row disappears from the list', async () => {
    const r = await reservations.create(tA, {
      table_id: T4,
      customer_name: 'Gone',
      party_size: 2,
      reservation_time: inHours(60),
    });
    await reservations.remove(r.id, tA);
    const row = (
      await pool.query(
        `SELECT status, deleted_at FROM table_reservations WHERE id = $1`,
        [r.id],
      )
    ).rows[0];
    expect(row.status).toBe('cancelled');
    expect(row.deleted_at).not.toBeNull();
    expect(
      (await reservations.findAll(tA, {})).find((x) => x.id === r.id),
    ).toBeUndefined();
  });

  it('waitlist seat through the OLD endpoint: engine assign (+bill), legacy response fields', async () => {
    await pool.query(
      `SELECT fn_booking_finish_cleaning($1, id, NULL) FROM booking_resources WHERE table_id = 'a0000000-0000-4000-8000-0000000000d3'`,
      [T_A],
    );
    const w = await waitlist.seat(
      tA,
      W1,
      'a0000000-0000-4000-8000-0000000000d3',
      CASHIER_A,
    );
    expect(w).toMatchObject({
      id: W1,
      status: 'seated',
      table_id: 'a0000000-0000-4000-8000-0000000000d3',
    });
    expect(w.seated_at).not.toBeNull();
  });

  it('a later legacy write on an activated tenant is still engine-checked (no bypass)', async () => {
    const before = (
      await pool.query(
        `SELECT count(*)::int n FROM booking_events WHERE tenant_id = $1 AND action = 'guard.bypass'`,
        [T_A],
      )
    ).rows[0].n;
    await reservations.create(tA, {
      table_id: T4,
      customer_name: 'Later',
      party_size: 2,
      reservation_time: inHours(80),
    });
    const after = (
      await pool.query(
        `SELECT count(*)::int n FROM booking_events WHERE tenant_id = $1 AND action = 'guard.bypass'`,
        [T_A],
      )
    ).rows[0].n;
    expect(after).toBe(before);
    expect(A1).toBeDefined();
  });
});

describe('stage B: new code against a database WITHOUT migrations 340–346', () => {
  it('treats every tenant as not activated and serves the legacy path (no error)', async () => {
    // the shared local test DB (sefay_test) has none of the booking objects
    const legacyDb = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      {
        auth: { persistSession: false },
      },
    );
    const engine = new BookingEngineRepository(legacyDb as never);
    expect(await engine.isActivated(process.env.TEST_TENANT_ID)).toBe(false);
    expect(await engine.activatedTenantIds()).toEqual([]);
    const svc = new ReservationsService(
      new ReservationsRepository(legacyDb as never),
      {} as never,
      engine,
    );
    await expect(
      svc.findAll(new TenantContext(process.env.TEST_TENANT_ID), {}),
    ).resolves.toBeInstanceOf(Array);
  });
});
