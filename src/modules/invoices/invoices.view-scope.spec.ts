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
import { RedisCacheService } from '../../core/cache/redis-cache.service';
import { FakeRedis } from '../../core/cache/testing/fake-redis';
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
  // the REAL cache service (versioned namespaces) over an in-memory Redis stand-in
  const fake = new FakeRedis();
  const cache = new RedisCacheService(fake.asRedis());
  const delSpy = jest.spyOn(cache, 'delByPrefix');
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
    cache,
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
  return { service, repo, audit, cache, fake, delSpy };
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
    const { service, repo, audit, delSpy } = buildInvoices(colleague);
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
    expect(delSpy).not.toHaveBeenCalled();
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
  it("queries with the viewer scope and never serves one user's cached page to another", async () => {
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

  it('central whole-scope viewers share one cached page', async () => {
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
    expect(repo.findAll).toHaveBeenCalledTimes(1);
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
      const { service, repo, audit, delSpy } =
        buildInvoices(privateOfColleague);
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
      expect(delSpy).not.toHaveBeenCalled();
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

describe('invoice list cache around parked carts', () => {
  const PREFIX = `invoices:list:tenant:${T}:`;
  const colleagueView = viewerOf('cashier', B1, U_B);
  const list = (s: InvoicesService) =>
    s.findAll(
      TENANT,
      B1,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      colleagueView,
    );

  it('switching a cart from shared to private empties every cached page at once, with no stale leak', async () => {
    const { service, repo, delSpy } = buildInvoices(null);
    let visibility = 'all_cashiers';
    // what the database would answer for the colleague: the cart only while it is shared
    repo.findAll.mockImplementation(() =>
      Promise.resolve(visibility === 'all_cashiers' ? [{ id: 'h1' }] : []),
    );
    repo.updateHeldVisibility.mockImplementation(
      (_t: unknown, _id: string, v: string) => {
        visibility = v;
        return Promise.resolve({ id: 'h1', held_visibility: v });
      },
    );

    expect(await list(service)).toEqual([{ id: 'h1' }]);
    expect(await list(service)).toEqual([{ id: 'h1' }]); // served from cache
    expect(repo.findAll).toHaveBeenCalledTimes(1);

    await service.updateHeldVisibility(TENANT, 'h1', 'self' as never);
    expect(delSpy).toHaveBeenCalledWith(PREFIX);

    expect(await list(service)).toEqual([]); // not the stored page
    expect(repo.findAll).toHaveBeenCalledTimes(2);
  });

  it('parking a cart and cancelling a parked cart also flush the cached pages', async () => {
    const { service, delSpy } = buildInvoices(null);
    await service.holdOrder(
      TENANT,
      {
        branch_id: B1,
        items: [{ item_id: 'i1', item_name: 'x', quantity: 1, unit_price: 5 }],
      },
      ME,
      'cashier',
    );
    expect(delSpy).toHaveBeenCalledWith(PREFIX);
    delSpy.mockClear();
    await service.cancelHeldOrder(TENANT, 'h1', ME, 'cashier');
    expect(delSpy).toHaveBeenCalledWith(PREFIX);
  });

  it('a private cart is never served from one user cached page to another', async () => {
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
  });
});

// ---------------------------------------------------------------------------------------------
// Versioned list cache: a read that overlaps a privacy change can never re-store a stale page,
// and every Redis failure ends in "read the database", never in a stale page.
// Real RedisCacheService + real InvoicesService over a shared in-memory Redis stand-in
// (several service instances on one FakeRedis = several app instances on one Redis).
// ---------------------------------------------------------------------------------------------
describe('invoice list cache: versioned fence against stale pages', () => {
  const view = (userId: string, branch: string | null = B1) =>
    viewerOf('cashier', branch, userId);
  const list = (
    s: InvoicesService,
    v: InvoiceViewer,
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
  const isPage = (k: string) => k.startsWith('invoices:list:tenant:');

  /** One shared "database" for the colleague's cart + N app instances on one Redis. */
  function world() {
    const db = { visibility: 'all_cashiers' };
    let gate: Promise<void> | null = null;
    const readerStarted: Array<() => void> = [];
    const first = buildInvoices(null);
    const fake = first.fake;
    const wire = (b: ReturnType<typeof buildInvoices>) => {
      b.repo.findAll.mockImplementation(async () => {
        const snapshot = db.visibility; // the database is read HERE...
        readerStarted.splice(0).forEach((f) => f());
        const pending = gate;
        if (pending !== null) await pending; // ...and the answer reaches the cache later
        return snapshot === 'all_cashiers' ? [{ id: 'h1' }] : [];
      });
      b.repo.updateHeldVisibility.mockImplementation(
        (_t: unknown, _id: string, v: string) => {
          db.visibility = v;
          return Promise.resolve({ id: 'h1', held_visibility: v });
        },
      );
      return b;
    };
    const instances = [wire(first)];
    const addInstance = () => {
      const b = buildInvoices(null);
      // same Redis, new process
      const cache = new RedisCacheService(fake.asRedis());
      (b.service as unknown as { cache: RedisCacheService }).cache = cache;
      const wired = wire(b);
      instances.push(wired);
      return wired;
    };
    return {
      db,
      fake,
      instances,
      addInstance,
      hold: () => {
        let release!: () => void;
        gate = new Promise<void>((r) => (release = r));
        return () => {
          gate = null;
          release();
        };
      },
      nextReaderStarts: () => new Promise<void>((r) => readerStarted.push(r)),
      privatize: (i = 0) =>
        instances[i].service.updateHeldVisibility(
          TENANT,
          'h1',
          'self' as never,
        ),
    };
  }

  it('reproduces the old race: a read that started before the change and ends after it cannot poison later reads', async () => {
    const w = world();
    const v = view(U_B);
    const release = w.hold();
    const started = w.nextReaderStarts();
    const slow = list(w.instances[0].service, v); // reads "shared", then waits
    await started;
    await w.privatize(); // DB = self, fence run
    release();
    // that concurrent request may answer with what it read...
    expect(await slow).toEqual([{ id: 'h1' }]);
    // ...but it must NOT have left that page where the next request finds it
    expect(await list(w.instances[0].service, v)).toEqual([]);
    expect(await list(w.instances[0].service, v)).toEqual([]);
  });

  it('many reads overlapping the change: none of them survives it, for any user', async () => {
    const w = world();
    const users = [U_A, U_B, ME, OTHER].map((u) => view(u));
    const release = w.hold();
    const started = w.nextReaderStarts();
    const readers = users.map((v) => list(w.instances[0].service, v));
    await started;
    await w.privatize();
    release();
    await Promise.all(readers);
    for (const v of users)
      expect(await list(w.instances[0].service, v)).toEqual([]);
  });

  it('readers that run DURING the change are not cached at all and see the database', async () => {
    const w = world();
    const v = view(U_B);
    const holdAfterBegin = jest.spyOn(
      w.instances[0].repo,
      'updateHeldVisibility',
    );
    let during: unknown;
    holdAfterBegin.mockImplementation(async () => {
      // the fence is already up here: a reader now must bypass the cache entirely
      during = await list(w.instances[0].service, v);
      w.db.visibility = 'self';
      return { id: 'h1', held_visibility: 'self' };
    });
    await w.privatize();
    expect(during).toEqual([{ id: 'h1' }]); // DB still said shared at that instant
    expect(w.fake.keys().filter(isPage)).toEqual([]); // and it stored nothing
    expect(await list(w.instances[0].service, v)).toEqual([]);
  });

  it('concurrent privacy changes and readers settle on a fresh, cacheable state', async () => {
    const w = world();
    const v = view(U_B);
    await list(w.instances[0].service, v);
    await Promise.all([
      w.privatize(),
      w.privatize(),
      w.privatize(),
      list(w.instances[0].service, v),
      list(w.instances[0].service, v),
    ]);
    expect(w.fake.keys().some((k) => k.startsWith('cachepend:'))).toBe(false);
    expect(await list(w.instances[0].service, v)).toEqual([]);
    const calls = w.instances[0].repo.findAll.mock.calls.length;
    await list(w.instances[0].service, v);
    expect(w.instances[0].repo.findAll.mock.calls.length).toBe(calls); // cached again
  });

  it('shared -> private: the next read of every user is empty (no page of the old version is reachable)', async () => {
    const w = world();
    const [a, b] = [view(U_A), view(U_B)];
    expect(await list(w.instances[0].service, a)).toEqual([{ id: 'h1' }]);
    expect(await list(w.instances[0].service, b)).toEqual([{ id: 'h1' }]);
    await w.privatize();
    expect(await list(w.instances[0].service, a)).toEqual([]);
    expect(await list(w.instances[0].service, b)).toEqual([]);
  });

  it('keys and versions never cross users, branches or tenants', async () => {
    const w = world();
    const svc = w.instances[0].service;
    await list(svc, view(U_A));
    await list(svc, view(U_B));
    await list(svc, view(U_A, B2), TENANT, B2);
    const t2 = new TenantContext('ten-2', B1);
    await svc.findAll(
      t2,
      B1,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { ...viewerOf('cashier', B1, U_A), tenantId: 'ten-2' },
    );
    const pages = w.fake.keys().filter(isPage);
    expect(new Set(pages).size).toBe(4);
    expect(pages.filter((k) => k.includes(`tenant:${T}:`))).toHaveLength(3);
    expect(pages.filter((k) => k.includes(':tenant:ten-2:'))).toHaveLength(1);
    // another tenant's change bumps only ITS version: tenant 1 pages stay valid and served
    const before = w.instances[0].repo.findAll.mock.calls.length;
    await svc.updateHeldVisibility(t2, 'x', 'self' as never);
    await list(svc, view(U_A));
    expect(w.instances[0].repo.findAll.mock.calls.length).toBe(before);
  });

  describe('Redis failures: always the database, never a stale page', () => {
    it('version cannot be read: every request reads the database, nothing is read from or written to the cache', async () => {
      const w = world();
      const v = view(U_B);
      await list(w.instances[0].service, v); // a page exists
      const pagesBefore = w.fake.keys().filter(isPage);
      w.fake.failCommands.add('hmget');
      const n = w.instances[0].repo.findAll.mock.calls.length;
      await list(w.instances[0].service, v);
      await list(w.instances[0].service, v);
      expect(w.instances[0].repo.findAll.mock.calls.length).toBe(n + 2);
      expect(w.fake.keys().filter(isPage)).toEqual(pagesBefore); // nothing new stored
    });

    it('the version increment fails: the privacy change is NOT applied (503) and the database is untouched', async () => {
      const w = world();
      const v = view(U_B);
      await list(w.instances[0].service, v);
      w.fake.failCommands.add('hincrby');
      await expect(w.privatize()).rejects.toThrow(/cannot be changed/);
      expect(w.instances[0].repo.updateHeldVisibility).not.toHaveBeenCalled();
      expect(w.db.visibility).toBe('all_cashiers');
      // nothing stale can exist: DB and cache still agree
      w.fake.failCommands.clear();
      expect(await list(w.instances[0].service, v)).toEqual([{ id: 'h1' }]);
    });

    it('Redis is down for the whole change: refused (503), database untouched, consistent after recovery', async () => {
      const w = world();
      const v = view(U_B);
      await list(w.instances[0].service, v);
      w.fake.down = true;
      await expect(w.privatize()).rejects.toThrow(/cannot be changed/);
      expect(w.db.visibility).toBe('all_cashiers');
      expect(await list(w.instances[0].service, v)).toEqual([{ id: 'h1' }]); // DB read
      w.fake.down = false;
      expect(await list(w.instances[0].service, v)).toEqual([{ id: 'h1' }]);
    });

    it('Redis goes down AFTER the fence went up: the old page cannot come back when Redis returns', async () => {
      const w = world();
      const v = view(U_B);
      await list(w.instances[0].service, v); // old page cached under the old version
      const oldPages = w.fake.keys().filter(isPage);
      w.instances[0].repo.updateHeldVisibility.mockImplementation(() => {
        w.db.visibility = 'self';
        w.fake.down = true; // outage hits before the fence can be released
        return Promise.resolve({ id: 'h1', held_visibility: 'self' });
      });
      await w.privatize(); // the change itself succeeded (DB is the truth)
      expect(w.db.visibility).toBe('self');
      expect(await list(w.instances[0].service, v)).toEqual([]); // outage: database
      w.fake.down = false; // Redis comes back with the fence still marked in flight
      expect(await list(w.instances[0].service, v)).toEqual([]); // still not cached, DB again
      expect(w.fake.keys().filter(isPage)).toEqual(oldPages); // the old page only waits to expire
      w.fake.advance(121_000); // the marker expires on its own
      expect(await list(w.instances[0].service, v)).toEqual([]); // fresh page, correct content
      expect(await list(w.instances[0].service, v)).toEqual([]);
    });

    it('the version key is lost (eviction / flush / expiry) while old pages remain: they are not served', async () => {
      const w = world();
      const v = view(U_B);
      expect(await list(w.instances[0].service, v)).toEqual([{ id: 'h1' }]);
      w.db.visibility = 'self'; // changed while the cache could not be told (e.g. before this release)
      w.fake.lose((k) => k.startsWith('cachever:'));
      expect(await list(w.instances[0].service, v)).toEqual([]); // new random epoch, old page unreachable
    });

    it('the version key is lost AND bumped back to the same counter: still a different version', async () => {
      const w = world();
      const v = view(U_B);
      await list(w.instances[0].service, v);
      const old = w.fake.keys().filter(isPage)[0];
      w.fake.lose((k) => k.startsWith('cachever:'));
      await list(w.instances[0].service, v);
      expect(
        w.fake
          .keys()
          .filter(isPage)
          .filter((k) => k !== old),
      ).toHaveLength(1);
    });

    it('a restart changes nothing: state is in Redis, not in the process', async () => {
      const w = world();
      const v = view(U_B);
      await list(w.instances[0].service, v);
      const restarted = w.addInstance(); // a brand-new process
      const n = restarted.repo.findAll.mock.calls.length;
      expect(await list(restarted.service, v)).toEqual([{ id: 'h1' }]);
      expect(restarted.repo.findAll.mock.calls.length).toBe(n); // served from the shared cache
      await w.privatize(1);
      expect(await list(w.instances[0].service, v)).toEqual([]); // the old process sees it too
    });
  });

  describe('several app instances on one Redis', () => {
    it('a change made on instance 2 is visible on instance 1 immediately', async () => {
      const w = world();
      const second = w.addInstance();
      const v = view(U_B);
      expect(await list(w.instances[0].service, v)).toEqual([{ id: 'h1' }]);
      await second.service.updateHeldVisibility(TENANT, 'h1', 'self' as never);
      expect(await list(w.instances[0].service, v)).toEqual([]);
      expect(await list(second.service, v)).toEqual([]);
    });

    it('a read in flight on instance 1 cannot poison instance 2 after instance 2 made the change', async () => {
      const w = world();
      const second = w.addInstance();
      const v = view(U_B);
      const release = w.hold();
      const started = w.nextReaderStarts();
      const slow = list(w.instances[0].service, v);
      await started;
      await second.service.updateHeldVisibility(TENANT, 'h1', 'self' as never);
      release();
      await slow;
      expect(await list(second.service, v)).toEqual([]);
      expect(await list(w.instances[0].service, v)).toEqual([]);
    });
  });

  describe('no regression in ordinary operation', () => {
    it('repeated reads hit the cache; Redis calls per request are bounded', async () => {
      const w = world();
      const v = view(U_B);
      await list(w.instances[0].service, v); // miss: version(1) + get + set
      const afterMiss = w.fake.calls.length;
      await list(w.instances[0].service, v); // hit: version(1 transaction) + get
      const hit = w.fake.calls.slice(afterMiss);
      expect(w.instances[0].repo.findAll).toHaveBeenCalledTimes(1);
      expect(hit.filter((c) => c === 'exec')).toHaveLength(1);
      expect(hit.filter((c) => c === 'get')).toHaveLength(1);
      expect(hit.length).toBeLessThanOrEqual(5); // exec + its 2 queued commands + get
    });

    it('an ordinary invoice change still empties the cached pages (version bump)', async () => {
      const w = world();
      const v = view(U_B);
      await list(w.instances[0].service, v);
      await w.instances[0].service.holdOrder(
        TENANT,
        {
          branch_id: B1,
          items: [
            { item_id: 'i1', item_name: 'x', quantity: 1, unit_price: 5 },
          ],
        },
        ME,
        'cashier',
      );
      await list(w.instances[0].service, v);
      expect(w.instances[0].repo.findAll).toHaveBeenCalledTimes(2);
    });

    it('an ordinary invalidation that cannot bump never throws (as before)', async () => {
      const w = world();
      w.fake.failCommands.add('hincrby');
      await expect(
        w.instances[0].service.cancelHeldOrder(TENANT, 'h1', ME, 'cashier'),
      ).resolves.toBeDefined();
    });
  });
});
