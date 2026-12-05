import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { mapBookingError, bookingErrorCode } from './booking-errors';
import { BookingService } from './booking.service';
import { BookingTickScheduler } from './booking-tick.scheduler';
import { TenantContext } from '../../core/tenant/tenant-context';
import { ReservationsService } from '../tables/reservations.service';
import { WaitlistService } from '../tables/waitlist.service';
import { AuthService } from '../auth/auth.service';

const T = 't-1';
const B1 = 'b-1';
const B2 = 'b-2';
const central = new TenantContext(T, null, false);
const isolatedB1 = new TenantContext(T, B1, true);
const user = (role = 'cashier') =>
  ({ sub: 'u-1', role, roles: [role], tenant_id: T }) as never;

describe('booking error mapping', () => {
  it.each([
    ['BOOKING_CONFLICT: x', ConflictException],
    ['STALE_VERSION: x', ConflictException],
    ['SESSION_HAS_OPEN_ORDER: x', ConflictException],
    ['RESOURCE_WRONG_ACTIVITY: x', BadRequestException],
    ['WRONG_BRANCH: x', BadRequestException],
    ['RESERVATION_NOT_FOUND: x', NotFoundException],
    ['NO_SHOW_OVERRIDE_REQUIRED: x', ForbiddenException],
    ['BOOKING_GUARD: x', ForbiddenException],
  ])('%s -> %p', (msg, cls) => {
    expect(mapBookingError({ message: msg })).toBeInstanceOf(cls);
  });
  it('leaves unrelated DB errors untouched', () => {
    const e = new Error('connection reset');
    expect(mapBookingError(e)).toBe(e);
    expect(bookingErrorCode('duplicate key value')).toBeNull();
  });
});

function makeService(
  opts: { enabled?: boolean; perms?: string[]; branchOf?: string | null } = {},
) {
  const repo = {
    flags: jest
      .fn()
      .mockResolvedValue({ booking_engine_enabled: opts.enabled ?? true }),
    rpc: jest.fn().mockResolvedValue({ ok: true }),
    rpcRow: jest.fn().mockResolvedValue({ id: 'x' }),
    board: jest.fn().mockResolvedValue({}),
    entityBranch: jest
      .fn()
      .mockResolvedValue(opts.branchOf === undefined ? B1 : opts.branchOf),
    settingsRows: jest.fn().mockResolvedValue([]),
    upsertSettings: jest.fn().mockResolvedValue(undefined),
  };
  const perms = new Set(opts.perms ?? []);
  const permissions = {
    hasPermission: jest.fn((_r: string, k: string) =>
      Promise.resolve(perms.has(k)),
    ),
    revisionToken: jest.fn().mockResolvedValue('1:1'),
    isUserActive: jest.fn().mockResolvedValue(true),
    hasPermissionForUser: jest.fn((_u: string, k: string) => perms.has(k)),
  };
  return { svc: new BookingService(repo as never, permissions as never), repo };
}

describe('BookingService gates', () => {
  it('refuses every operation while the engine is not enabled for the tenant (stage B/C)', async () => {
    const { svc } = makeService({ enabled: false });
    await expect(svc.board(central, B1)).rejects.toThrow(ConflictException);
  });

  it('an isolated user can never act on another branch', async () => {
    const { svc, repo } = makeService();
    await expect(svc.board(isolatedB1, B2)).rejects.toThrow(ForbiddenException);
    await svc.board(isolatedB1, undefined);
    expect(repo.board).toHaveBeenCalledWith(T, B1, undefined);
  });

  it('an entity of another branch is invisible (404) to an isolated user', async () => {
    const { svc } = makeService({ branchOf: B2 });
    await expect(
      svc.cancelReservation(isolatedB1, user(), 'r-1'),
    ).rejects.toThrow(NotFoundException);
  });

  it('accept-late needs booking.override_no_show (cashier refused, manager allowed)', async () => {
    const cashier = makeService({ perms: ['booking.operate'] });
    await expect(
      cashier.svc.checkIn(central, user('cashier'), 'r-1', {
        accept_late: true,
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(cashier.repo.rpcRow).not.toHaveBeenCalled();
    const manager = makeService({
      perms: ['booking.operate', 'booking.override_no_show'],
    });
    await manager.svc.checkIn(central, user('manager'), 'r-1', {
      accept_late: true,
    });
    expect(manager.repo.rpcRow).toHaveBeenCalledWith(
      'fn_booking_reservation_check_in',
      expect.objectContaining({ p_override: true }),
    );
  });

  it('forced end of a session with an open bill needs the override permission', async () => {
    const { svc, repo } = makeService({ perms: ['booking.operate'] });
    await expect(svc.endSession(central, user(), 's-1', true)).rejects.toThrow(
      ForbiddenException,
    );
    await svc.endSession(central, user(), 's-1', false);
    expect(repo.rpc).toHaveBeenCalledWith(
      'fn_booking_end_session',
      expect.objectContaining({ p_force: false }),
    );
  });

  it('settings: tenant-wide needs booking.settings; a branch manager only its own branch', async () => {
    const mgr = makeService({ perms: ['booking.settings.branch'] });
    await expect(
      mgr.svc.putSettings(central, user('manager'), { no_show_minutes: 12 }),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      mgr.svc.putSettings(new TenantContext(T, B1, false), user('manager'), {
        branch_id: B2,
        no_show_minutes: 12,
      }),
    ).rejects.toThrow(ForbiddenException);
    await mgr.svc.putSettings(
      new TenantContext(T, B1, false),
      user('manager'),
      { branch_id: B1, no_show_minutes: 12 },
    );
    expect(mgr.repo.upsertSettings).toHaveBeenCalledWith(
      T,
      B1,
      { no_show_minutes: 12 },
      'u-1',
    );
    const owner = makeService({ perms: ['booking.settings'] });
    await owner.svc.putSettings(central, user('owner'), {
      no_show_minutes: 10,
    });
    expect(owner.repo.upsertSettings).toHaveBeenCalledWith(
      T,
      null,
      { no_show_minutes: 10 },
      'u-1',
    );
  });

  it('rollout operations are superadmin-only', async () => {
    const { svc } = makeService({ perms: ['booking.settings'] });
    await expect(svc.adminOp(user('owner'), 'activate', T)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(
      svc.adminOp(user('superadmin'), 'health', T),
    ).resolves.toBeDefined();
  });
});

describe('BookingTickScheduler', () => {
  it('one failing tenant does not stop the others', async () => {
    const repo = {
      activatedTenantIds: jest.fn().mockResolvedValue(['a', 'b', 'c']),
      rpc: jest.fn((_f: string, args: { p_tenant: string }) =>
        args.p_tenant === 'b'
          ? Promise.reject(new Error('boom'))
          : Promise.resolve({}),
      ),
    };
    const s = new BookingTickScheduler(repo as never);
    expect(await s.runOnce()).toEqual({ ok: 2, failed: 1 });
    expect(repo.rpc).toHaveBeenCalledTimes(3);
  });

  it('does nothing unless BOOKING_TICK_ENABLED=true', async () => {
    const repo = { activatedTenantIds: jest.fn() };
    delete process.env.BOOKING_TICK_ENABLED;
    await new BookingTickScheduler(repo as never).handle();
    expect(repo.activatedTenantIds).not.toHaveBeenCalled();
  });
});

describe('legacy endpoints: engine only for activated tenants', () => {
  const future = new Date(Date.now() + 5 * 3600_000).toISOString();
  function legacy(activated: boolean) {
    const repo = {
      findTable: jest.fn().mockResolvedValue({ id: 'tb1', capacity: 4 }),
      countActiveInWindow: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockResolvedValue({ id: 'legacy' }),
      findById: jest.fn().mockResolvedValue({
        id: 'r-engine',
        status: 'confirmed',
        table_id: 'tb1',
        reservation_time: future,
        party_size: 2,
      }),
      remove: jest.fn(),
    };
    const engine = {
      isActivated: jest.fn().mockResolvedValue(activated),
      resourceIdForTable: jest.fn().mockResolvedValue({
        id: 'res-1',
        branch_id: B1,
        activity_code: 'restaurant',
      }),
      rpcRow: jest.fn().mockResolvedValue({ id: 'r-engine' }),
      rpc: jest.fn().mockResolvedValue(null),
    };
    return {
      svc: new ReservationsService(repo as never, {} as never, engine as never),
      repo,
      engine,
    };
  }
  const dto = {
    table_id: 'tb1',
    customer_name: 'A',
    party_size: 2,
    reservation_time: future,
  } as never;

  it('non-activated: the exact legacy path (no engine call)', async () => {
    const { svc, repo, engine } = legacy(false);
    await svc.create(central, dto);
    expect(repo.create).toHaveBeenCalled();
    expect(engine.rpcRow).not.toHaveBeenCalled();
  });

  it('activated: create goes through fn_booking_reservation_create, same response shape', async () => {
    const { svc, repo, engine } = legacy(true);
    const out = await svc.create(central, dto);
    expect(repo.create).not.toHaveBeenCalled();
    expect(engine.rpcRow).toHaveBeenCalledWith(
      'fn_booking_reservation_create',
      expect.objectContaining({ p_resource_ids: ['res-1'], p_branch: B1 }),
    );
    expect(out).toMatchObject({ id: 'r-engine', status: 'confirmed' });
  });

  it('activated: DELETE is a soft delete through the engine (no hard delete)', async () => {
    const { svc, repo, engine } = legacy(true);
    await svc.remove('r-engine', central);
    expect(repo.remove).not.toHaveBeenCalled();
    expect(engine.rpc).toHaveBeenCalledWith(
      'fn_booking_reservation_cancel',
      expect.objectContaining({ p_soft_delete: true }),
    );
  });

  it('activated: seating a waitlist entry opens session + bill in one engine call', async () => {
    const repo = {
      findById: jest
        .fn()
        .mockResolvedValue({ id: 'w', status: 'waiting', party_size: 2 }),
    };
    const tablesRepo = {
      findById: jest.fn().mockResolvedValue({ id: 'tb1', capacity: 4 }),
    };
    const dineIn = { openTable: jest.fn() };
    const engine = {
      isActivated: jest.fn().mockResolvedValue(true),
      resourceIdForTable: jest.fn().mockResolvedValue({ id: 'res-1' }),
      rpc: jest.fn().mockResolvedValue(null),
    };
    const svc = new WaitlistService(
      repo as never,
      dineIn as never,
      tablesRepo as never,
      engine as never,
    );
    await svc.seat(central, 'w', 'tb1', 'u-1');
    expect(dineIn.openTable).not.toHaveBeenCalled();
    expect(engine.rpc).toHaveBeenCalledWith(
      'fn_booking_waitlist_assign',
      expect.objectContaining({
        p_open_order: true,
        p_resource_ids: ['res-1'],
      }),
    );
  });
});

describe('realtime token claims (deny by default)', () => {
  function auth(perms: string[]) {
    const svc = Object.create(AuthService.prototype) as AuthService;
    (
      svc as unknown as { getUserPermissions: () => Promise<string[]> }
    ).getUserPermissions = () => Promise.resolve(perms);
    return (s: { role: string; branchId: string | null }) =>
      (
        svc as unknown as {
          realtimeClaims: (t: string, x: object) => Promise<object>;
        }
      ).realtimeClaims(T, { userId: 'u', ...s });
  }
  it('branch-bound user -> exactly its branch, never all', async () => {
    expect(
      await auth(['branches.access_all'])({ role: 'manager', branchId: B1 }),
    ).toEqual({ tenant_id: T, branch_ids: [B1], all_branches: false });
  });
  it('central user WITHOUT branches.access_all -> nothing (empty list is not "all")', async () => {
    expect(await auth([])({ role: 'cashier', branchId: null })).toEqual({
      tenant_id: T,
      branch_ids: [],
      all_branches: false,
    });
  });
  it('central user WITH the explicit permission, or owner -> all branches', async () => {
    expect(
      await auth(['branches.access_all'])({ role: 'manager', branchId: null }),
    ).toMatchObject({ all_branches: true });
    expect(await auth([])({ role: 'owner', branchId: null })).toMatchObject({
      all_branches: true,
    });
  });
});
