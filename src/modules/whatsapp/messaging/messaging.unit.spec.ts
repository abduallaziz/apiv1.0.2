import { ForbiddenException } from '@nestjs/common';
import { FakeWhatsAppProvider } from './whatsapp-provider';
import { SendWorkerService } from './send-worker.service';
import { WhatsAppEventsService } from './whatsapp-events.service';
import { MessagingService } from './messaging.service';
import { WhatsAppCarReadyNotifier } from './whatsapp-car-ready.notifier';
import { WaDispatchScheduler } from './send.processor';
import { TenantContext } from '../../../core/tenant/tenant-context';

const ENV = { ...process.env };
afterEach(() => {
  process.env = { ...ENV };
});
const T = 't-1';
const ctx = new TenantContext(T, null, false);
const user = (role = 'owner') =>
  ({ sub: 'u-1', role, roles: [role], tenant_id: T }) as never;

describe('#28 FakeWhatsAppProvider never runs in production / live', () => {
  it('refuses NODE_ENV=production', () => {
    process.env.NODE_ENV = 'production';
    expect(() => new FakeWhatsAppProvider()).toThrow(
      /WA_FAKE_PROVIDER_FORBIDDEN/,
    );
  });
  it('refuses WHATSAPP_ENV=live', () => {
    process.env.WHATSAPP_ENV = 'live';
    expect(() => FakeWhatsAppProvider.assertAllowed()).toThrow(
      /WA_FAKE_PROVIDER_FORBIDDEN/,
    );
  });
  it('a provider created in test still refuses to send once the env flips to production', async () => {
    const p = new FakeWhatsAppProvider();
    process.env.NODE_ENV = 'production';
    await expect(
      p.sendTemplate({
        messageId: 'm',
        phoneNumberId: 'p',
        to: '966500000000',
        template: 't',
        language: 'ar',
        vars: {},
      }),
    ).rejects.toThrow(/FORBIDDEN/);
  });
});

describe('SendWorkerService orchestration', () => {
  function make(
    prep: Record<string, unknown>,
    sendImpl?: () => Promise<unknown>,
  ) {
    const repo = {
      prepare: jest.fn().mockResolvedValue(prep),
      attemptStart: jest.fn().mockResolvedValue('att-1'),
      attemptResult: jest.fn((_a: string, o: string) =>
        Promise.resolve(
          o === 'accepted'
            ? 'accepted'
            : o === 'ambiguous'
              ? 'unknown'
              : 'failed',
        ),
      ),
    };
    const provider = {
      name: 'fake' as const,
      sendTemplate: jest.fn(
        sendImpl ??
          (() =>
            Promise.resolve({
              outcome: 'accepted',
              providerMessageId: 'pm-1',
            })),
      ),
    };
    return {
      w: new SendWorkerService(repo as never, provider as never),
      repo,
      provider,
    };
  }
  const ready = {
    proceed: true,
    status: 'reserved',
    to: '966500000000',
    template: 't',
    language: 'ar',
    vars: {},
    phone_number_id: 'p',
    provider: 'fake',
  };

  it('blocked / skipped messages never reach the provider', async () => {
    const b = make({ proceed: false, status: 'blocked' });
    expect(await b.w.process('m')).toBe('blocked');
    const s = make({ proceed: false, status: 'accepted' });
    expect(await s.w.process('m')).toBe('skipped');
    expect(b.provider.sendTemplate).not.toHaveBeenCalled();
    expect(s.provider.sendTemplate).not.toHaveBeenCalled();
  });

  it('another worker holding the attempt => busy, no send', async () => {
    const x = make(ready);
    x.repo.attemptStart.mockResolvedValue(null);
    expect(await x.w.process('m')).toBe('busy');
    expect(x.provider.sendTemplate).not.toHaveBeenCalled();
  });

  it('a thrown provider call is recorded as ambiguous (never retried automatically)', async () => {
    const x = make(ready, () => Promise.reject(new Error('socket hang up')));
    expect(await x.w.process('m')).toBe('unknown');
    expect(x.repo.attemptResult).toHaveBeenCalledWith(
      'att-1',
      'ambiguous',
      null,
      'socket hang up',
    );
  });

  it('a message of another provider is skipped by this worker', async () => {
    const x = make({ ...ready, provider: 'meta' });
    expect(await x.w.process('m')).toBe('skipped');
    expect(x.repo.attemptStart).not.toHaveBeenCalled();
  });
});

describe('WhatsAppEvents never throws into the operation', () => {
  it('swallows repository errors', async () => {
    const repo = {
      createMessage: jest.fn().mockRejectedValue(new Error('db down')),
    };
    const ev = new WhatsAppEventsService(repo as never);
    await expect(
      ev.emit({
        tenantId: T,
        branchId: null,
        activity: 'restaurant',
        eventKey: 'order_ready',
        entity: 'order',
        entityId: null,
        occurrenceRef: 'x',
        phone: '05',
        vars: {},
      }),
    ).resolves.toBeNull();
  });
});

describe('MessagingService security', () => {
  function make() {
    const repo = {
      ingest: jest.fn().mockResolvedValue('settled'),
      consentSet: jest.fn().mockResolvedValue({}),
      accountUpdate: jest.fn().mockResolvedValue({}),
      reconcileTick: jest.fn().mockResolvedValue({}),
      connectFake: jest.fn().mockResolvedValue({}),
      messages: jest.fn().mockResolvedValue([]),
    };
    const billing = { usageBranchScope: jest.fn().mockResolvedValue('b-1') };
    return {
      s: new MessagingService(repo as never, billing as never),
      repo,
      billing,
    };
  }

  it('fake webhook needs the shared secret and is disabled in production', () => {
    const { s, repo } = make();
    process.env.WHATSAPP_FAKE_WEBHOOK_SECRET = 'sekret-123';
    expect(() => s.fakeWebhook(undefined, 'k', {})).toThrow(ForbiddenException);
    expect(() => s.fakeWebhook('wrong-1234', 'k', {})).toThrow(
      ForbiddenException,
    );
    expect(() => s.fakeWebhook('sekret-123', 'k', {})).not.toThrow();
    process.env.NODE_ENV = 'production';
    expect(() => s.fakeWebhook('sekret-123', 'k', {})).toThrow(
      ForbiddenException,
    );
    expect(repo.ingest).toHaveBeenCalledTimes(1);
  });

  it('fake webhook is refused when no secret is configured', () => {
    const { s } = make();
    delete process.env.WHATSAPP_FAKE_WEBHOOK_SECRET;
    expect(() => s.fakeWebhook('', 'k', {})).toThrow(ForbiddenException);
  });

  it('tenant id always comes from the authenticated context', async () => {
    const { s, repo } = make();
    await s.setConsent(ctx, user('cashier'), '0550000000', true, 'pos');
    expect(repo.consentSet).toHaveBeenCalledWith(
      T,
      '0550000000',
      true,
      'pos',
      'u-1',
    );
    expect(() =>
      s.setConsent(ctx, user(), '05', true, 'customer_reply'),
    ).toThrow(/source/);
  });

  it('messages are scoped by the branch rule of usage (branch manager = own branch)', async () => {
    const { s, repo, billing } = make();
    await s.messages(ctx, user('manager'), { branch_id: 'b-2' });
    expect(billing.usageBranchScope).toHaveBeenCalled();
    expect(repo.messages).toHaveBeenCalledWith(
      T,
      expect.objectContaining({ branchId: 'b-1' }),
    );
  });

  it('admin messaging ops are superadmin-only', () => {
    const { s, repo } = make();
    for (const role of ['owner', 'manager', 'cashier']) {
      expect(() => s.adminAccountUpdate(user(role), T, {}, 'x')).toThrow(
        ForbiddenException,
      );
      expect(() => s.adminReconcile(user(role))).toThrow(ForbiddenException);
    }
    expect(repo.accountUpdate).not.toHaveBeenCalled();
  });

  it('fake connect is test-only', () => {
    const { s } = make();
    process.env.NODE_ENV = 'production';
    expect(() => s.connectFake(ctx, user(), '+966', 'X')).toThrow(
      ForbiddenException,
    );
  });
});

describe('WhatsAppCarReadyNotifier (unbound contract)', () => {
  it('queues car_ready with a stable occurrence and returns false (not delivered)', async () => {
    const events = { emit: jest.fn().mockResolvedValue({ created: true }) };
    const repo = {
      customerPhone: jest.fn().mockResolvedValue({ phone: '0551234567' }),
      tenantName: jest.fn().mockResolvedValue({ name: 'Wash' }),
    };
    const n = new WhatsAppCarReadyNotifier(events as never, repo as never);
    const ok = await n.notify({
      tenantId: T,
      jobId: 'j-1',
      branchId: 'b-1',
      plate: 'ABC',
      queueNumber: 3,
      customerId: 'c-1',
      orderId: null,
    });
    expect(ok).toBe(false);
    expect(events.emit).toHaveBeenCalledWith(
      expect.objectContaining({
        eventKey: 'car_ready',
        entityId: 'j-1',
        occurrenceRef: 'ready',
        activity: 'car_wash',
      }),
    );
    expect(
      await n.notify({
        tenantId: T,
        jobId: 'j-2',
        branchId: 'b-1',
        plate: 'X',
        queueNumber: 1,
        customerId: null,
        orderId: null,
      }),
    ).toBe(false);
  });
});

describe('dispatcher is off unless WHATSAPP_WORKER_ENABLED=true', () => {
  it('does nothing when disabled; enqueues with jobId = message id when enabled', async () => {
    const repo = {
      reconcileTick: jest.fn().mockResolvedValue({
        lost: 0,
        under_review: 0,
        inbox_processed: 0,
        dispatch: ['m1', 'm2'],
      }),
    };
    const queue = { add: jest.fn().mockResolvedValue({}) };
    const d = new WaDispatchScheduler(repo as never, queue as never);
    expect(await d.tick()).toBeNull();
    process.env.WHATSAPP_WORKER_ENABLED = 'true';
    expect(await d.tick()).toBe(2);
    expect(queue.add).toHaveBeenCalledWith(
      'send',
      { messageId: 'm1' },
      expect.objectContaining({ jobId: 'm1' }),
    );
  });
});
