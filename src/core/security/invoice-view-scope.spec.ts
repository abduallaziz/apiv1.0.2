import { Logger } from '@nestjs/common';
import { BranchAuthorizationService } from './branch-authorization.service';
import {
  InvoiceViewScopeService,
  InvoiceViewer,
  ViewableOrder,
  toInvoiceViewer,
} from './invoice-view-scope';
import { resolveUserPermission } from '../permissions/permission-resolution.util';
import { JwtPayload } from '../../shared/types/jwt-payload.type';

jest.mock('../permissions/permission-resolution.util', () => ({
  resolveUserPermission: jest.fn(),
}));

const T = 't1';
const B1 = 'b1';
const B2 = 'b2';

const permissionMock = jest.mocked(resolveUserPermission);

/** Permissions the mocked guard decision grants; a key listed in `throwing` makes the lookup fail. */
function grant(keys: string[], throwing: string[] = []) {
  permissionMock.mockImplementation((_p, _l, _u, key: string) =>
    throwing.includes(key)
      ? Promise.reject(new Error('permission store down'))
      : Promise.resolve(keys.includes(key)),
  );
}

type ShiftChain = Record<
  'select' | 'eq' | 'is' | 'order' | 'limit',
  jest.Mock
> & { maybeSingle: jest.Mock };

/** supabase stub for the open-shift lookup: resolves to `shift` (or fails). */
function supabaseWith(
  shift: { branch_id: string | null } | null,
  fail = false,
) {
  const chain = {} as ShiftChain;
  for (const m of ['select', 'eq', 'is', 'order', 'limit'] as const) {
    chain[m] = jest.fn(() => chain);
  }
  chain.maybeSingle = jest.fn(() =>
    fail
      ? Promise.reject(new Error('db down'))
      : Promise.resolve({ data: shift, error: null }),
  );
  return { from: jest.fn(() => chain), chain };
}

function build(
  shift: { branch_id: string | null } | null = null,
  fail = false,
  branchAuthorization: Pick<
    BranchAuthorizationService,
    'authorizeRecordAccess'
  > = new BranchAuthorizationService({} as never),
) {
  const sb = supabaseWith(shift, fail);
  const svc = new InvoiceViewScopeService(
    {} as never,
    branchAuthorization as BranchAuthorizationService,
    sb as never,
  );
  return { svc, sb };
}

function jwt(sub: string, branch: string | null): JwtPayload {
  return {
    sub,
    email: 'x@example.test',
    role: 'cashier',
    tenant_id: T,
    session_id: 's1',
    business_type: null,
    activity: null,
    branch_id: branch,
  };
}

function viewer(
  over: {
    userId?: string;
    branch?: string | null;
    ctx?: string | null;
    tenantId?: string | null;
  } = {},
): InvoiceViewer {
  const userId = over.userId ?? 'u1';
  return {
    tenantId: over.tenantId === undefined ? T : over.tenantId,
    userId,
    user: jwt(userId, over.branch ?? null),
    isolatedBranchId: over.ctx ?? null,
  };
}

const order = (over: ViewableOrder = {}): ViewableOrder => ({
  branch_id: B1,
  cashier_id: 'other',
  table_id: null,
  ...over,
});

beforeEach(() => {
  permissionMock.mockReset();
  grant([]);
});

describe('InvoiceViewScopeService — tenant', () => {
  it('denies without a tenant, a user or an order', async () => {
    const { svc } = build();
    expect(
      await svc.canView(
        viewer({ tenantId: null }),
        order({ cashier_id: 'u1' }),
      ),
    ).toBe(false);
    expect(await svc.canView(viewer(), null)).toBe(false);
    expect(
      await svc.canView(
        { ...viewer(), userId: '' },
        order({ cashier_id: 'u1' }),
      ),
    ).toBe(false);
  });

  it('denies a loaded row that belongs to another tenant, whatever the permissions', async () => {
    grant(['invoice.view.all', 'invoice.view.branch', 'tables.manage']);
    const { svc } = build({ branch_id: B1 });
    const foreign = order({ tenant_id: 'tenant-b', cashier_id: 'u1' });
    expect(await svc.canView(viewer(), foreign)).toBe(false);
    expect(await svc.canView(viewer(), foreign, 'branch')).toBe(false);
    expect(
      await svc.canView(viewer(), order({ tenant_id: T, cashier_id: 'u1' })),
    ).toBe(true);
  });
});

describe('InvoiceViewScopeService — branch is decided before permissions', () => {
  it('a restricted user never leaves their branch, even with invoice.view.all', async () => {
    grant(['invoice.view.all', 'invoice.view.branch']);
    const { svc } = build();
    expect(
      await svc.canView(viewer({ branch: B1 }), order({ branch_id: B2 })),
    ).toBe(false);
    expect(
      await svc.canView(viewer({ branch: B1 }), order({ branch_id: B1 })),
    ).toBe(true);
  });

  it('a restricted user cannot see another branch even as the order owner', async () => {
    expect(
      await build().svc.canView(
        viewer({ branch: B1 }),
        order({ branch_id: B2, cashier_id: 'u1' }),
      ),
    ).toBe(false);
  });

  it('a central user (no branch) reaches every branch within their scope', async () => {
    grant(['invoice.view.all']);
    const { svc } = build();
    expect(await svc.canView(viewer(), order({ branch_id: B1 }))).toBe(true);
    expect(await svc.canView(viewer(), order({ branch_id: B2 }))).toBe(true);
  });

  it('a central user without view.all/branch only sees their own orders', async () => {
    const { svc } = build();
    expect(await svc.canView(viewer(), order({ branch_id: B2 }))).toBe(false);
    expect(
      await svc.canView(viewer(), order({ branch_id: B2, cashier_id: 'u1' })),
    ).toBe(true);
  });

  it('under branch isolation the context branch binds everyone, central users included', async () => {
    grant(['invoice.view.all']);
    const { svc } = build();
    expect(
      await svc.canView(viewer({ ctx: B1 }), order({ branch_id: B2 })),
    ).toBe(false);
    expect(
      await svc.canView(viewer({ ctx: B1 }), order({ branch_id: B1 })),
    ).toBe(true);
  });

  it('a non-isolated tenant still restricts a branch-bound user (the production case)', async () => {
    grant(['invoice.view.branch']);
    const { svc } = build();
    expect(
      await svc.canView(
        viewer({ branch: B1, ctx: null }),
        order({ branch_id: B2 }),
      ),
    ).toBe(false);
  });
});

describe('InvoiceViewScopeService — orders with no branch', () => {
  it('a restricted user sees one only if it is theirs; it is never assigned to a branch', async () => {
    grant(['invoice.view.all', 'invoice.view.branch']);
    const { svc } = build();
    const legacy = order({ branch_id: null });
    expect(await svc.canView(viewer({ branch: B1 }), legacy)).toBe(false);
    expect(
      await svc.canView(viewer({ branch: B1 }), {
        ...legacy,
        cashier_id: 'u1',
      }),
    ).toBe(true);
    expect(await svc.canView(viewer({ ctx: B1 }), legacy)).toBe(false);
    expect(legacy.branch_id).toBeNull();
  });

  it('a central user sees one according to their permissions', async () => {
    const { svc } = build();
    expect(await svc.canView(viewer(), order({ branch_id: null }))).toBe(false);
    grant(['invoice.view.all']);
    expect(await svc.canView(viewer(), order({ branch_id: null }))).toBe(true);
  });

  it('kitchen mode: a restricted user still needs ownership for a branchless order', async () => {
    const { svc } = build();
    expect(
      await svc.canView(
        viewer({ branch: B1 }),
        order({ branch_id: null }),
        'branch',
      ),
    ).toBe(false);
    expect(
      await svc.canView(
        viewer({ branch: B1 }),
        order({ branch_id: null, cashier_id: 'u1' }),
        'branch',
      ),
    ).toBe(true);
  });
});

describe('InvoiceViewScopeService — invoice scope inside the branch', () => {
  it("the cashier sees their own invoice but not a colleague's", async () => {
    const { svc } = build();
    expect(
      await svc.canView(viewer({ branch: B1 }), order({ cashier_id: 'u1' })),
    ).toBe(true);
    expect(
      await svc.canView(viewer({ branch: B1 }), order({ cashier_id: 'u2' })),
    ).toBe(false);
  });

  it("invoice.view.branch and invoice.view.all see colleagues' invoices inside the branch", async () => {
    const { svc } = build();
    grant(['invoice.view.branch']);
    expect(await svc.canView(viewer({ branch: B1 }), order())).toBe(true);
    grant(['invoice.view.all']);
    expect(await svc.canView(viewer({ branch: B1 }), order())).toBe(true);
  });

  it("a colleague's non-table order is not opened by tables.manage", async () => {
    grant(['tables.manage']);
    expect(
      await build().svc.canView(
        viewer({ branch: B1 }),
        order({ table_id: null }),
      ),
    ).toBe(false);
  });
});

describe('InvoiceViewScopeService — dine-in table exception', () => {
  const table = (over: ViewableOrder = {}) =>
    order({ table_id: 'tb1', cashier_id: 'cashierA', ...over });

  it('cashier B (tables.manage, same branch) sees the table order cashier A opened', async () => {
    grant(['tables.manage']);
    expect(
      await build().svc.canView(
        viewer({ userId: 'cashierB', branch: B1 }),
        table(),
      ),
    ).toBe(true);
  });

  it('needs tables.manage', async () => {
    expect(
      await build().svc.canView(
        viewer({ userId: 'cashierB', branch: B1 }),
        table(),
      ),
    ).toBe(false);
  });

  it('never opens a table order of another branch', async () => {
    grant(['tables.manage']);
    expect(
      await build().svc.canView(
        viewer({ userId: 'cashierB', branch: B1 }),
        table({ branch_id: B2 }),
      ),
    ).toBe(false);
  });

  it("a central cashier needs an open shift, and only gets the shift's branch", async () => {
    grant(['tables.manage']);
    const central = viewer({ userId: 'cashierB' });
    expect(await build({ branch_id: B1 }).svc.canView(central, table())).toBe(
      true,
    );
    expect(
      await build({ branch_id: B1 }).svc.canView(
        central,
        table({ branch_id: B2 }),
      ),
    ).toBe(false);
    expect(await build(null).svc.canView(central, table())).toBe(false);
    expect(await build({ branch_id: null }).svc.canView(central, table())).toBe(
      false,
    );
  });

  it("a central cashier's open-shift lookup is scoped to the tenant and to themselves", async () => {
    grant(['tables.manage']);
    const { svc, sb } = build({ branch_id: B1 });
    await svc.canView(viewer({ userId: 'cashierB' }), table());
    expect(sb.from).toHaveBeenCalledWith('shifts');
    expect(sb.chain.eq).toHaveBeenCalledWith('tenant_id', T);
    expect(sb.chain.eq).toHaveBeenCalledWith('cashier_id', 'cashierB');
    expect(sb.chain.eq).toHaveBeenCalledWith('status', 'open');
  });

  it('a restricted user does not need a shift, so no shift lookup is made', async () => {
    grant(['tables.manage']);
    const { svc, sb } = build(null);
    expect(
      await svc.canView(viewer({ userId: 'cashierB', branch: B1 }), table()),
    ).toBe(true);
    expect(sb.from).not.toHaveBeenCalled();
  });

  it('an order with no branch never gets the table exception', async () => {
    grant(['tables.manage']);
    expect(
      await build({ branch_id: B1 }).svc.canView(
        viewer({ userId: 'cashierB' }),
        table({ branch_id: null }),
      ),
    ).toBe(false);
  });

  it('a failing shift lookup denies', async () => {
    grant(['tables.manage']);
    expect(
      await build(null, true).svc.canView(
        viewer({ userId: 'cashierB' }),
        table(),
      ),
    ).toBe(false);
  });
});

describe('InvoiceViewScopeService — fails closed', () => {
  it('a failing permission lookup narrows to "own invoices"', async () => {
    grant([], ['invoice.view.all', 'invoice.view.branch', 'tables.manage']);
    const { svc } = build({ branch_id: B1 });
    expect(
      await svc.canView(viewer({ branch: B1 }), order({ cashier_id: 'u1' })),
    ).toBe(true);
    expect(
      await svc.canView(viewer({ branch: B1 }), order({ cashier_id: 'u2' })),
    ).toBe(false);
    expect(
      await svc.canView(
        viewer({ branch: B1 }),
        order({ cashier_id: 'u2', table_id: 'tb' }),
      ),
    ).toBe(false);
  });

  it('a failing view.all lookup does not hide what view.branch grants', async () => {
    grant(['invoice.view.branch'], ['invoice.view.all']);
    expect(await build().svc.canView(viewer({ branch: B1 }), order())).toBe(
      true,
    );
  });

  it('an unexpected error in the branch check denies, even for the owner', async () => {
    const { svc } = build(null, false, {
      authorizeRecordAccess: jest.fn().mockRejectedValue(new Error('boom')),
    });
    expect(
      await svc.canView(viewer({ branch: B1 }), order({ cashier_id: 'u1' })),
    ).toBe(false);
  });

  it('a denied branch check is final: no permission is consulted afterwards', async () => {
    grant(['invoice.view.all']);
    const { svc } = build();
    await svc.canView(viewer({ branch: B1 }), order({ branch_id: B2 }));
    expect(permissionMock).not.toHaveBeenCalled();
  });

  it('denials are not logged with order data', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const { svc } = build();
    await svc.canView(
      viewer({ branch: B1 }),
      order({ branch_id: B2, cashier_id: 'secret-cashier' }),
    );
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe('InvoiceViewScopeService — kitchen mode (tenant + branch only)', () => {
  it("prints colleagues' orders inside the branch without ownership or permissions", async () => {
    expect(
      await build().svc.canView(
        viewer({ branch: B1 }),
        order({ cashier_id: 'u2' }),
        'branch',
      ),
    ).toBe(true);
    expect(permissionMock).not.toHaveBeenCalled();
  });
  it('never crosses a branch', async () => {
    grant(['invoice.view.all']);
    expect(
      await build().svc.canView(
        viewer({ branch: B1 }),
        order({ branch_id: B2 }),
        'branch',
      ),
    ).toBe(false);
  });
  it('a central user prints any branch of the tenant', async () => {
    expect(
      await build().svc.canView(viewer(), order({ branch_id: B2 }), 'branch'),
    ).toBe(true);
  });
});

describe('toInvoiceViewer', () => {
  it('only carries the context branch under isolation', () => {
    const user = jwt('u1', B1);
    expect(
      toInvoiceViewer({ tenantId: T, branchId: B1, isolated: true }, user)
        .isolatedBranchId,
    ).toBe(B1);
    expect(
      toInvoiceViewer({ tenantId: T, branchId: B1, isolated: false }, user)
        .isolatedBranchId,
    ).toBeNull();
    expect(
      toInvoiceViewer({ tenantId: T, branchId: null, isolated: true }, user)
        .isolatedBranchId,
    ).toBeNull();
  });
});
