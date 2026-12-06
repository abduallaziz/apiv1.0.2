import { BranchAuthorizationService } from './branch-authorization.service';
import {
  InvoiceViewScopeService,
  InvoiceViewer,
  toInvoiceViewer,
} from './invoice-view-scope';

jest.mock('../permissions/permission-resolution.util', () => ({
  resolveUserPermission: jest.fn(),
}));
import { resolveUserPermission } from '../permissions/permission-resolution.util';

const T = 't1';
const B1 = 'b1';
const B2 = 'b2';

/** Permissions the mocked guard decision grants; a key listed in `throwing` makes the lookup fail. */
function grant(keys: string[], throwing: string[] = []) {
  (resolveUserPermission as jest.Mock).mockImplementation(
    async (_p, _l, _u, key: string) => {
      if (throwing.includes(key)) throw new Error('permission store down');
      return keys.includes(key);
    },
  );
}

/** supabase stub for the open-shift lookup: resolves to `shift` (or an error). */
function supabaseWith(
  shift: { branch_id: string | null } | null,
  fail = false,
) {
  const chain: any = {};
  for (const m of ['select', 'eq', 'is', 'order', 'limit'])
    chain[m] = jest.fn(() => chain);
  chain.maybeSingle = jest.fn(async () =>
    fail ? Promise.reject(new Error('db down')) : { data: shift, error: null },
  );
  return { from: jest.fn(() => chain), chain };
}

function build(
  shift: { branch_id: string | null } | null = null,
  fail = false,
) {
  const sb = supabaseWith(shift, fail);
  const svc = new InvoiceViewScopeService(
    {} as never,
    new BranchAuthorizationService({} as never),
    sb as never,
  );
  return { svc, sb };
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
    user: {
      sub: userId,
      email: 'x',
      role: 'cashier',
      tenant_id: T,
      session_id: 's',
      business_type: null,
      activity: null,
      branch_id: over.branch ?? null,
    },
    isolatedBranchId: over.ctx ?? null,
  };
}

const order = (over: Record<string, unknown> = {}) => ({
  branch_id: B1,
  cashier_id: 'other',
  table_id: null,
  ...over,
});

beforeEach(() => {
  (resolveUserPermission as jest.Mock).mockReset();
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
    expect(await svc.canView({ ...viewer(), userId: undefined }, order())).toBe(
      false,
    );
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
  const table = (over: Record<string, unknown> = {}) =>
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
    expect(
      await build({ branch_id: B1 }).svc.canView(
        viewer({ userId: 'cashierB' }),
        table(),
      ),
    ).toBe(true);
    expect(
      await build({ branch_id: B1 }).svc.canView(
        viewer({ userId: 'cashierB' }),
        table({ branch_id: B2 }),
      ),
    ).toBe(false);
    expect(
      await build(null).svc.canView(viewer({ userId: 'cashierB' }), table()),
    ).toBe(false);
    expect(
      await build({ branch_id: null }).svc.canView(
        viewer({ userId: 'cashierB' }),
        table(),
      ),
    ).toBe(false);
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

  it('an unexpected error in the branch check denies', async () => {
    const { svc } = build();
    (svc as any).branchAuthorization = {
      authorizeRecordAccess: jest.fn().mockRejectedValue(new Error('boom')),
    };
    expect(
      await svc.canView(viewer({ branch: B1 }), order({ cashier_id: 'u1' })),
    ).toBe(false);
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
    const user = { sub: 'u1', branch_id: B1 } as any;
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
