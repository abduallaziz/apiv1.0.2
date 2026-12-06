import { NotFoundException } from '@nestjs/common';
import { REQUIRE_PERMISSION_KEY } from '../../core/permissions/require-permission.decorator';
import { BRANCH_SCOPED_KEY } from '../../core/security/branch-scoped.decorator';
import { TenantContext } from '../../core/tenant/tenant.context';
import { ShiftsController } from './shifts.controller';
import { ShiftsService, ShiftViewer } from './shifts.service';

jest.mock('../../core/permissions/permission-resolution.util', () => ({
  resolveUserPermission: jest.fn(),
}));
jest.mock('./report/shift-report.html', () => ({ buildShiftReportHtml: () => '<html/>' }));
import { resolveUserPermission } from '../../core/permissions/permission-resolution.util';

const SNAPSHOT = { revision: 1, shift: { id: 's1', closed_at: '2026-12-06T10:00:00Z' }, totals: {}, cash: {}, methods: [] };

// A shift row as the repository returns it: tenant t1, branch b1, cashier u1.
function shiftRow(over: Record<string, unknown> = {}) {
  return { id: 's1', tenant_id: 't1', branch_id: 'b1', cashier_id: 'u1', status: 'closed', opening_cash: 10, closing_cash: 50, report_snapshot: SNAPSHOT, ...over };
}

/** A repository that behaves like the real findById: tenant and (optional) branch filters apply. */
function build(rows: Array<ReturnType<typeof shiftRow>> = [shiftRow()]) {
  const repo = {
    findById: jest.fn(async (id: string, tenantId: string, branchId?: string | null) =>
      rows.find((r) => r.id === id && r.tenant_id === tenantId && (!branchId || r.branch_id === branchId)) ?? null),
    findByCashier: jest.fn().mockResolvedValue([]),
    getShiftInvoices: jest.fn().mockResolvedValue([]),
    getShiftExpenses: jest.fn().mockResolvedValue([]),
    getShiftReturns: jest.fn().mockResolvedValue([]),
    getTenantMeta: jest.fn().mockResolvedValue({ timezone: 'Asia/Riyadh', currency: 'SAR' }),
  };
  const engine = { buildShiftSummary: jest.fn().mockReturnValue({ totalInvoices: 0 }) };
  const pdf = { renderSinglePage: jest.fn().mockResolvedValue(Buffer.from('pdf')) };
  const i18n = { bundle: jest.fn().mockReturnValue({}) };
  const service = new ShiftsService(repo as never, engine as never, { log: jest.fn() } as never, {} as never, {} as never, pdf as never, i18n as never, {} as never);
  return { service, repo, engine, pdf };
}

const own = (userId = 'u1'): ShiftViewer => ({ userId, canViewBranch: false });
const manager = (userId = 'm1'): ShiftViewer => ({ userId, canViewBranch: true });
const T1 = new TenantContext('t1');

describe('shift summary / report ownership', () => {
  describe.each([
    ['summary', (s: ShiftsService, id: string, t: TenantContext, v: ShiftViewer, b?: string) => s.getShiftSummary(id, t, v, b)],
    ['report', (s: ShiftsService, id: string, t: TenantContext, v: ShiftViewer, b?: string) => s.getShiftReport(id, t, v, b)],
  ])('%s', (_name, read) => {
    it('lets a user with only shift.view.own read their own shift', async () => {
      const { service } = build();
      await expect(read(service, 's1', T1, own('u1'))).resolves.toBeDefined();
    });

    it("refuses another user's shift with 404 and reads nothing of it", async () => {
      const { service, repo } = build();
      await expect(read(service, 's1', T1, own('u2'))).rejects.toBeInstanceOf(NotFoundException);
      expect(repo.getShiftInvoices).not.toHaveBeenCalled();
      expect(repo.getShiftExpenses).not.toHaveBeenCalled();
      expect(repo.getShiftReturns).not.toHaveBeenCalled();
    });

    it('answers a missing shift and a forbidden one identically (the refusal never reveals existence)', async () => {
      const { service } = build();
      const missing = await read(service, 'nope', T1, own('u1')).catch((e) => e);
      const foreign = await read(service, 's1', T1, own('u2')).catch((e) => e);
      expect(missing).toBeInstanceOf(NotFoundException);
      expect(foreign).toBeInstanceOf(NotFoundException);
      expect(foreign.message).toBe(missing.message);
      expect(foreign.getStatus()).toBe(404);
    });

    it("lets a shift.view.branch user read another cashier's shift", async () => {
      const { service } = build();
      await expect(read(service, 's1', T1, manager())).resolves.toBeDefined();
    });

    it('never crosses tenants, even for a user who may view the branch', async () => {
      const { service } = build();
      await expect(read(service, 's1', new TenantContext('t2'), manager())).rejects.toBeInstanceOf(NotFoundException);
      await expect(read(service, 's1', new TenantContext('t2'), own('u1'))).rejects.toBeInstanceOf(NotFoundException);
    });

    it("keeps a branch-scoped viewer inside their branch (also for their own shift's branch filter)", async () => {
      const { service } = build();
      await expect(read(service, 's1', T1, manager(), 'b2')).rejects.toBeInstanceOf(NotFoundException);
      await expect(read(service, 's1', T1, manager(), 'b1')).resolves.toBeDefined();
    });

    it('under branch isolation the working branch always applies', async () => {
      const { service } = build();
      await expect(read(service, 's1', new TenantContext('t1', 'b2', true), manager())).rejects.toBeInstanceOf(NotFoundException);
      await expect(read(service, 's1', new TenantContext('t1', 'b1', true), manager())).resolves.toBeDefined();
    });

    it('central (unscoped) manager or owner sees every branch of the tenant, as before', async () => {
      const { service } = build([shiftRow({ branch_id: 'b9' })]);
      await expect(read(service, 's1', T1, manager(), undefined)).resolves.toBeDefined();
    });
  });

  it('a user who is not the cashier and not a branch viewer cannot read an OPEN shift summary either', async () => {
    const { service } = build([shiftRow({ status: 'open', report_snapshot: null })]);
    await expect(service.getShiftSummary('s1', T1, own('u2'))).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.getShiftSummary('s1', T1, own('u1'))).resolves.toBeDefined();
  });

  it('report for an open shift is still refused as before (400) for its owner', async () => {
    const { service } = build([shiftRow({ status: 'open' })]);
    await expect(service.getShiftReport('s1', T1, own('u1'))).rejects.toThrow('after the register is closed');
  });

  describe('report.pdf', () => {
    it('renders for the owner of the shift', async () => {
      const { service, pdf } = build();
      const r = await service.getShiftReportPdf('s1', T1, 'en', own('u1'));
      expect(r.buffer.toString()).toBe('pdf');
      expect(pdf.renderSinglePage).toHaveBeenCalledTimes(1);
    });

    it("refuses another cashier's report before anything is rendered", async () => {
      const { service, pdf, repo } = build();
      await expect(service.getShiftReportPdf('s1', T1, 'ar', own('u2'))).rejects.toBeInstanceOf(NotFoundException);
      expect(pdf.renderSinglePage).not.toHaveBeenCalled();
      expect(repo.getTenantMeta).not.toHaveBeenCalled();
    });

    it('renders for a branch viewer, not across tenants', async () => {
      const { service } = build();
      await expect(service.getShiftReportPdf('s1', T1, 'ar', manager())).resolves.toBeDefined();
      await expect(service.getShiftReportPdf('s1', new TenantContext('t2'), 'ar', manager())).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});

describe('GET /shifts/mine (service)', () => {
  it("asks for the caller's shifts only", async () => {
    const { service, repo } = build();
    await service.findMine(T1, 'u1');
    expect(repo.findByCashier).toHaveBeenCalledWith('u1', 't1', undefined, 50);
  });

  it('applies the working branch under isolation, else the caller scope', async () => {
    const { service, repo } = build();
    await service.findMine(new TenantContext('t1', 'b2', true), 'u1', 'b9');
    expect(repo.findByCashier).toHaveBeenLastCalledWith('u1', 't1', 'b2', 50);
    await service.findMine(T1, 'u1', 'b3');
    expect(repo.findByCashier).toHaveBeenLastCalledWith('u1', 't1', 'b3', 50);
  });

  it('clamps the page size to 1..100 and survives garbage', async () => {
    const { service, repo } = build();
    await service.findMine(T1, 'u1', undefined, 5000);
    expect(repo.findByCashier).toHaveBeenLastCalledWith('u1', 't1', undefined, 100);
    await service.findMine(T1, 'u1', undefined, 0);
    expect(repo.findByCashier).toHaveBeenLastCalledWith('u1', 't1', undefined, 1);
    await service.findMine(T1, 'u1', undefined, Number('abc'));
    expect(repo.findByCashier).toHaveBeenLastCalledWith('u1', 't1', undefined, 50);
  });
});

describe('ShiftsController wiring', () => {
  const service = {
    getShiftSummary: jest.fn().mockResolvedValue('S'),
    getShiftReport: jest.fn().mockResolvedValue('R'),
    findMine: jest.fn().mockResolvedValue([]),
  };
  const controller = new ShiftsController(service as never, {} as never);
  const req = (sub = 'u1', role = 'cashier') => ({ user: { sub, role, tenant_id: 't1' } }) as never;
  const meta = (key: string, method: string) => Reflect.getMetadata(key, (ShiftsController.prototype as never)[method]);

  beforeEach(() => jest.clearAllMocks());

  it('a user without shift.view.branch is passed as own-only; the user id comes from the token', async () => {
    (resolveUserPermission as jest.Mock).mockResolvedValue(false);
    await controller.getShiftSummary('s1', T1, req('u7'), 'b1');
    expect(service.getShiftSummary).toHaveBeenCalledWith('s1', T1, { userId: 'u7', canViewBranch: false }, 'b1');
    expect((resolveUserPermission as jest.Mock).mock.calls[0][3]).toBe('shift.view.branch');
  });

  it('a user with shift.view.branch is passed as a branch viewer', async () => {
    (resolveUserPermission as jest.Mock).mockResolvedValue(true);
    await controller.getShiftReport('s1', T1, req('m1', 'manager'), null);
    expect(service.getShiftReport).toHaveBeenCalledWith('s1', T1, { userId: 'm1', canViewBranch: true }, undefined);
  });

  it('if the permission check itself fails, the safe default is own-only', async () => {
    (resolveUserPermission as jest.Mock).mockRejectedValue(new Error('boom'));
    await controller.getShiftSummary('s1', T1, req('u1'), undefined);
    expect(service.getShiftSummary).toHaveBeenCalledWith('s1', T1, { userId: 'u1', canViewBranch: false }, undefined);
  });

  it('mine uses the token user id, never a client-supplied one', async () => {
    await controller.findMine(T1, req('u5'), 'b1', '20');
    expect(service.findMine).toHaveBeenCalledWith(T1, 'u5', 'b1', 20);
    await controller.findMine(T1, req('u5'), null, undefined);
    expect(service.findMine).toHaveBeenLastCalledWith(T1, 'u5', undefined, 50);
  });

  it.each(['getShiftSummary', 'getShiftReport', 'getShiftReportPdf', 'findMine'])('%s requires shift.view.own and is branch scoped', (m) => {
    expect(meta(REQUIRE_PERMISSION_KEY, m)).toBe('shift.view.own');
    expect(meta(BRANCH_SCOPED_KEY, m)).toBeDefined();
  });

  it('GET /shifts (all shifts) still requires shift.view.branch', () => {
    expect(meta(REQUIRE_PERMISSION_KEY, 'findAll')).toBe('shift.view.branch');
  });

  it('the literal route "mine" is declared before any :id route', () => {
    const order = Object.getOwnPropertyNames(ShiftsController.prototype);
    expect(order.indexOf('findMine')).toBeLessThan(order.indexOf('getShiftReport'));
    expect(Reflect.getMetadata('path', ShiftsController.prototype.findMine)).toBe('mine');
  });
});
