import { ForbiddenException } from '@nestjs/common';
import { MrpService } from './mrp.service';
import { JwtPayload } from '../../shared/types/jwt-payload.type';

// MRP convert() must decide permissions exactly like the guard does
// (resolveUserPermission): legacy by default, hybrid when
// ENFORCE_HYBRID_PERMISSIONS=true.

const TENANT = 'tenant-a';
const user = (role: string): JwtPayload =>
  ({
    sub: 'user-1',
    email: 'u@test.com',
    role,
    roles: [role],
    tenant_id: TENANT,
    session_id: 's',
    business_type: null,
    activity: null,
  }) as JwtPayload;

function build(opts: {
  orderType: 'purchase' | 'production';
  legacy: boolean;
  hybrid: boolean | Error;
}) {
  const mrpRepo = {
    findPlannedOrderById: jest.fn().mockResolvedValue({
      id: 'o1',
      status: 'approved',
      order_type: opts.orderType,
      warehouse_id: 'w1',
    }),
    updateStatus: jest.fn().mockResolvedValue({ id: 'o1' }),
  };
  const productionOrders = {
    create: jest.fn().mockResolvedValue({ id: 'po1' }),
  };
  const purchaseRequests = { createFromPlannedOrder: jest.fn() };
  const permissions = {
    hasPermission: jest.fn().mockResolvedValue(opts.legacy),
    hasPermissionForUser: jest.fn(() =>
      opts.hybrid instanceof Error
        ? Promise.reject(opts.hybrid)
        : Promise.resolve(opts.hybrid),
    ),
  };
  const svc = new MrpService(
    mrpRepo as any,
    productionOrders as any,
    purchaseRequests as any,
    permissions as any,
  );
  return { svc, mrpRepo, permissions, productionOrders };
}

describe('MrpService.convert — permission mode parity', () => {
  const original = process.env.ENFORCE_HYBRID_PERMISSIONS;
  afterEach(() => {
    if (original === undefined) delete process.env.ENFORCE_HYBRID_PERMISSIONS;
    else process.env.ENFORCE_HYBRID_PERMISSIONS = original;
  });

  describe('legacy (default)', () => {
    beforeEach(() => delete process.env.ENFORCE_HYBRID_PERMISSIONS);

    it('primary-role grant allows production conversion', async () => {
      const { svc, productionOrders } = build({
        orderType: 'production',
        legacy: true,
        hybrid: false,
      });
      await svc.convert('o1', TENANT, user('manager'));
      expect(productionOrders.create).toHaveBeenCalled();
    });

    it('custom-role user (hybrid would grant) stays denied, as the guard denies', async () => {
      const { svc, permissions } = build({
        orderType: 'production',
        legacy: false,
        hybrid: true,
      });
      await expect(
        svc.convert('o1', TENANT, user('none')),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(permissions.hasPermission).toHaveBeenCalledWith(
        'none',
        'manufacturing.manage',
        TENANT,
      );
    });

    it('purchase conversion checks purchasing.manage on the primary role', async () => {
      const { svc, permissions } = build({
        orderType: 'purchase',
        legacy: false,
        hybrid: true,
      });
      await expect(svc.convert('o1', TENANT, user('cashier'))).rejects.toThrow(
        'Permission denied: purchasing.manage',
      );
      expect(permissions.hasPermission).toHaveBeenCalledWith(
        'cashier',
        'purchasing.manage',
        TENANT,
      );
    });

    it('owner is allowed (legacy force-true)', async () => {
      const { svc, productionOrders } = build({
        orderType: 'production',
        legacy: true,
        hybrid: false,
      });
      await svc.convert('o1', TENANT, user('owner'));
      expect(productionOrders.create).toHaveBeenCalled();
    });

    it('superadmin bypass is kept', async () => {
      const { svc, productionOrders } = build({
        orderType: 'production',
        legacy: false,
        hybrid: false,
      });
      await svc.convert('o1', TENANT, user('superadmin'));
      expect(productionOrders.create).toHaveBeenCalled();
    });
  });

  describe('hybrid enforced', () => {
    beforeEach(() => {
      process.env.ENFORCE_HYBRID_PERMISSIONS = 'true';
    });

    it('custom-role user granted by hybrid is allowed', async () => {
      const { svc, productionOrders } = build({
        orderType: 'production',
        legacy: false,
        hybrid: true,
      });
      await svc.convert('o1', TENANT, user('none'));
      expect(productionOrders.create).toHaveBeenCalled();
    });

    it('per-user DENY (hybrid false) blocks even when the base role grants', async () => {
      const { svc, productionOrders } = build({
        orderType: 'production',
        legacy: true,
        hybrid: false,
      });
      await expect(
        svc.convert('o1', TENANT, user('manager')),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(productionOrders.create).not.toHaveBeenCalled();
    });

    it('unresolved hybrid check fails closed instead of falling back to legacy', async () => {
      const { svc, productionOrders } = build({
        orderType: 'production',
        legacy: true,
        hybrid: new Error('db down'),
      });
      await expect(
        svc.convert('o1', TENANT, user('manager')),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(productionOrders.create).not.toHaveBeenCalled();
    });

    it('hybrid is asked with the JWT role (no extra lookup) and the tenant', async () => {
      const { svc, permissions } = build({
        orderType: 'production',
        legacy: true,
        hybrid: true,
      });
      await svc.convert('o1', TENANT, user('manager'));
      expect(permissions.hasPermissionForUser).toHaveBeenCalledWith(
        'user-1',
        'manufacturing.manage',
        TENANT,
        'manager',
      );
    });
  });

  it('planned order is looked up by tenant (isolation)', async () => {
    delete process.env.ENFORCE_HYBRID_PERMISSIONS;
    const { svc, mrpRepo } = build({
      orderType: 'production',
      legacy: true,
      hybrid: true,
    });
    await svc.convert('o1', TENANT, user('manager'));
    expect(mrpRepo.findPlannedOrderById).toHaveBeenCalledWith('o1', TENANT);
  });
});
