import { NotFoundException } from '@nestjs/common';
import { InvoicesService } from './invoices.service';
import { SalesReturnsService } from '../sales-returns/sales-returns.service';
import { TenantContext } from '../../core/tenant/tenant.context';
import { PermissionsService } from '../../core/permissions/permissions.service';
import { BranchAuthorizationService } from '../../core/security/branch-authorization.service';
import {
  InvoiceViewScopeService,
  InvoiceViewer,
} from '../../core/security/invoice-view-scope';
import { JwtPayload } from '../../shared/types/jwt-payload.type';

// Real InvoiceViewScopeService + real BranchAuthorizationService + the real permission decision;
// only the database (repositories / supabase) is stubbed. Verifies the view check runs BEFORE any
// read or financial step, that denials are indistinguishable from "not found", and that an allowed
// request reaches the unchanged financial code.

const T = 'ten-1';
const B1 = '22222222-2222-4222-8222-222222222221';
const B2 = '22222222-2222-4222-8222-222222222222';
const ME = '33333333-3333-4333-8333-333333333331';
const OTHER = '33333333-3333-4333-8333-333333333332';
const U_A = '33333333-3333-4333-8333-333333333333';
const U_B = '33333333-3333-4333-8333-333333333334';

const GRANTS: Record<string, string[]> = {
  cashier: ['invoice.view'],
  waiter: ['invoice.view', 'tables.manage'],
  manager: ['invoice.view', 'invoice.view.branch', 'invoice.cancel'],
  owner: ['invoice.view', 'invoice.view.all', 'invoice.cancel'],
};

function viewerOf(
  role: string,
  branch: string | null,
  userId = ME,
): InvoiceViewer {
  const user: JwtPayload = {
    sub: userId,
    email: 'e@example.test',
    role,
    tenant_id: T,
    session_id: 's',
    business_type: null,
    activity: null,
    branch_id: branch,
  };
  return { tenantId: T, userId, user, isolatedBranchId: null };
}

function scopeService(shiftBranch: string | null = null) {
  const decide = (role: string, key: string) =>
    Promise.resolve((GRANTS[role] ?? []).includes(key));
  const permissions = {
    hasPermission: (role: string, key: string) => decide(role, key),
    hasPermissionForUser: (
      _u: string,
      key: string,
      _t?: string | null,
      role?: string | null,
    ) => decide(role ?? '', key),
  };
  type Chain = Record<'select' | 'eq' | 'is' | 'order' | 'limit', jest.Mock> & {
    maybeSingle: jest.Mock;
  };
  const chain = {} as Chain;
  for (const m of ['select', 'eq', 'is', 'order', 'limit'] as const)
    chain[m] = jest.fn(() => chain);
  chain.maybeSingle = jest.fn(() =>
    Promise.resolve({
      data: shiftBranch ? { branch_id: shiftBranch } : null,
      error: null,
    }),
  );
  return new InvoiceViewScopeService(
    permissions as unknown as PermissionsService,
    new BranchAuthorizationService({} as never),
    { from: () => chain } as never,
  );
}

type ViewRow = Record<string, unknown> | null;

function buildInvoices(
  row: ViewRow,
  opts: {
    scope?: InvoiceViewScopeService | undefined;
    viewRowFails?: boolean;
    redisDown?: boolean;
  } = {},
) {
  const repo = {
    findViewRow: opts.viewRowFails
      ? jest.fn().mockRejectedValue(new Error('db down'))
      : jest.fn().mockResolvedValue(row),
    findById: jest.fn().mockResolvedValue({
      id: 'o1',
      status: 'completed',
      total: 100,
      notes: 'old',
      branch_id: B1,
      held: true,
    }),
    findAll: jest.fn().mockResolvedValue([{ id: 'o1' }]),
    countReturns: jest.fn().mockResolvedValue(0),
    cancel: jest.fn().mockResolvedValue({ id: 'o1' }),
    cancelPooled: jest.fn().mockResolvedValue({ id: 'o1' }),
    updateNote: jest.fn().mockResolvedValue({ id: 'o1' }),
    reverseSaleStockDeduction: jest.fn().mockResolvedValue(undefined),
    create: jest.fn().mockResolvedValue({ id: 'h1' }),
    insertItems: jest.fn().mockResolvedValue(undefined),
    updateHeldVisibility: jest
      .fn()
      .mockResolvedValue({ id: 'h1', held_visibility: 'self' }),
    cancelHeldOrder: jest.fn().mockResolvedValue({ id: 'h1', branch_id: B1 }),
  };
  const audit = { log: jest.fn().mockResolvedValue(undefined) };
  // Plain spies. With `redisDown` every cache call rejects, like a lost connection.
  const cacheCall = () =>
    opts.redisDown
      ? jest.fn().mockRejectedValue(new Error('redis down'))
      : jest.fn().mockResolvedValue(undefined);
  const cache = {
    get: opts.redisDown
      ? jest.fn().mockRejectedValue(new Error('redis down'))
      : jest.fn().mockResolvedValue(null),
    set: cacheCall(),
    delByPrefix: cacheCall(),
  };
  const config = { get: jest.fn().mockReturnValue(false) };
  const service = new InvoicesService(
    repo as never,
    {} as never,
    {} as never,
    audit as never,
    { recordInvoice: jest.fn() } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    cache as never,
    config as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    { findSoldByOrder: jest.fn().mockResolvedValue([]) } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    { enabled: false } as never,
    undefined,
    'scope' in opts ? opts.scope : scopeService(),
  );
  return { service, repo, audit, cache };
}

const TENANT = new TenantContext(T, B1);
const ours = { tenant_id: T, branch_id: B1, cashier_id: ME, table_id: null };
const colleague = { ...ours, cashier_id: OTHER };
const otherBranch = { ...ours, branch_id: B2 };
const otherTenant = { ...ours, tenant_id: 'ten-2' };

async function thrown(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    return e as NotFoundException;
  }
  throw new Error('expected a rejection');
}

describe('GET /invoices/:id', () => {
  it('serves the cashier their own invoice unchanged', async () => {
    const { service, repo } = buildInvoices(ours);
    const res: unknown = await service.findById(
      TENANT,
      'o1',
      viewerOf('cashier', B1),
    );
    expect(res).toEqual(
      await (repo.findById.mock.results[0].value as Promise<unknown>),
    );
  });

  it.each([
    ['a colleague order', colleague, viewerOf('cashier', B1)],
    [
      'another branch (restricted manager)',
      otherBranch,
      viewerOf('manager', B1),
    ],
    [
      'another branch even with invoice.view.all (restricted)',
      otherBranch,
      viewerOf('owner', B1),
    ],
    ['another tenant row', otherTenant, viewerOf('owner', null)],
  ])('404 for %s, before any invoice data is read', async (_n, row, v) => {
    const { service, repo } = buildInvoices(row);
    const e = await thrown(service.findById(TENANT, 'o1', v));
    expect(e).toBeInstanceOf(NotFoundException);
    expect(repo.findById).not.toHaveBeenCalled();
  });

  it('a denied order and a missing order answer identically', async () => {
    const denied = buildInvoices(colleague);
    const missing = buildInvoices(null);
    const a = await thrown(
      denied.service.findById(TENANT, 'o1', viewerOf('cashier', B1)),
    );
    const b = await thrown(
      missing.service.findById(TENANT, 'o1', viewerOf('cashier', B1)),
    );
    expect(a.getStatus()).toBe(b.getStatus());
    expect(a.getResponse()).toEqual(b.getResponse());
  });

  it('manager sees the branch, owner sees the tenant', async () => {
    expect(
      await buildInvoices(colleague).service.findById(
        TENANT,
        'o1',
        viewerOf('manager', B1),
      ),
    ).toBeTruthy();
    expect(
      await buildInvoices(otherBranch).service.findById(
        TENANT,
        'o1',
        viewerOf('owner', null),
      ),
    ).toBeTruthy();
  });

  it('dine-in order opened by a colleague is visible to staff with tables.manage in their branch only', async () => {
    const table = { ...colleague, table_id: 't1' };
    expect(
      await buildInvoices(table).service.findById(
        TENANT,
        'o1',
        viewerOf('waiter', B1),
      ),
    ).toBeTruthy();
    expect(
      await buildInvoices(table).service.findById(
        TENANT,
        'o1',
        viewerOf('waiter', B1, 'u-closer'),
      ),
    ).toBeTruthy();
    const e = await thrown(
      buildInvoices({ ...table, branch_id: B2 }).service.findById(
        TENANT,
        'o1',
        viewerOf('waiter', B1),
      ),
    );
    expect(e).toBeInstanceOf(NotFoundException);
    const noPerm = await thrown(
      buildInvoices(table).service.findById(
        TENANT,
        'o1',
        viewerOf('cashier', B1),
      ),
    );
    expect(noPerm).toBeInstanceOf(NotFoundException);
  });

  it('table opened by one cashier and closed by another: the opener keeps ownership, the closer needs the exception', async () => {
    const opened = { ...ours, cashier_id: 'u-opener', table_id: 't1' };
    expect(
      await buildInvoices(opened).service.findById(
        TENANT,
        'o1',
        viewerOf('cashier', B1, 'u-opener'),
      ),
    ).toBeTruthy();
    const closerNoPerm = await thrown(
      buildInvoices(opened).service.findById(
        TENANT,
        'o1',
        viewerOf('cashier', B1, 'u-closer'),
      ),
    );
    expect(closerNoPerm).toBeInstanceOf(NotFoundException);
    expect(
      await buildInvoices(opened).service.findById(
        TENANT,
        'o1',
        viewerOf('waiter', B1, 'u-closer'),
      ),
    ).toBeTruthy();
  });

  it('central waiter: exception only inside the branch of their open shift', async () => {
    const table = { ...colleague, table_id: 't1' };
    const withShift = buildInvoices(table, { scope: scopeService(B1) });
    expect(
      await withShift.service.findById(TENANT, 'o1', viewerOf('waiter', null)),
    ).toBeTruthy();
    const noShift = buildInvoices(table, { scope: scopeService(null) });
    expect(
      await thrown(
        noShift.service.findById(TENANT, 'o1', viewerOf('waiter', null)),
      ),
    ).toBeInstanceOf(NotFoundException);
    const wrongShift = buildInvoices(table, { scope: scopeService(B2) });
    expect(
      await thrown(
        wrongShift.service.findById(TENANT, 'o1', viewerOf('waiter', null)),
      ),
    ).toBeInstanceOf(NotFoundException);
  });

  it('orders without a branch: a restricted user sees only their own; central follows permissions', async () => {
    const legacyMine = { ...ours, branch_id: null };
    const legacyOther = { ...colleague, branch_id: null };
    expect(
      await buildInvoices(legacyMine).service.findById(
        TENANT,
        'o1',
        viewerOf('cashier', B1),
      ),
    ).toBeTruthy();
    expect(
      await thrown(
        buildInvoices(legacyOther).service.findById(
          TENANT,
          'o1',
          viewerOf('owner', B1),
        ),
      ),
    ).toBeInstanceOf(NotFoundException);
    expect(
      await buildInvoices(legacyOther).service.findById(
        TENANT,
        'o1',
        viewerOf('owner', null),
      ),
    ).toBeTruthy();
  });

  it('fails closed: lookup error, or no scope service', async () => {
    const failing = buildInvoices(ours, { viewRowFails: true });
    expect(
      await thrown(
        failing.service.findById(TENANT, 'o1', viewerOf('owner', null)),
      ),
    ).toBeInstanceOf(NotFoundException);
    const none = buildInvoices(ours, { scope: undefined });
    expect(
      await thrown(
        none.service.findById(TENANT, 'o1', viewerOf('owner', null)),
      ),
    ).toBeInstanceOf(NotFoundException);
  });
});

describe('PATCH /invoices/:id/cancel and /note - visibility precedes every action', () => {
  const dto = { reason: 'r' } as never;

  it('denied cancel touches nothing: no returns lookup, no write, no audit, no stock, no cache flush', async () => {
    const { service, repo, audit, cache } = buildInvoices(colleague);
    await thrown(
      service.cancel(
        TENANT,
        'o1',
        dto,
        ME,
        'cashier',
        'ip',
        'dev',
        viewerOf('cashier', B1),
      ),
    );
    expect(repo.findById).not.toHaveBeenCalled();
    expect(repo.countReturns).not.toHaveBeenCalled();
    expect(repo.cancel).not.toHaveBeenCalled();
    expect(repo.cancelPooled).not.toHaveBeenCalled();
    expect(repo.reverseSaleStockDeduction).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
    expect(cache.delByPrefix).not.toHaveBeenCalled();
  });

  it('a manager of another branch cannot cancel; the same manager can in their own branch with unchanged effects', async () => {
    const foreign = buildInvoices(otherBranch);
    await thrown(
      foreign.service.cancel(
        TENANT,
        'o1',
        dto,
        ME,
        'manager',
        'ip',
        'dev',
        viewerOf('manager', B1),
      ),
    );
    expect(foreign.repo.cancel).not.toHaveBeenCalled();

    const own = buildInvoices(colleague);
    const res = await own.service.cancel(
      TENANT,
      'o1',
      dto,
      ME,
      'manager',
      'ip',
      'dev',
      viewerOf('manager', B1),
    );
    expect(res).toEqual({ id: 'o1', status: 'cancelled' });
    expect(own.repo.cancel).toHaveBeenCalledWith(TENANT, 'o1', ME, 'r');
    expect(own.audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'invoice.cancel',
        resource_id: 'o1',
        branch_id: B1,
      }),
    );
    expect(own.repo.reverseSaleStockDeduction).toHaveBeenCalledWith(
      T,
      'o1',
      ME,
    );
  });

  it('denied note edit writes nothing; allowed edit is unchanged', async () => {
    const denied = buildInvoices(colleague);
    await thrown(
      denied.service.updateNote(
        TENANT,
        'o1',
        'x',
        ME,
        'cashier',
        'ip',
        'dev',
        viewerOf('cashier', B1),
      ),
    );
    expect(denied.repo.updateNote).not.toHaveBeenCalled();
    expect(denied.audit.log).not.toHaveBeenCalled();

    const ok = buildInvoices(ours);
    const res = await ok.service.updateNote(
      TENANT,
      'o1',
      ' new ',
      ME,
      'cashier',
      'ip',
      'dev',
      viewerOf('cashier', B1),
    );
    expect(res).toEqual({ id: 'o1', notes: 'new' });
    expect(ok.repo.updateNote).toHaveBeenCalledWith(TENANT, 'o1', 'new');
  });

  it('cancel denial equals the not-found response', async () => {
    const denied = buildInvoices(colleague);
    const missing = buildInvoices(null);
    const a = await thrown(
      denied.service.cancel(
        TENANT,
        'o1',
        dto,
        ME,
        'cashier',
        'ip',
        'dev',
        viewerOf('cashier', B1),
      ),
    );
    const b = await thrown(
      missing.service.cancel(
        TENANT,
        'o1',
        dto,
        ME,
        'cashier',
        'ip',
        'dev',
        viewerOf('cashier', B1),
      ),
    );
    expect(a.getResponse()).toEqual(b.getResponse());
  });
});

describe('GET /invoices/held/:id', () => {
  const heldRow = {
    ...colleague,
    held: true,
    held_by: OTHER,
    held_visibility: 'self',
  };

  it('private hold of a colleague -> 404 identical to a missing hold; no data read', async () => {
    const { service, repo } = buildInvoices(heldRow);
    const a = await thrown(
      service.getHeldOrder(TENANT, 'o1', viewerOf('cashier', B1)),
    );
    const missing = buildInvoices(null);
    const b = await thrown(
      missing.service.getHeldOrder(TENANT, 'o1', viewerOf('cashier', B1)),
    );
    expect(a.getResponse()).toEqual(b.getResponse());
    expect(repo.findById).not.toHaveBeenCalled();
  });

  it('own hold and shared hold are served; a shared hold of another branch is not', async () => {
    const own = { ...heldRow, held_by: ME };
    expect(
      await buildInvoices(own).service.getHeldOrder(
        TENANT,
        'o1',
        viewerOf('cashier', B1),
      ),
    ).toBeTruthy();
    const shared = { ...heldRow, held_visibility: 'all_cashiers' };
    expect(
      await buildInvoices(shared).service.getHeldOrder(
        TENANT,
        'o1',
        viewerOf('cashier', B1),
      ),
    ).toBeTruthy();
    const foreign = { ...shared, branch_id: B2 };
    expect(
      await thrown(
        buildInvoices(foreign).service.getHeldOrder(
          TENANT,
          'o1',
          viewerOf('cashier', B1),
        ),
      ),
    ).toBeInstanceOf(NotFoundException);
  });
});

describe('GET /invoices (list)', () => {
  it('queries with the viewer scope for every user and never reads or writes a cached page', async () => {
    const { service, repo } = buildInvoices(null);
    await service.findAll(
      TENANT,
      B1,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      viewerOf('cashier', B1, U_A),
    );
    await service.findAll(
      TENANT,
      B1,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      viewerOf('cashier', B1, U_B),
    );
    expect(repo.findAll).toHaveBeenCalledTimes(2);
    const view = (repo.findAll.mock.calls as unknown[][])[0][6] as {
      filter: { kind: string };
      userId: string;
    };
    expect(view.userId).toBe(U_A);
    expect(view.filter.kind).toBe('allow');
  });

  it('central whole-scope viewers are each answered by the database (no shared cached page)', async () => {
    const { service, repo } = buildInvoices(null);
    await service.findAll(
      TENANT,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      viewerOf('owner', null, U_A),
    );
    await service.findAll(
      TENANT,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      viewerOf('owner', null, U_B),
    );
    expect(repo.findAll).toHaveBeenCalledTimes(2);
  });

  it('a restricted user asking for another branch gets an empty list and no query', async () => {
    const { service, repo } = buildInvoices(null);
    const res = await service.findAll(
      TENANT,
      B2,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      viewerOf('owner', B1),
    );
    expect(res).toEqual([]);
    expect(repo.findAll).not.toHaveBeenCalled();
  });

  it('no viewer or no scope service -> empty list, no query', async () => {
    const a = buildInvoices(null);
    expect(await a.service.findAll(TENANT, B1)).toEqual([]);
    expect(a.repo.findAll).not.toHaveBeenCalled();
    const b = buildInvoices(null, { scope: undefined });
    expect(
      await b.service.findAll(
        TENANT,
        B1,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        viewerOf('owner', null),
      ),
    ).toEqual([]);
  });
});

describe('returns: GET / preview / create', () => {
  function buildReturns(
    row: ViewRow,
    scope: InvoiceViewScopeService | null = scopeService(),
  ) {
    const repo = {
      findViewRow: jest.fn().mockResolvedValue(row),
      orderInBranch: jest.fn().mockResolvedValue(true),
      findOpenShiftId: jest.fn().mockResolvedValue('s1'),
      callCreate: jest.fn().mockResolvedValue({
        dry_run: false,
        id: 'r1',
        net_amount: 9,
        tax_amount: 1,
        refund_total: 10,
        refund_cash: 10,
        refund_noncash: 0,
        refund_method: 'cash',
        lines: [],
      }),
      getOrderReturnInfo: jest.fn().mockResolvedValue({ order: { id: 'o1' } }),
    };
    const audit = { log: jest.fn().mockResolvedValue(undefined) };
    const cache = { delByPrefix: jest.fn().mockResolvedValue(undefined) };
    const zatca = { enabled: false, issueCreditNote: jest.fn() };
    const service = new SalesReturnsService(
      repo as never,
      audit as never,
      cache as never,
      zatca as never,
      scope ?? undefined,
    );
    return { service, repo, audit, cache };
  }
  const DTO = {
    reason: 'damaged',
    items: [{ order_item_id: 'oi', quantity: 1 }],
  } as never;
  const RT = new TenantContext(T);

  it('denied: no return data read, no return computed or recorded', async () => {
    const { service, repo, audit, cache } = buildReturns(colleague);
    const v = viewerOf('cashier', B1);
    await thrown(service.getForOrder(RT, 'o1', v));
    await thrown(service.preview(RT, 'o1', DTO, ME, v));
    await thrown(service.create(RT, 'o1', DTO, ME, 'cashier', 'ip', 'dev', v));
    expect(repo.getOrderReturnInfo).not.toHaveBeenCalled();
    expect(repo.findOpenShiftId).not.toHaveBeenCalled();
    expect(repo.callCreate).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
    expect(cache.delByPrefix).not.toHaveBeenCalled();
  });

  it('denial equals not-found for all three routes', async () => {
    const denied = buildReturns(colleague);
    const missing = buildReturns(null);
    const v = viewerOf('cashier', B1);
    for (const call of [
      (s: SalesReturnsService) => s.getForOrder(RT, 'o1', v),
      (s: SalesReturnsService) => s.preview(RT, 'o1', DTO, ME, v),
      (s: SalesReturnsService) =>
        s.create(RT, 'o1', DTO, ME, 'cashier', 'ip', 'dev', v),
    ]) {
      const a = await thrown(call(denied.service));
      const b = await thrown(call(missing.service));
      expect(a.getStatus()).toBe(b.getStatus());
      expect(a.getResponse()).toEqual(b.getResponse());
    }
  });

  it('allowed: the database function receives exactly the same arguments as before', async () => {
    const { service, repo, audit } = buildReturns(colleague);
    const v = viewerOf('manager', B1);
    const res = await service.create(
      RT,
      'o1',
      DTO,
      ME,
      'manager',
      'ip',
      'dev',
      v,
    );
    expect(res.refund_total).toBe(10);
    expect(repo.callCreate).toHaveBeenCalledWith({
      tenantId: T,
      orderId: 'o1',
      actorId: ME,
      shiftId: 's1',
      reason: 'damaged',
      items: [{ order_item_id: 'oi', quantity: 1 }],
      dryRun: false,
    });
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'invoice.return' }),
    );
    await service.preview(RT, 'o1', DTO, ME, v);
    expect(repo.callCreate).toHaveBeenLastCalledWith(
      expect.objectContaining({ dryRun: true }),
    );
  });

  it("a colleague's private parked cart cannot be returned or previewed, whatever the role; nothing is computed", async () => {
    const privateCart = {
      ...colleague,
      held: true,
      held_by: OTHER,
      held_visibility: 'self',
    };
    for (const v of [
      viewerOf('manager', B1),
      viewerOf('owner', B1),
      viewerOf('owner', null),
    ]) {
      const { service, repo, audit, cache } = buildReturns(privateCart);
      await thrown(service.getForOrder(RT, 'o1', v));
      await thrown(service.preview(RT, 'o1', DTO, ME, v));
      await thrown(service.create(RT, 'o1', DTO, ME, 'owner', 'ip', 'dev', v));
      expect(repo.getOrderReturnInfo).not.toHaveBeenCalled();
      expect(repo.callCreate).not.toHaveBeenCalled();
      expect(audit.log).not.toHaveBeenCalled();
      expect(cache.delByPrefix).not.toHaveBeenCalled();
    }
  });

  it('a manager of another branch cannot return or preview; no scope service means no access', async () => {
    const foreign = buildReturns(otherBranch);
    await thrown(
      foreign.service.preview(RT, 'o1', DTO, ME, viewerOf('manager', B1)),
    );
    expect(foreign.repo.callCreate).not.toHaveBeenCalled();
    const none = buildReturns(ours, null);
    await thrown(none.service.getForOrder(RT, 'o1', viewerOf('owner', null)));
    expect(none.repo.getOrderReturnInfo).not.toHaveBeenCalled();
  });
});

describe('parked carts (held orders): one privacy rule on GET /invoices/:id, GET /invoices/held/:id and every action', () => {
  const heldBase = {
    ...colleague,
    held: true,
    held_by: OTHER,
    held_visibility: 'self',
  };
  const privateOfColleague = heldBase;
  const sharedOfColleague = { ...heldBase, held_visibility: 'all_cashiers' };
  const mine = { ...ours, held: true, held_by: ME, held_visibility: 'self' };

  // every role the owner named: cashier, manager (view.branch), owner (view.all), restricted or central
  const VIEWERS: Array<[string, InvoiceViewer]> = [
    ['restricted cashier', viewerOf('cashier', B1)],
    ['restricted manager (view.branch)', viewerOf('manager', B1)],
    ['restricted owner (view.all)', viewerOf('owner', B1)],
    ['central manager (view.branch)', viewerOf('manager', null)],
    ['central owner (view.all)', viewerOf('owner', null)],
  ];

  it.each(VIEWERS)(
    '%s cannot open a colleague private cart: 404, identical to a missing one, no data read',
    async (_n, v) => {
      const denied = buildInvoices(privateOfColleague);
      const a = await thrown(denied.service.findById(TENANT, 'o1', v));
      const held = await thrown(denied.service.getHeldOrder(TENANT, 'o1', v));
      expect(denied.repo.findById).not.toHaveBeenCalled();
      const missing = buildInvoices(null);
      const b = await thrown(missing.service.findById(TENANT, 'o1', v));
      expect(a).toBeInstanceOf(NotFoundException);
      expect(a.getStatus()).toBe(b.getStatus());
      expect(a.getResponse()).toEqual(b.getResponse());
      expect(held).toBeInstanceOf(NotFoundException);
    },
  );

  it('the holder sees their own private cart on both routes', async () => {
    const v = viewerOf('cashier', B1);
    expect(
      await buildInvoices(mine).service.findById(TENANT, 'o1', v),
    ).toBeTruthy();
    expect(
      await buildInvoices(mine).service.getHeldOrder(TENANT, 'o1', v),
    ).toBeTruthy();
  });

  it.each(VIEWERS)(
    'a shared cart of a colleague is served to %s inside the branch scope, on both routes',
    async (_n, v) => {
      expect(
        await buildInvoices(sharedOfColleague).service.findById(
          TENANT,
          'o1',
          v,
        ),
      ).toBeTruthy();
      expect(
        await buildInvoices(sharedOfColleague).service.getHeldOrder(
          TENANT,
          'o1',
          v,
        ),
      ).toBeTruthy();
    },
  );

  it('a shared cart of another branch stays hidden from restricted users; another tenant from everyone', async () => {
    const foreign = { ...sharedOfColleague, branch_id: B2 };
    for (const v of [
      viewerOf('cashier', B1),
      viewerOf('manager', B1),
      viewerOf('owner', B1),
    ]) {
      expect(
        await thrown(buildInvoices(foreign).service.findById(TENANT, 'o1', v)),
      ).toBeInstanceOf(NotFoundException);
      expect(
        await thrown(
          buildInvoices(foreign).service.getHeldOrder(TENANT, 'o1', v),
        ),
      ).toBeInstanceOf(NotFoundException);
    }
    const otherTenantCart = { ...sharedOfColleague, tenant_id: 'ten-2' };
    expect(
      await thrown(
        buildInvoices(otherTenantCart).service.findById(
          TENANT,
          'o1',
          viewerOf('owner', null),
        ),
      ),
    ).toBeInstanceOf(NotFoundException);
  });

  it.each([
    ['private of colleague', privateOfColleague],
    ['shared of colleague', sharedOfColleague],
    ['mine', mine],
    ['private of colleague, other branch', { ...heldBase, branch_id: B2 }],
    ['legacy cart without a branch', { ...heldBase, branch_id: null }],
  ] as Array<[string, Record<string, unknown>]>)(
    'GET /invoices/:id and GET /invoices/held/:id answer the same for %s, for every viewer',
    async (_n, row) => {
      for (const [, v] of VIEWERS) {
        const byId = await buildInvoices(row)
          .service.findById(TENANT, 'o1', v)
          .then(
            () => true,
            () => false,
          );
        const byHeld = await buildInvoices(row)
          .service.getHeldOrder(TENANT, 'o1', v)
          .then(
            () => true,
            () => false,
          );
        expect(byId).toBe(byHeld);
      }
    },
  );

  it('cancel and note on someone else private cart do nothing: no write, no audit, no stock, no cache flush', async () => {
    const dto = { reason: 'r' } as never;
    for (const [, v] of VIEWERS) {
      const { service, repo, audit, cache } = buildInvoices(privateOfColleague);
      await thrown(
        service.cancel(TENANT, 'o1', dto, ME, 'owner', 'ip', 'dev', v),
      );
      await thrown(
        service.updateNote(TENANT, 'o1', 'x', ME, 'owner', 'ip', 'dev', v),
      );
      expect(repo.countReturns).not.toHaveBeenCalled();
      expect(repo.cancel).not.toHaveBeenCalled();
      expect(repo.cancelPooled).not.toHaveBeenCalled();
      expect(repo.reverseSaleStockDeduction).not.toHaveBeenCalled();
      expect(repo.updateNote).not.toHaveBeenCalled();
      expect(audit.log).not.toHaveBeenCalled();
      expect(cache.delByPrefix).not.toHaveBeenCalled();
    }
  });

  it('an allowed cancel of the holder own cart runs the unchanged financial path', async () => {
    const { service, repo, audit } = buildInvoices(mine);
    const res = await service.cancel(
      TENANT,
      'o1',
      { reason: 'r' },
      ME,
      'manager',
      'ip',
      'dev',
      viewerOf('manager', B1),
    );
    expect(res).toEqual({ id: 'o1', status: 'cancelled' });
    expect(repo.cancel).toHaveBeenCalledWith(TENANT, 'o1', ME, 'r');
    expect(repo.reverseSaleStockDeduction).toHaveBeenCalledWith(T, 'o1', ME);
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'invoice.cancel' }),
    );
  });
});

describe('invoice list is never served from a cache (database is the source of truth)', () => {
  const colleagueView = viewerOf('cashier', B1, U_B);
  const list = (
    s: InvoicesService,
    v: InvoiceViewer = colleagueView,
    tenant: TenantContext = TENANT,
    branch: string = B1,
  ) =>
    s.findAll(
      tenant,
      branch,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      v,
    );

  /** A database that answers for the colleague: the cart only while it is shared. */
  function withDatabase(b: ReturnType<typeof buildInvoices>) {
    const db = { visibility: 'all_cashiers' };
    b.repo.findAll.mockImplementation(() =>
      Promise.resolve(db.visibility === 'all_cashiers' ? [{ id: 'h1' }] : []),
    );
    b.repo.updateHeldVisibility.mockImplementation(
      (_t: unknown, _id: string, v: string) => {
        db.visibility = v;
        return Promise.resolve({ id: 'h1', held_visibility: v });
      },
    );
    return db;
  }

  it('every request goes to the database; the cache is neither read nor written', async () => {
    const { service, repo, cache } = buildInvoices(null);
    await list(service);
    await list(service);
    await list(service);
    expect(repo.findAll).toHaveBeenCalledTimes(3);
    expect(cache.get).not.toHaveBeenCalled();
    expect(cache.set).not.toHaveBeenCalled();
  });

  it('a stale cached page cannot be used: even a poisoned cache is ignored', async () => {
    const b = buildInvoices(null);
    withDatabase(b);
    b.cache.get.mockResolvedValue([{ id: 'h1', stale: true }]);
    await b.service.updateHeldVisibility(TENANT, 'h1', 'self' as never);
    expect(await list(b.service)).toEqual([]);
  });

  it('a cart switched from all_cashiers to self disappears from the colleague at the very next request', async () => {
    const b = buildInvoices(null);
    withDatabase(b);
    expect(await list(b.service)).toEqual([{ id: 'h1' }]);
    await b.service.updateHeldVisibility(TENANT, 'h1', 'self' as never);
    expect(await list(b.service)).toEqual([]);
    expect(await list(b.service)).toEqual([]);
    expect(await list(b.service, viewerOf('manager', B1, U_A))).toEqual([]); // not even a manager
  });

  it('a read in flight during the change cannot influence any later request', async () => {
    const b = buildInvoices(null);
    const db = withDatabase(b);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    b.repo.findAll.mockImplementation(async () => {
      const snapshot = db.visibility; // read now...
      await gate; // ...answered after the change
      return snapshot === 'all_cashiers' ? [{ id: 'h1' }] : [];
    });
    const slow = list(b.service);
    await b.service.updateHeldVisibility(TENANT, 'h1', 'self' as never);
    release();
    await slow;
    b.repo.findAll.mockImplementation(() =>
      Promise.resolve(db.visibility === 'all_cashiers' ? [{ id: 'h1' }] : []),
    );
    expect(await list(b.service)).toEqual([]); // nothing was stored by the slow reader
  });

  describe('Redis down: nothing depends on it', () => {
    it('the visibility change is applied and the list stays correct', async () => {
      const b = buildInvoices(null, { redisDown: true });
      withDatabase(b);
      expect(await list(b.service)).toEqual([{ id: 'h1' }]);
      await expect(
        b.service.updateHeldVisibility(TENANT, 'h1', 'self' as never),
      ).resolves.toEqual({ id: 'h1', held_visibility: 'self' });
      expect(await list(b.service)).toEqual([]); // no leak either
      expect(b.cache.get).not.toHaveBeenCalled();
    });

    it('parking a cart and cancelling a parked cart work and do not touch the cache', async () => {
      const b = buildInvoices(null, { redisDown: true });
      await expect(
        b.service.holdOrder(
          TENANT,
          {
            branch_id: B1,
            items: [
              { item_id: 'i1', item_name: 'x', quantity: 1, unit_price: 5 },
            ],
          },
          ME,
          'cashier',
        ),
      ).resolves.toBeDefined();
      await expect(
        b.service.cancelHeldOrder(TENANT, 'h1', ME, 'cashier'),
      ).resolves.toEqual({ id: 'h1', held: false });
      expect(b.cache.delByPrefix).not.toHaveBeenCalled();
    });
  });

  it('users, branches and tenants stay isolated: each request carries its own scope filter', async () => {
    const { service, repo } = buildInvoices(null);
    const t2 = new TenantContext('ten-2', B1);
    await list(service, viewerOf('cashier', B1, U_A));
    await list(service, viewerOf('cashier', B1, U_B));
    await list(service, viewerOf('cashier', B2, U_A), TENANT, B2);
    await list(
      service,
      { ...viewerOf('cashier', B1, U_A), tenantId: 'ten-2' },
      t2,
    );
    const calls = repo.findAll.mock.calls as unknown[][];
    expect(calls).toHaveLength(4);
    const scope = (i: number) =>
      calls[i][6] as { userId: string; filter: { branchId: string | null } };
    expect(scope(0).userId).toBe(U_A);
    expect(scope(1).userId).toBe(U_B);
    expect(scope(2).filter.branchId).toBe(B2);
    expect((calls[3][0] as TenantContext).tenantId).toBe('ten-2');
    // a viewer asking for a branch outside their scope reaches no data at all
    repo.findAll.mockClear();
    expect(
      await list(service, viewerOf('cashier', B1, U_A), TENANT, B2),
    ).toEqual([]);
    expect(repo.findAll).not.toHaveBeenCalled();
  });
});
