import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { timingSafeEqual } from 'crypto';
import { TenantContext } from '../../../core/tenant/tenant-context';
import { JwtPayload } from '../../../shared/types/jwt-payload.type';
import { waEnvironment } from '../mock-payment.provider';
import { WhatsAppBillingService } from '../whatsapp-billing.service';
import { MessagingRepository } from './messaging.repository';
import { FakeWhatsAppProvider } from './whatsapp-provider';

const roleSet = (u: JwtPayload) =>
  Array.isArray(u.roles) && u.roles.length ? u.roles : [u.role];
const CONSENT_SOURCES = [
  'booking_form',
  'waitlist_form',
  'wash_checkin',
  'pos',
  'staff_entry',
] as const;

/** Phase C tenant/admin service: account, events, consent, message log, fake webhooks (test only). */
@Injectable()
export class MessagingService {
  private readonly logger = new Logger(MessagingService.name);

  constructor(
    private readonly repo: MessagingRepository,
    private readonly billing: WhatsAppBillingService,
  ) {}

  private tenantId(t: TenantContext): string {
    if (!t.tenantId)
      throw new BadRequestException({
        code: 'WA_VALIDATION',
        message: 'tenant context required',
      });
    return t.tenantId; // always the authenticated tenant, never a request field
  }

  private assertSuperadmin(user: JwtPayload) {
    if (!roleSet(user).includes('superadmin'))
      throw new ForbiddenException({
        code: 'PERMISSION_REQUIRED',
        message: 'superadmin',
      });
  }

  private assertTestEnv() {
    try {
      FakeWhatsAppProvider.assertAllowed();
    } catch {
      throw new ForbiddenException({
        code: 'WA_FAKE_DISABLED',
        message: 'Test-only operation',
      });
    }
  }

  // ── account ────────────────────────────────────────────────────────────
  async account(t: TenantContext) {
    const id = this.tenantId(t);
    const [account, state] = await Promise.all([
      this.repo.account(id),
      this.repo.accountState(id),
    ]);
    return { state, account };
  }

  setEnabled(t: TenantContext, user: JwtPayload, enabled: boolean) {
    return this.repo.accountUpdate(
      this.tenantId(t),
      { enabled },
      user.sub,
      enabled ? 'tenant enabled' : 'tenant disabled',
    );
  }

  /** phase C/D test onboarding: links a FAKE account (real Embedded Signup = phase E) */
  connectFake(
    t: TenantContext,
    user: JwtPayload,
    displayPhone: string,
    name: string,
  ) {
    this.assertTestEnv();
    return this.repo.connectFake(
      this.tenantId(t),
      displayPhone,
      name,
      user.sub,
    );
  }

  // ── events per activity ────────────────────────────────────────────────
  async events(t: TenantContext) {
    const id = this.tenantId(t);
    const [catalog, mine] = await Promise.all([
      this.repo.catalog(),
      this.repo.tenantEvents(id),
    ]);
    const set = new Map(mine.map((e) => [e.event_key, e.enabled]));
    return catalog.map((c) => ({
      ...c,
      enabled: set.get(c.event_key) ?? c.default_enabled,
    }));
  }

  setEvent(
    t: TenantContext,
    user: JwtPayload,
    eventKey: string,
    enabled: boolean,
  ) {
    return this.repo.eventSet(this.tenantId(t), eventKey, enabled, user.sub);
  }

  // ── consent ────────────────────────────────────────────────────────────
  setConsent(
    t: TenantContext,
    user: JwtPayload,
    phone: string,
    granted: boolean,
    source: string,
  ) {
    if (!(CONSENT_SOURCES as readonly string[]).includes(source))
      throw new BadRequestException({
        code: 'WA_VALIDATION',
        message: 'source',
      });
    return this.repo.consentSet(
      this.tenantId(t),
      phone,
      granted,
      source,
      user.sub,
    );
  }

  consent(t: TenantContext, phoneE164: string) {
    return this.repo.consent(this.tenantId(t), phoneE164);
  }

  // ── messages (branch scoped like usage) ────────────────────────────────
  async messages(
    t: TenantContext,
    user: JwtPayload,
    q: { branch_id?: string; status?: string; limit?: number },
  ) {
    const branch = await this.billing.usageBranchScope(t, user, q.branch_id);
    return this.repo.messages(this.tenantId(t), {
      branchId: branch,
      status: q.status,
      limit: Math.min(Math.max(q.limit ?? 100, 1), 500),
    });
  }

  // ── admin ──────────────────────────────────────────────────────────────
  adminAccountUpdate(
    user: JwtPayload,
    tenantId: string,
    patch: Record<string, unknown>,
    reason: string,
  ) {
    this.assertSuperadmin(user);
    return this.repo.accountUpdate(tenantId, patch, user.sub, reason);
  }

  adminReconcile(user: JwtPayload) {
    this.assertSuperadmin(user);
    return this.repo.reconcileTick();
  }

  // ── fake provider webhook (dev/test only, shared-secret protected) ─────
  fakeWebhook(
    secret: string | undefined,
    eventKey: string,
    payload: Record<string, unknown>,
  ) {
    this.assertTestEnv();
    const expected = process.env.WHATSAPP_FAKE_WEBHOOK_SECRET ?? '';
    const ok =
      !!expected &&
      !!secret &&
      secret.length === expected.length &&
      timingSafeEqual(Buffer.from(secret), Buffer.from(expected));
    if (!ok)
      throw new ForbiddenException({
        code: 'WA_WEBHOOK_SIGNATURE',
        message: 'invalid signature',
      });
    if (waEnvironment() !== 'test')
      throw new ForbiddenException({
        code: 'WA_FAKE_DISABLED',
        message: 'test only',
      });
    return this.repo.ingest('fake', eventKey, payload);
  }
}
