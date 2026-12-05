import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { mapWaError, waErrorCode } from './whatsapp-errors';
import { WhatsAppBillingService } from './whatsapp-billing.service';
import { MockPaymentProvider } from './mock-payment.provider';
import { WaIntegrityScheduler } from './wa-integrity.scheduler';
import { TenantContext } from '../../core/tenant/tenant-context';

const T = 't-1';
const B1 = 'b-1';
const B2 = 'b-2';
const central = new TenantContext(T, null, false);
const isolatedB1 = new TenantContext(T, B1, true);
const user = (role = 'cashier', branch: string | null = null) =>
  ({
    sub: 'u-1',
    role,
    roles: [role],
    tenant_id: T,
    branch_id: branch,
  }) as never;

function make(perms: string[] = []) {
  const repo = {
    rpc: jest.fn().mockResolvedValue('ok'),
    rpcRow: jest.fn().mockResolvedValue({ id: 'p-1', total_mr: 74750 }),
    wallet: jest.fn().mockResolvedValue({
      available_mr: 5000,
      reserved_mr: 65,
      refund_pending_mr: 0,
      consumed_mr: 0,
      low_balance_threshold_mr: null,
      integrity_hold: false,
      environment: 'test',
    }),
    platform: jest.fn().mockResolvedValue({
      default_low_balance_threshold_mr: 10000,
      commercial_sales_enabled: false,
    }),
    packages: jest.fn().mockResolvedValue([{ id: 'k', credit_mr: 65000 }]),
    effectiveRate: jest.fn().mockResolvedValue({ id: 'r', sell_price_mr: 65 }),
    purchase: jest.fn().mockResolvedValue({ id: 'p-1', total_mr: 74750 }),
    usage: jest.fn().mockResolvedValue([
      {
        branch_id: B1,
        status: 'settled',
        amount_mr: 65,
        reconcile_credited_at: null,
      },
      {
        branch_id: B1,
        status: 'reserved',
        amount_mr: 65,
        reconcile_credited_at: null,
      },
      {
        branch_id: B2,
        status: 'released',
        amount_mr: 65,
        reconcile_credited_at: null,
      },
    ]),
    allocation: jest.fn().mockResolvedValue({ id: 'a', status: 'submitted' }),
  };
  const set = new Set(perms);
  const permissions = {
    hasPermission: jest.fn((_r: string, k: string) =>
      Promise.resolve(set.has(k)),
    ),
    revisionToken: jest.fn().mockResolvedValue('1:1'),
    isUserActive: jest.fn().mockResolvedValue(true),
    hasPermissionForUser: jest.fn((_u: string, k: string) =>
      Promise.resolve(set.has(k)),
    ),
  };
  const mock = new MockPaymentProvider();
  const svc = new WhatsAppBillingService(
    repo as never,
    permissions as never,
    mock,
  );
  return { svc, repo };
}

const ENV = { ...process.env };
afterEach(() => {
  process.env = { ...ENV };
});

describe('WhatsApp error mapping', () => {
  it.each([
    ['WA_REFUND_OPEN_EXISTS: x', ConflictException],
    ['WA_INTEGRITY_HOLD: x', ConflictException],
    ['WA_VALIDATION: x', BadRequestException],
    ['WA_EVIDENCE_REQUIRED: x', BadRequestException],
    ['WA_PRICE_BELOW_MARGIN: x', BadRequestException],
    ['WA_NOT_FOUND: x', NotFoundException],
    ['WA_SALES_DISABLED: x', ForbiddenException],
    ['WA_TAX_POLICY_MISSING: x', ForbiddenException],
    ['WA_FORBIDDEN: x', ForbiddenException],
  ])('%s -> %p', (msg, cls) => {
    expect(mapWaError({ message: msg })).toBeInstanceOf(cls);
  });
  it('leaves unrelated DB errors untouched', () => {
    const e = new Error('connection reset');
    expect(mapWaError(e)).toBe(e);
    expect(waErrorCode('duplicate key')).toBeNull();
  });
});

describe('module inert before migrations 347–352', () => {
  it.each(['PGRST205', '42P01', 'PGRST202', '42883'])(
    '%s -> 503 WA_NOT_DEPLOYED',
    (code) => {
      const e = mapWaError({
        code,
        message: 'relation does not exist',
      });
      expect(e).toBeInstanceOf(ServiceUnavailableException);
      expect((e as ServiceUnavailableException).getResponse()).toMatchObject({
        code: 'WA_NOT_DEPLOYED',
      });
    },
  );
});

describe('environment gates — no real money in phase B', () => {
  it('WHATSAPP_ENV=live refuses every money operation', async () => {
    process.env.WHATSAPP_ENV = 'live';
    const { svc, repo } = make();
    await expect(
      svc.createPurchase(central, user('owner'), {
        package_id: 'k',
        idempotency_key: 'kkkkkkkk',
      }),
    ).rejects.toMatchObject({ response: { code: 'WA_LIVE_DISABLED' } });
    expect(() =>
      svc.requestRefund(central, user('owner'), {
        amount_mr: 1,
        idempotency_key: 'kkkkkkkk',
      }),
    ).toThrow(ForbiddenException);
    expect(repo.rpcRow).not.toHaveBeenCalled();
  });

  it('the mock provider is disabled in production (NODE_ENV)', async () => {
    process.env.NODE_ENV = 'production';
    const { svc, repo } = make();
    await expect(
      svc.createPurchase(central, user('owner'), {
        package_id: 'k',
        idempotency_key: 'kkkkkkkk',
      }),
    ).rejects.toMatchObject({ response: { code: 'WA_MOCK_DISABLED' } });
    await expect(svc.mockPay(central, 'p-1', true)).rejects.toMatchObject({
      response: { code: 'WA_MOCK_DISABLED' },
    });
    expect(repo.rpc).not.toHaveBeenCalled();
  });

  it('test purchase always goes to the DB with provider mock + environment test', async () => {
    process.env.NODE_ENV = 'test';
    const { svc, repo } = make();
    const r = await svc.createPurchase(central, user('owner'), {
      package_id: 'k',
      idempotency_key: 'kkkkkkkk',
    });
    expect(repo.rpcRow).toHaveBeenCalledWith(
      'fn_wa_purchase_create',
      expect.objectContaining({ p_environment: 'test', p_provider: 'mock' }),
    );
    expect(r.payment).toMatchObject({ provider: 'mock', checkout: 'mock' });
  });

  it('tax policy endpoint can only create a TEST policy (no approver -> never live)', async () => {
    const { svc, repo } = make();
    await svc.createTestTaxPolicy(user('superadmin'), {
      vat_registered: false,
      vat_rate: 0.15,
      invoice_mode: 'none',
      reason: 'test',
    });
    expect(repo.rpcRow).toHaveBeenCalledWith(
      'fn_wa_tax_policy_create',
      expect.objectContaining({
        p_environment: 'test',
        p_approved_by: null,
        p_approved_ref: null,
      }),
    );
  });
});

describe('admin operations are superadmin-only', () => {
  const calls: [string, (s: WhatsAppBillingService, u: never) => unknown][] = [
    ['platform', (s, u) => s.platform(u)],
    [
      'updatePlatform',
      (s, u) => s.updatePlatform(u, { patch: {}, reason: 'xyz' }),
    ],
    [
      'adjust',
      (s, u) =>
        s.adjust(u, T, {
          direction: 'credit',
          amount_mr: 1,
          reason: 'abc',
          reference: 'r',
          idempotency_key: 'kkkkkkkk',
        }),
    ],
    ['approveRefund', (s, u) => s.approveRefund(u, 'f')],
    ['rejectRefund', (s, u) => s.rejectRefund(u, 'f', 'n')],
    [
      'resolveIncident',
      (s, u) =>
        s.resolveIncident(u, 'i', {
          root_cause: 'x'.repeat(10),
          reference: 'r',
          target: {} as never,
        }),
    ],
    ['createRate', (s, u) => s.createRate(u, {} as never)],
    ['verifyAll', (s, u) => s.verifyAll(u)],
  ];
  it.each(['owner', 'manager', 'cashier'])(
    '%s is refused on every admin call',
    async (role) => {
      const { svc, repo } = make([
        'platform.whatsapp.manage',
        'whatsapp.view',
        'whatsapp.purchase',
      ]);
      for (const [, fn] of calls) {
        let thrown: unknown;
        try {
          await fn(svc, user(role));
        } catch (e) {
          thrown = e;
        }
        expect(thrown).toBeInstanceOf(ForbiddenException);
      }
      expect(repo.rpc).not.toHaveBeenCalled();
      expect(repo.rpcRow).not.toHaveBeenCalled();
    },
  );
  it('superadmin reaches the SQL function', async () => {
    const { svc, repo } = make();
    await svc.adjust(user('superadmin'), T, {
      direction: 'debit',
      amount_mr: 5,
      reason: 'compensation',
      reference: 'TCK-1',
      idempotency_key: 'kkkkkkkk',
    });
    expect(repo.rpc).toHaveBeenCalledWith(
      'fn_wa_admin_adjust',
      expect.objectContaining({
        p_tenant: T,
        p_direction: 'debit',
        p_reference: 'TCK-1',
        p_actor: 'u-1',
      }),
    );
  });
});

describe('branch scope for usage', () => {
  it('central owner sees all branches (or the one asked)', async () => {
    const { svc } = make();
    expect(
      await svc.usageBranchScope(central, user('owner'), undefined),
    ).toBeNull();
    expect(await svc.usageBranchScope(central, user('owner'), B2)).toBe(B2);
  });
  it('a branch manager only gets its own branch and never another one', async () => {
    const { svc } = make(['whatsapp.view', 'whatsapp.view.branch']);
    expect(
      await svc.usageBranchScope(central, user('manager', B1), undefined),
    ).toBe(B1);
    await expect(
      svc.usageBranchScope(central, user('manager', B1), B2),
    ).rejects.toMatchObject({
      response: { code: 'WRONG_BRANCH' },
    });
  });
  it('an isolated tenant context pins a non-owner to its branch', async () => {
    const { svc } = make(['whatsapp.view.branch']);
    expect(
      await svc.usageBranchScope(isolatedB1, user('manager'), undefined),
    ).toBe(B1);
    await expect(
      svc.usageBranchScope(isolatedB1, user('manager'), B2),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('a user without any WhatsApp view permission is refused', async () => {
    const { svc } = make([]);
    await expect(
      svc.usageBranchScope(central, user('cashier', B1), undefined),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('usage aggregates consumed / reserved / released per branch', async () => {
    const { svc } = make();
    const r = await svc.usage(central, user('owner'), {
      from: '2026-11-01',
      to: '2026-12-01',
    });
    expect(r.branches).toEqual([
      {
        branch_id: B1,
        messages: 2,
        consumed_mr: 65,
        reserved_mr: 65,
        released: 0,
      },
      {
        branch_id: B2,
        messages: 1,
        consumed_mr: 0,
        reserved_mr: 0,
        released: 1,
      },
    ]);
  });
});

describe('wallet view + package estimates', () => {
  it('low-balance flag uses the 10 SAR default threshold', async () => {
    const { svc } = make();
    const w = await svc.wallet(central);
    expect(w).toMatchObject({
      available_mr: 5000,
      low_balance_threshold_mr: 10000,
      low_balance: true,
    });
  });
  it('message count is an estimate from the current rate, not stored', async () => {
    const { svc } = make();
    const [p] = await svc.packages();
    expect(p).toMatchObject({ estimated_messages: 1000 });
  });
});

describe('integrity scheduler', () => {
  it('does nothing unless WHATSAPP_VERIFY_ENABLED=true', async () => {
    const repo = { rpc: jest.fn().mockResolvedValue(0) };
    const s = new WaIntegrityScheduler(repo as never);
    expect(await s.run()).toBeNull();
    expect(repo.rpc).not.toHaveBeenCalled();
    process.env.WHATSAPP_VERIFY_ENABLED = 'true';
    repo.rpc.mockResolvedValue(1);
    expect(await s.run()).toBe(1);
    expect(repo.rpc).toHaveBeenCalledWith('fn_wa_wallet_verify_all', {});
  });
});
