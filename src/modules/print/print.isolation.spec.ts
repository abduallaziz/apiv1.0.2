import { NotFoundException } from '@nestjs/common';
import { REQUIRE_PERMISSION_KEY } from '../../core/permissions/require-permission.decorator';
import { BranchAuthorizationService } from '../../core/security/branch-authorization.service';
import {
  InvoiceViewScopeService,
  toInvoiceViewer,
} from '../../core/security/invoice-view-scope';
import { TenantContext } from '../../core/tenant/tenant.context';
import { PrintController } from './print.controller';
import { PrintService } from './print.service';

jest.mock('../../core/permissions/permission-resolution.util', () => ({
  resolveUserPermission: jest.fn(),
}));
import { resolveUserPermission } from '../../core/permissions/permission-resolution.util';

const TA = 'tenant-a';
const TB = 'tenant-b';
const B1 = 'b1';
const B2 = 'b2';
const ID = (n: number) =>
  `aaaaaaaa-0000-0000-0000-${String(n).padStart(12, '0')}`;

type Row = {
  id: string;
  tenant_id: string;
  branch_id: string | null;
  cashier_id: string;
  table_id: string | null;
};
const rows: Row[] = [
  { id: ID(1), tenant_id: TA, branch_id: B1, cashier_id: 'u1', table_id: null }, // u1's invoice, branch 1
  { id: ID(2), tenant_id: TA, branch_id: B1, cashier_id: 'u2', table_id: null }, // colleague's, branch 1
  { id: ID(3), tenant_id: TA, branch_id: B2, cashier_id: 'u3', table_id: null }, // other branch
  { id: ID(4), tenant_id: TB, branch_id: B1, cashier_id: 'x1', table_id: null }, // other tenant
  {
    id: ID(5),
    tenant_id: TA,
    branch_id: B1,
    cashier_id: 'u1',
    table_id: 'tb1',
  }, // table opened by u1
  {
    id: ID(6),
    tenant_id: TA,
    branch_id: B2,
    cashier_id: 'u3',
    table_id: 'tb2',
  }, // table in branch 2
];

function build(opts: { granted?: string[]; shiftBranch?: string | null } = {}) {
  const granted = opts.granted ?? [];
  (resolveUserPermission as jest.Mock).mockImplementation(
    async (_p, _l, _u, key: string) => granted.includes(key),
  );
  const repo = {
    // like the real repository: the tenant filter applies, nothing else
    getOrder: jest.fn(async (tenantId: string, orderId: string) => {
      const r = rows.find((x) => x.id === orderId && x.tenant_id === tenantId);
      return r
        ? {
            ...r,
            invoice_no: 'INV-1',
            status: 'completed',
            subtotal: 10,
            discount: 0,
            tax: 1.5,
            total: 11.5,
            payment_method: 'cash',
            created_at: '2026-01-01T10:00:00Z',
          }
        : null;
    }),
    getTenant: jest.fn().mockResolvedValue({
      id: TA,
      name: 'N',
      tax_rate: 0.15,
      printer_settings: {},
      invoice_template: {},
      kitchen_template: {},
    }),
    getBranch: jest.fn().mockResolvedValue({
      id: B1,
      invoice_template: null,
      kitchen_template: null,
    }),
    getOrderItems: jest.fn().mockResolvedValue([]),
    getCashierName: jest.fn().mockResolvedValue('Ali'),
    getCustomer: jest.fn().mockResolvedValue(null),
    getTableName: jest.fn().mockResolvedValue(null),
  };
  const chain: any = {};
  for (const m of ['select', 'eq', 'is', 'order', 'limit'])
    chain[m] = jest.fn(() => chain);
  chain.maybeSingle = jest.fn(async () => ({
    data:
      opts.shiftBranch === undefined ? null : { branch_id: opts.shiftBranch },
    error: null,
  }));
  const scope = new InvoiceViewScopeService(
    {} as never,
    new BranchAuthorizationService({} as never),
    { from: () => chain } as never,
  );
  const svc = new PrintService(
    repo as never,
    {} as never,
    { log: jest.fn() } as never,
    scope,
  );
  return { svc, repo };
}

const user = (sub: string, branch: string | null = null) =>
  ({
    sub,
    email: 'e',
    role: 'cashier',
    tenant_id: TA,
    session_id: 's',
    business_type: null,
    activity: null,
    branch_id: branch,
  }) as any;
const viewer = (
  sub: string,
  branch: string | null,
  tenantId = TA,
  isolated = false,
) =>
  toInvoiceViewer(
    new TenantContext(tenantId, isolated ? branch : null, isolated),
    user(sub, branch),
  );

describe('print isolation — invoices', () => {
  it('a cashier prints their own invoice (sale -> receipt -> reprint)', async () => {
    const { svc } = build();
    await expect(
      svc.getInvoicePayload(TA, ID(1), { viewer: viewer('u1', B1) }),
    ).resolves.toMatchObject({ kind: 'invoice' });
    await expect(
      svc.getInvoicePayload(TA, ID(1), {
        tendered: 20,
        viewer: viewer('u1', B1),
      }),
    ).resolves.toMatchObject({ change: 8.5 });
  });

  it("a cashier cannot print a colleague's invoice, and it looks exactly like a missing one", async () => {
    const { svc } = build();
    const denied = await svc
      .getInvoicePayload(TA, ID(2), { viewer: viewer('u1', B1) })
      .catch((e) => e);
    const missing = await svc
      .getInvoicePayload(TA, ID(99), { viewer: viewer('u1', B1) })
      .catch((e) => e);
    expect(denied).toBeInstanceOf(NotFoundException);
    expect(missing).toBeInstanceOf(NotFoundException);
    expect(denied.getStatus()).toBe(missing.getStatus());
    expect(denied.message).toBe(missing.message);
    expect(denied.getResponse()).toEqual(missing.getResponse());
  });

  it("another tenant's invoice is never printed", async () => {
    const { svc } = build({ granted: ['invoice.view.all'] });
    await expect(
      svc.getInvoicePayload(TA, ID(4), { viewer: viewer('u1', B1) }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('a branch-restricted user cannot print another branch even with invoice.view.all', async () => {
    const { svc } = build({
      granted: ['invoice.view.all', 'invoice.view.branch'],
    });
    await expect(
      svc.getInvoicePayload(TA, ID(3), { viewer: viewer('u1', B1) }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it("a manager (view.branch) prints colleagues' invoices in the branch only", async () => {
    const { svc } = build({ granted: ['invoice.view.branch'] });
    await expect(
      svc.getInvoicePayload(TA, ID(2), { viewer: viewer('m1', B1) }),
    ).resolves.toBeDefined();
    await expect(
      svc.getInvoicePayload(TA, ID(3), { viewer: viewer('m1', B1) }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('a central owner (view.all) prints every branch of the tenant', async () => {
    const { svc } = build({ granted: ['invoice.view.all'] });
    await expect(
      svc.getInvoicePayload(TA, ID(2), { viewer: viewer('o1', null) }),
    ).resolves.toBeDefined();
    await expect(
      svc.getInvoicePayload(TA, ID(3), { viewer: viewer('o1', null) }),
    ).resolves.toBeDefined();
  });

  it('table orders: cashier B (tables.manage, same branch) reprints the table cashier A opened', async () => {
    const { svc } = build({ granted: ['tables.manage'] });
    await expect(
      svc.getInvoicePayload(TA, ID(5), { viewer: viewer('cashierB', B1) }),
    ).resolves.toBeDefined();
    await expect(
      svc.getInvoicePayload(TA, ID(6), { viewer: viewer('cashierB', B1) }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it("table orders: a central cashier needs an open shift in the order's branch", async () => {
    const withShift = build({ granted: ['tables.manage'], shiftBranch: B1 });
    await expect(
      withShift.svc.getInvoicePayload(TA, ID(5), {
        viewer: viewer('cashierB', null),
      }),
    ).resolves.toBeDefined();
    await expect(
      withShift.svc.getInvoicePayload(TA, ID(6), {
        viewer: viewer('cashierB', null),
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    const noShift = build({
      granted: ['tables.manage'],
      shiftBranch: undefined,
    });
    await expect(
      noShift.svc.getInvoicePayload(TA, ID(5), {
        viewer: viewer('cashierB', null),
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('table orders: without tables.manage there is no exception', async () => {
    const { svc } = build({ granted: [], shiftBranch: B1 });
    await expect(
      svc.getInvoicePayload(TA, ID(5), { viewer: viewer('cashierB', B1) }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('print isolation — kitchen tickets', () => {
  it("kitchen staff print a colleague's order inside their branch, without ownership or permissions", async () => {
    const { svc } = build();
    await expect(
      svc.getKitchenPayload(TA, ID(2), { viewer: viewer('kitchen1', B1) }),
    ).resolves.toMatchObject({ kind: 'kitchen' });
    await expect(
      svc.getKitchenPayload(TA, ID(2), {
        all: true,
        viewer: viewer('kitchen1', B1),
      }),
    ).resolves.toBeDefined();
  });

  it('never another branch or another tenant, and the same 404 as a missing order', async () => {
    const { svc } = build({ granted: ['invoice.view.all'] });
    const otherBranch = await svc
      .getKitchenPayload(TA, ID(3), { viewer: viewer('kitchen1', B1) })
      .catch((e) => e);
    const otherTenant = await svc
      .getKitchenPayload(TA, ID(4), { viewer: viewer('kitchen1', B1) })
      .catch((e) => e);
    const missing = await svc
      .getKitchenPayload(TA, ID(99), { viewer: viewer('kitchen1', B1) })
      .catch((e) => e);
    for (const e of [otherBranch, otherTenant]) {
      expect(e).toBeInstanceOf(NotFoundException);
      expect(e.getResponse()).toEqual(missing.getResponse());
    }
  });

  it('under branch isolation the context branch binds a central user too', async () => {
    const { svc } = build();
    await expect(
      svc.getKitchenPayload(TA, ID(3), { viewer: viewer('o1', B1, TA, true) }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      svc.getKitchenPayload(TA, ID(2), { viewer: viewer('o1', B1, TA, true) }),
    ).resolves.toBeDefined();
  });
});

describe('print isolation — failures narrow access', () => {
  it('a failing permission store leaves a user with their own invoices only', async () => {
    const { svc } = build();
    (resolveUserPermission as jest.Mock).mockRejectedValue(new Error('down'));
    await expect(
      svc.getInvoicePayload(TA, ID(1), { viewer: viewer('u1', B1) }),
    ).resolves.toBeDefined();
    await expect(
      svc.getInvoicePayload(TA, ID(2), { viewer: viewer('u1', B1) }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      svc.getInvoicePayload(TA, ID(5), { viewer: viewer('cashierB', B1) }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('PrintController wiring', () => {
  it('both routes still require invoice.view', () => {
    const proto = PrintController.prototype as any;
    expect(Reflect.getMetadata(REQUIRE_PERMISSION_KEY, proto.invoice)).toBe(
      'invoice.view',
    );
    expect(Reflect.getMetadata(REQUIRE_PERMISSION_KEY, proto.kitchen)).toBe(
      'invoice.view',
    );
  });

  it('passes the caller (tenant, user, context branch) to the service', async () => {
    const service = {
      getInvoicePayload: jest.fn().mockResolvedValue({}),
      getKitchenPayload: jest.fn().mockResolvedValue({}),
    };
    const ctl = new PrintController(service as never);
    const tenant = new TenantContext(TA, B1, true);
    const u = user('u1', B1);
    await ctl.invoice(tenant, u, ID(1), '20');
    await ctl.kitchen(tenant, u, ID(1), 'true');
    expect(service.getInvoicePayload).toHaveBeenCalledWith(
      TA,
      ID(1),
      expect.objectContaining({
        tendered: 20,
        viewer: expect.objectContaining({ userId: 'u1', isolatedBranchId: B1 }),
      }),
    );
    expect(service.getKitchenPayload).toHaveBeenCalledWith(
      TA,
      ID(1),
      expect.objectContaining({
        all: true,
        viewer: expect.objectContaining({ userId: 'u1', tenantId: TA }),
      }),
    );
  });
});
