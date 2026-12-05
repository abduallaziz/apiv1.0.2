import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PermissionsService } from '../../core/permissions/permissions.service';
import { resolveUserPermission } from '../../core/permissions/permission-resolution.util';
import { TenantContext } from '../../core/tenant/tenant-context';
import { JwtPayload } from '../../shared/types/jwt-payload.type';
import { WaWalletRepository } from './wa-wallet.repository';
import { MockPaymentProvider, waEnvironment } from './mock-payment.provider';
import {
  AdjustDto,
  AllocationResultDto,
  CreatePurchaseDto,
  IncidentResolveDto,
  PackageUpsertDto,
  PlatformPatchDto,
  RateCreateDto,
  RefundRequestDto,
  TaxPolicyDto,
  UsageQueryDto,
} from './dto/whatsapp.dto';

const roleSet = (u: JwtPayload) =>
  Array.isArray(u.roles) && u.roles.length ? u.roles : [u.role];

/**
 * WhatsApp phase B — financial engine (DESIGN_WHATSAPP_PHASE5 v4.2). Every money movement is ONE SQL
 * function (349); this layer only does: environment gate, tenant/branch scope, permission checks.
 * No message is ever sent here and no real payment is possible (mock provider, test environment).
 */
@Injectable()
export class WhatsAppBillingService {
  private readonly logger = new Logger(WhatsAppBillingService.name);

  constructor(
    private readonly repo: WaWalletRepository,
    private readonly permissions: PermissionsService,
    private readonly mock: MockPaymentProvider,
  ) {
    if (waEnvironment() === 'live') {
      this.logger.error(
        'WHATSAPP_ENV=live is not supported in phase B: every WhatsApp money operation is refused',
      );
    }
  }

  // ── guards ─────────────────────────────────────────────────────────────
  /** phase B: only the test environment exists (live needs Meta + central billing + tax approval) */
  private env(): 'test' {
    if (waEnvironment() !== 'test') {
      throw new ForbiddenException({
        code: 'WA_LIVE_DISABLED',
        message: 'Live WhatsApp billing is not enabled (phase B is test-only)',
      });
    }
    return 'test';
  }

  private tenantId(t: TenantContext): string {
    if (!t.tenantId)
      throw new BadRequestException({
        code: 'WA_VALIDATION',
        message: 'tenant context required',
      });
    return t.tenantId;
  }

  private can(user: JwtPayload, key: string) {
    return resolveUserPermission(this.permissions, this.logger, user, key);
  }

  private assertSuperadmin(user: JwtPayload) {
    if (!roleSet(user).includes('superadmin'))
      throw new ForbiddenException({
        code: 'PERMISSION_REQUIRED',
        message: 'superadmin',
      });
  }

  /**
   * Usage scope: tenant-wide only for a central user holding whatsapp.view; a branch-bound user
   * (JWT branch_id, or an isolated tenant context) only ever sees its own branch.
   */
  async usageBranchScope(
    t: TenantContext,
    user: JwtPayload,
    requested?: string | null,
  ): Promise<string | null> {
    const roles = roleSet(user);
    const own = user.branch_id ?? (t.isolated ? t.branchId : null);
    const central =
      !own &&
      (roles.includes('owner') ||
        roles.includes('superadmin') ||
        (await this.can(user, 'whatsapp.view')));
    if (central) return requested ?? null;
    if (!own || !(await this.can(user, 'whatsapp.view.branch')))
      throw new ForbiddenException({
        code: 'PERMISSION_REQUIRED',
        message: 'whatsapp.view.branch',
      });
    if (requested && requested !== own)
      throw new ForbiddenException({
        code: 'WRONG_BRANCH',
        message: 'Other branch',
      });
    return own;
  }

  // ── tenant: wallet / packages / purchases / refunds ────────────────────
  async wallet(t: TenantContext) {
    const tenantId = this.tenantId(t);
    const [w, platform] = await Promise.all([
      this.repo.wallet(tenantId),
      this.repo.platform(),
    ]);
    const threshold = Number(
      (w?.low_balance_threshold_mr as number | null) ??
        platform.default_low_balance_threshold_mr,
    );
    const available = Number(w?.available_mr ?? 0);
    return {
      available_mr: available,
      reserved_mr: Number(w?.reserved_mr ?? 0),
      refund_pending_mr: Number(w?.refund_pending_mr ?? 0),
      consumed_mr: Number(w?.consumed_mr ?? 0),
      low_balance_threshold_mr: threshold,
      low_balance: available < threshold,
      integrity_hold: !!w?.integrity_hold,
      environment: (w?.environment as string) ?? this.env(),
      commercial_sales_enabled: !!platform.commercial_sales_enabled,
    };
  }

  /** packages with an ESTIMATED message count from the current rate (never a promise) */
  async packages() {
    const env = this.env();
    const [pk, rate] = await Promise.all([
      this.repo.packages(env),
      this.repo.effectiveRate(env, 'SA', 'UTILITY'),
    ]);
    const price = rate?.sell_price_mr ? Number(rate.sell_price_mr) : null;
    return pk.map((p) => ({
      ...p,
      estimated_messages: price
        ? Math.floor(Number(p.credit_mr) / price)
        : null,
      estimate_note:
        'estimate at the current rate; changes if the rate changes',
    }));
  }

  purchases(t: TenantContext) {
    return this.repo.purchases(this.tenantId(t));
  }

  async createPurchase(
    t: TenantContext,
    user: JwtPayload,
    dto: CreatePurchaseDto,
  ) {
    const env = this.env();
    this.mock.assertUsable();
    const p = await this.repo.rpcRow<{ id: string; total_mr: number }>(
      'fn_wa_purchase_create',
      {
        p_tenant: this.tenantId(t),
        p_branch: dto.branch_id ?? null,
        p_package: dto.package_id,
        p_idem: dto.idempotency_key,
        p_actor: user.sub,
        p_environment: env,
        p_provider: this.mock.name,
      },
    );
    return {
      purchase: p,
      payment: this.mock.createPayment(p.id, Number(p.total_mr)),
    };
  }

  /** simulated gateway webhook for the mock provider (dev/test only) */
  async mockPay(t: TenantContext, purchaseId: string, success: boolean) {
    this.env();
    this.mock.assertUsable();
    const p = await this.repo.purchase(this.tenantId(t), purchaseId);
    if (!p) throw new NotFoundException();
    const result = await this.repo.rpc<string>('fn_wa_payment_event', {
      p_provider: this.mock.name,
      p_event_id: this.mock.eventId(),
      p_purchase: p.id,
      p_provider_payment_id: `mock_pay_${p.id}`,
      p_amount_mr: Number(p.total_mr),
      p_success: success,
      p_payload: { simulated: true },
    });
    return { result };
  }

  refunds(t: TenantContext) {
    return this.repo.refunds(this.tenantId(t));
  }

  requestRefund(t: TenantContext, user: JwtPayload, dto: RefundRequestDto) {
    this.env();
    return this.repo.rpcRow('fn_wa_refund_request', {
      p_tenant: this.tenantId(t),
      p_amount: dto.amount_mr,
      p_actor: user.sub,
      p_idem: dto.idempotency_key,
    });
  }

  setThreshold(t: TenantContext, value: number | null | undefined) {
    return this.repo.rpc('fn_wa_wallet_set_threshold', {
      p_tenant: this.tenantId(t),
      p_threshold_mr: value ?? null,
    });
  }

  async usage(t: TenantContext, user: JwtPayload, q: UsageQueryDto) {
    const branch = await this.usageBranchScope(t, user, q.branch_id);
    const rows = await this.repo.usage(this.tenantId(t), q.from, q.to, branch);
    const by = new Map<
      string,
      {
        branch_id: string | null;
        messages: number;
        consumed_mr: number;
        reserved_mr: number;
        released: number;
      }
    >();
    for (const r of rows) {
      const k = r.branch_id ?? 'none';
      const e = by.get(k) ?? {
        branch_id: r.branch_id,
        messages: 0,
        consumed_mr: 0,
        reserved_mr: 0,
        released: 0,
      };
      e.messages += 1;
      if (r.status === 'settled' && !r.reconcile_credited_at)
        e.consumed_mr += Number(r.amount_mr);
      if (r.status === 'reserved') e.reserved_mr += Number(r.amount_mr);
      if (r.status === 'released') e.released += 1;
      by.set(k, e);
    }
    return { branch_scope: branch, branches: [...by.values()] };
  }

  // ── engine API for phase C (not exposed over HTTP) ─────────────────────
  reserve(
    tenantId: string,
    branchId: string | null,
    messageId: string,
    country: string,
    category: string,
  ) {
    return this.repo.rpc<{
      ok: boolean;
      code?: string;
      amount_mr?: number;
      duplicate?: boolean;
    }>('fn_wa_reserve', {
      p_tenant: tenantId,
      p_branch: branchId,
      p_message: messageId,
      p_country: country,
      p_category: category,
      p_environment: this.env(),
    });
  }

  settle(
    messageId: string,
    evidence:
      | 'delivered_webhook'
      | 'pricing_webhook'
      | 'meta_invoice'
      | 'manual_ref',
    reference?: string,
  ) {
    return this.repo.rpc<string>('fn_wa_settle', {
      p_message: messageId,
      p_evidence: evidence,
      p_reference: reference ?? null,
    });
  }

  release(messageId: string, reason: string) {
    return this.repo.rpc<string>('fn_wa_release', {
      p_message: messageId,
      p_reason: reason,
    });
  }

  markUnderReview(messageId: string, details: Record<string, unknown> = {}) {
    return this.repo.rpc<string>('fn_wa_mark_under_review', {
      p_message: messageId,
      p_details: details,
    });
  }

  // ── Sefay admin (superadmin) ───────────────────────────────────────────
  platform(user: JwtPayload) {
    this.assertSuperadmin(user);
    return this.repo.platform();
  }

  updatePlatform(user: JwtPayload, dto: PlatformPatchDto) {
    this.assertSuperadmin(user);
    return this.repo.rpcRow('fn_wa_platform_update', {
      p_patch: dto.patch,
      p_actor: user.sub,
      p_reason: dto.reason,
      p_reference: dto.reference ?? null,
    });
  }

  rates(user: JwtPayload) {
    this.assertSuperadmin(user);
    return this.repo.rates(this.env());
  }

  createRate(user: JwtPayload, dto: RateCreateDto) {
    this.assertSuperadmin(user);
    return this.repo.rpcRow('fn_wa_rate_create', {
      p_country: dto.country_code,
      p_category: dto.meta_category,
      p_meta_cost: dto.meta_cost,
      p_cost_currency: dto.cost_currency,
      p_fx_rate: dto.fx_rate,
      p_sell_price_mr: dto.sell_price_mr,
      p_environment: this.env(),
      p_effective_from: dto.effective_from ?? null,
      p_actor: user.sub,
      p_reason: dto.reason,
      p_override_reason: dto.override_reason ?? null,
    });
  }

  upsertPackage(user: JwtPayload, id: string | null, dto: PackageUpsertDto) {
    this.assertSuperadmin(user);
    return this.repo.rpcRow('fn_wa_package_upsert', {
      p_id: id,
      p_code: dto.code ?? null,
      p_name_ar: dto.name_ar ?? null,
      p_name_en: dto.name_en ?? null,
      p_price_mr: dto.price_mr ?? null,
      p_credit_mr: dto.credit_mr ?? null,
      p_environment: this.env(),
      p_is_active: dto.is_active ?? null,
      p_sort: dto.sort_order ?? null,
      p_actor: user.sub,
      p_reason: dto.reason,
    });
  }

  /** phase B: TEST tax policy only — a live policy needs the regulatory checkpoints (§9.1) */
  createTestTaxPolicy(user: JwtPayload, dto: TaxPolicyDto) {
    this.assertSuperadmin(user);
    return this.repo.rpcRow('fn_wa_tax_policy_create', {
      p_environment: this.env(),
      p_vat_registered: dto.vat_registered,
      p_vat_number: dto.vat_number ?? null,
      p_vat_rate: dto.vat_rate,
      p_invoice_mode: dto.invoice_mode,
      p_approved_by: null,
      p_approved_ref: null,
      p_actor: user.sub,
      p_reason: dto.reason,
    });
  }

  adjust(user: JwtPayload, tenantId: string, dto: AdjustDto) {
    this.assertSuperadmin(user);
    return this.repo.rpc('fn_wa_admin_adjust', {
      p_tenant: tenantId,
      p_direction: dto.direction,
      p_amount: dto.amount_mr,
      p_reason: dto.reason,
      p_reference: dto.reference,
      p_actor: user.sub,
      p_idem: dto.idempotency_key,
    });
  }

  refundsForReview(user: JwtPayload) {
    this.assertSuperadmin(user);
    return this.repo.refundsForReview();
  }

  approveRefund(user: JwtPayload, id: string, note?: string) {
    this.assertSuperadmin(user);
    return this.repo.rpcRow('fn_wa_refund_approve', {
      p_refund: id,
      p_actor: user.sub,
      p_note: note ?? null,
    });
  }

  rejectRefund(user: JwtPayload, id: string, note?: string) {
    this.assertSuperadmin(user);
    return this.repo.rpcRow('fn_wa_refund_reject', {
      p_refund: id,
      p_actor: user.sub,
      p_note: note ?? '',
    });
  }

  submitAllocation(user: JwtPayload, id: string) {
    this.assertSuperadmin(user);
    this.mock.assertUsable();
    return this.repo.rpcRow('fn_wa_refund_allocation_submit', { p_alloc: id });
  }

  markAllocationManual(user: JwtPayload, id: string, note?: string) {
    this.assertSuperadmin(user);
    return this.repo.rpcRow('fn_wa_refund_allocation_manual', {
      p_alloc: id,
      p_actor: user.sub,
      p_note: note ?? null,
    });
  }

  /** mock gateway result for an allocation (dev/test only) */
  async allocationResult(
    user: JwtPayload,
    id: string,
    dto: AllocationResultDto,
  ) {
    this.assertSuperadmin(user);
    const a = await this.repo.allocation(id);
    if (!a) throw new NotFoundException();
    const manual = a.status === 'manual_required';
    if (!manual) this.mock.assertUsable();
    const result = await this.repo.rpc<string>(
      'fn_wa_refund_allocation_result',
      {
        p_alloc: id,
        p_provider: manual ? 'manual' : this.mock.name,
        p_event_id: manual ? null : this.mock.eventId(),
        p_success: dto.success,
        p_confirmed_gateway_mr: dto.confirmed_gateway_mr ?? null,
        p_gateway_ref: dto.gateway_ref ?? null,
        p_fee_mr: dto.fee_mr ?? 0,
        p_error: dto.error ?? null,
      },
    );
    return { result };
  }

  verifyAll(user: JwtPayload) {
    this.assertSuperadmin(user);
    return this.repo
      .rpc<number>('fn_wa_wallet_verify_all', {})
      .then((mismatches) => ({ mismatches }));
  }

  rebuild(user: JwtPayload, tenantId: string) {
    this.assertSuperadmin(user);
    return this.repo.rpc('fn_wa_wallet_rebuild', { p_tenant: tenantId });
  }

  incidents(user: JwtPayload, status?: string) {
    this.assertSuperadmin(user);
    return this.repo.incidents(status);
  }

  resolveIncident(user: JwtPayload, id: string, dto: IncidentResolveDto) {
    this.assertSuperadmin(user);
    return this.repo.rpc('fn_wa_incident_resolve', {
      p_incident: id,
      p_root_cause: dto.root_cause,
      p_reference: dto.reference,
      p_actor: user.sub,
      p_target: dto.target,
    });
  }

  reconciliation(user: JwtPayload, status?: string) {
    this.assertSuperadmin(user);
    return this.repo.reconciliation(status ?? 'open');
  }
}
