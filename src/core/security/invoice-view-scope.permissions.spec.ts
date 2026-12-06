import { Logger } from '@nestjs/common';
import { PermissionsService } from '../permissions/permissions.service';
import { BranchAuthorizationService } from './branch-authorization.service';
import { InvoiceViewScopeService, InvoiceViewer } from './invoice-view-scope';
import { JwtPayload } from '../../shared/types/jwt-payload.type';

// No mock of resolveUserPermission here: the real guard decision runs on top of a stubbed
// PermissionsService, so the permission KEYS the service asks for and the way a failing
// permission store is handled are tested for real.

const T = 'ten-1';
const B1 = 'b1';

function viewer(
  role: string,
  branch: string | null,
  userId = 'u1',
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

function build(grants: Record<string, string[]>, failing = false) {
  const asked: string[] = [];
  const decide = (role: string, key: string) => {
    asked.push(key);
    if (failing) return Promise.reject(new Error('permission store down'));
    return Promise.resolve((grants[role] ?? []).includes(key));
  };
  const permissions = {
    hasPermission: jest.fn((role: string, key: string) => decide(role, key)),
    hasPermissionForUser: jest.fn(
      (
        _userId: string,
        key: string,
        _t?: string | null,
        role?: string | null,
      ) => decide(role ?? '', key),
    ),
  };
  type Chain = Record<'select' | 'eq' | 'is' | 'order' | 'limit', jest.Mock> & {
    maybeSingle: jest.Mock;
  };
  const shiftChain = {} as Chain;
  for (const m of ['select', 'eq', 'is', 'order', 'limit'] as const) {
    shiftChain[m] = jest.fn(() => shiftChain);
  }
  shiftChain.maybeSingle = jest.fn(() =>
    Promise.resolve({ data: null, error: null }),
  );
  const svc = new InvoiceViewScopeService(
    permissions as unknown as PermissionsService,
    new BranchAuthorizationService({} as never),
    { from: () => shiftChain } as never,
  );
  return { svc, asked };
}

const colleagueOrder = {
  branch_id: B1,
  cashier_id: 'someone-else',
  table_id: null,
};
const tableOrder = {
  branch_id: B1,
  cashier_id: 'someone-else',
  table_id: 'tb1',
};

describe('InvoiceViewScopeService with the real permission decision', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it("a cashier role (view.own only) cannot see a colleague's invoice", async () => {
    const { svc, asked } = build({
      cashier: ['invoice.view', 'invoice.view.own'],
    });
    expect(await svc.canView(viewer('cashier', B1), colleagueOrder)).toBe(
      false,
    );
    expect(asked).toEqual(
      expect.arrayContaining(['invoice.view.all', 'invoice.view.branch']),
    );
  });

  it('a manager role (view.branch) sees it, an owner role (view.all) sees it', async () => {
    expect(
      await build({ manager: ['invoice.view.branch'] }).svc.canView(
        viewer('manager', B1),
        colleagueOrder,
      ),
    ).toBe(true);
    expect(
      await build({ owner: ['invoice.view.all'] }).svc.canView(
        viewer('owner', null),
        colleagueOrder,
      ),
    ).toBe(true);
  });

  it('the deprecated invoice.view.own / invoice.view alone never widen access', async () => {
    const { svc } = build({ custom: ['invoice.view', 'invoice.view.own'] });
    expect(await svc.canView(viewer('custom', B1), colleagueOrder)).toBe(false);
    expect(
      await svc.canView(viewer('custom', B1), {
        ...colleagueOrder,
        cashier_id: 'u1',
      }),
    ).toBe(true);
  });

  it("tables.manage (and only that key) opens a colleague's table order in the branch", async () => {
    expect(
      await build({ cashier: ['tables.manage'] }).svc.canView(
        viewer('cashier', B1),
        tableOrder,
      ),
    ).toBe(true);
    expect(
      await build({ cashier: ['invoice.view'] }).svc.canView(
        viewer('cashier', B1),
        tableOrder,
      ),
    ).toBe(false);
  });

  it('superadmin is allowed by the real guard rule but still tenant-bound (no tenant, no access)', async () => {
    const { svc } = build({});
    const sa = viewer('superadmin', null);
    expect(await svc.canView(sa, colleagueOrder)).toBe(true);
    expect(await svc.canView({ ...sa, tenantId: null }, colleagueOrder)).toBe(
      false,
    );
  });

  it('a permission store that is down denies everything except the order owner', async () => {
    const { svc } = build({ owner: ['invoice.view.all'] }, true);
    expect(await svc.canView(viewer('owner', B1), colleagueOrder)).toBe(false);
    expect(await svc.canView(viewer('owner', B1), tableOrder)).toBe(false);
    expect(
      await svc.canView(viewer('owner', B1), {
        ...colleagueOrder,
        cashier_id: 'u1',
      }),
    ).toBe(true);
  });
});
