import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Logger, Optional } from '@nestjs/common';
import {
  InvoiceViewScopeService,
  InvoiceViewer,
} from '../../core/security/invoice-view-scope';
import { TenantContext } from '../../core/tenant/tenant.context';
import { AuditService } from '../../core/audit/audit.service';
import { RedisCacheService } from '../../core/cache/redis-cache.service';
import { ZatcaService } from '../zatca/zatca.service';
import {
  SalesReturnResult,
  SalesReturnsRepository,
} from './sales-returns.repository';
import { CreateSalesReturnDto } from './dto/create-sales-return.dto';

// Postgres RAISE EXCEPTION from fn_create_sales_return surfaces as code
// P0001: those are business-rule rejections (quantity > remaining, no open
// register for a cash refund, order not completed, closed fiscal period ...)
// and are returned to the client as 400 with the database message.
function toBadRequest(err: unknown): never {
  const e = err as { code?: string; message?: string };
  if (e?.code === 'P0001' && e.message) {
    throw new BadRequestException(e.message);
  }
  // Not a business rule: keep the real database error in the server log (the client only gets a 500).
  new Logger('SalesReturns').error(`fn_create_sales_return failed: code=${e?.code} message=${e?.message}`);
  throw err;
}

@Injectable()
export class SalesReturnsService {
  private readonly logger = new Logger(SalesReturnsService.name);

  constructor(
    private readonly repo: SalesReturnsRepository,
    private readonly audit: AuditService,
    private readonly cache: RedisCacheService,
    private readonly zatca: ZatcaService,
    // Fail closed: without the scope service every return read/preview/create is refused (404).
    @Optional() private readonly viewScope?: InvoiceViewScopeService,
  ) {}

  /** S2: 404 (same as "not found") unless the viewer may see the invoice - runs before any return logic. */
  private async assertViewer(
    tenant: TenantContext,
    orderId: string,
    viewer: InvoiceViewer,
  ) {
    let row: Awaited<ReturnType<SalesReturnsRepository['findViewRow']>> = null;
    try {
      row = await this.repo.findViewRow(tenant.tenantId, orderId);
    } catch {
      row = null; // fail closed: an unreadable order is a 404
    }
    if (
      !row ||
      !this.viewScope ||
      !(await this.viewScope.canView(viewer, row, 'invoice'))
    ) {
      throw new NotFoundException('Invoice not found');
    }
  }

  /** Branch isolation: an order of another branch behaves as if it did not exist. */
  private async assertOrderVisible(tenant: TenantContext, orderId: string) {
    if (!tenant.isolated || !tenant.branchId) return;
    if (!(await this.repo.orderInBranch(tenant.tenantId, orderId, tenant.branchId))) {
      throw new NotFoundException('Invoice not found');
    }
  }

  async getForOrder(
    tenant: TenantContext,
    orderId: string,
    viewer: InvoiceViewer,
  ) {
    await this.assertViewer(tenant, orderId, viewer);
    await this.assertOrderVisible(tenant, orderId);
    const info = await this.repo.getOrderReturnInfo(tenant.tenantId, orderId);
    if (!info) throw new NotFoundException('Invoice not found');
    return info;
  }

  private async run(
    tenant: TenantContext,
    orderId: string,
    dto: CreateSalesReturnDto,
    actorId: string,
    dryRun: boolean,
    viewer: InvoiceViewer,
  ): Promise<SalesReturnResult> {
    await this.assertViewer(tenant, orderId, viewer);
    // A cash refund is paid from the CURRENT open register of the person
    // processing the return (owner decision 2026-11-09); the database
    // function rejects a cash refund when this is null.
    await this.assertOrderVisible(tenant, orderId);
    const shiftId =
      tenant.isolated && tenant.branchId
        ? await this.repo.findOpenShiftId(tenant.tenantId, actorId, tenant.branchId)
        : await this.repo.findOpenShiftId(tenant.tenantId, actorId);
    try {
      return await this.repo.callCreate({
        tenantId: tenant.tenantId,
        orderId,
        actorId,
        shiftId,
        reason: dto.reason ?? null,
        items: dto.items.map((i) => ({
          order_item_id: i.order_item_id,
          quantity: i.quantity,
        })),
        dryRun,
      });
    } catch (err) {
      return toBadRequest(err);
    }
  }

  preview(
    tenant: TenantContext,
    orderId: string,
    dto: CreateSalesReturnDto,
    actorId: string,
    viewer: InvoiceViewer,
  ) {
    return this.run(tenant, orderId, dto, actorId, true, viewer);
  }

  async create(
    tenant: TenantContext,
    orderId: string,
    dto: CreateSalesReturnDto,
    actorId: string,
    actorRole: string,
    ip: string,
    device: string,
    viewer: InvoiceViewer,
  ) {
    const result = await this.run(tenant, orderId, dto, actorId, false, viewer);

    await this.audit.log({
      tenant_id: tenant.tenantId,
      actor_id: actorId,
      actor_role: actorRole,
      action: 'invoice.return',
      resource_type: 'invoice',
      resource_id: orderId,
      after_data: {
        return_id: result.id,
        refund_total: result.refund_total,
        refund_cash: result.refund_cash,
        refund_noncash: result.refund_noncash,
        reason: dto.reason ?? null,
        lines: result.lines,
      },
      ip_address: ip,
      device,
    });

    // ZATCA: a return against a sale that produced a document gets its own credit note (381), for
    // exactly the returned lines and refund amount (off unless ZATCA_ENABLED). Best-effort: a failure
    // here must never roll back the refund the customer already received.
    if (this.zatca.enabled && result.id) {
      await this.zatca
        .issueCreditNote(tenant, orderId, dto.reason ?? 'return', {
          returnId: result.id,
          lines: result.lines.map((l) => ({ item_name: l.item_name, quantity: l.quantity })),
          lineValueTotal: parseFloat(result.lines.reduce((s, l) => s + l.line_value, 0).toFixed(2)),
          netAmount: result.net_amount,
          taxAmount: result.tax_amount,
          refundTotal: result.refund_total,
        })
        .catch((err) => this.logger.error(`ZATCA credit note failed for return ${result.id}: ${err?.message ?? err}`));
    }

    await this.cache.delByPrefix(`invoices:list:tenant:${tenant.tenantId}:`);
    return result;
  }
}
