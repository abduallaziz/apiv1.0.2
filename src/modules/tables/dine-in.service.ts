import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
  Optional,
} from '@nestjs/common';
import { BranchReferenceValidator } from '../invoices/branch-reference.validator';
import { TablesRepository } from './repositories/tables.repository';
import { DineInRepository } from './repositories/dine-in.repository';
import { InvoicesRepository } from '../invoices/repositories/invoices.repository';
import { PosEngine } from '../../engines/pos-engine/pos.engine';
import { PaymentEngine } from '../../engines/payment-engine/payment.engine';
import { TenantsRepository } from '../tenants/repositories/tenants.repository';
import { AuditService } from '../../core/audit/audit.service';
import { PriceResolutionService } from '../../core/pricing/price-resolution.service';
import { TenantContext } from '../../core/tenant/tenant-context';
import { BookingEngineRepository } from '../booking/booking-engine.repository';
import { bookingErrorCode, mapBookingError } from '../booking/booking-errors';
import { AddDineInItemsDto } from './dto/add-dine-in-items.dto';
import { CheckoutDineInDto } from './dto/checkout-dine-in.dto';
import { DineInOrderRow } from './tables.types';

@Injectable()
export class DineInService {
  private readonly logger = new Logger(DineInService.name);

  constructor(
    private readonly tablesRepo: TablesRepository,
    private readonly dineInRepo: DineInRepository,
    private readonly invoicesRepo: InvoicesRepository,
    private readonly posEngine: PosEngine,
    private readonly paymentEngine: PaymentEngine,
    private readonly tenantsRepo: TenantsRepository,
    private readonly auditService: AuditService,
    private readonly priceResolutionService: PriceResolutionService,
    @Optional() private readonly branchRefs?: BranchReferenceValidator,
    @Optional() private readonly bookingEngine?: BookingEngineRepository,
  ) {}

  /** Branch isolation: a table of another branch behaves as if it did not exist (no-op flag-off). */
  private async assertTableVisible(tenant: TenantContext, tableId: string) {
    if (!tenant.isolated || !tenant.branchId) return;
    const t = await this.tablesRepo.findById(tableId, tenant.tenantId, tenant.branchId);
    if (!t) throw new NotFoundException('Table not found');
  }

  async openTable(tenant: TenantContext, tableId: string, cashierId: string) {
    const table = await this.tablesRepo.findById(
      tableId,
      tenant.tenantId,
      tenant.isolated ? tenant.branchId : null,
    );
    if (!table) throw new NotFoundException('Table not found');

    // fn_open_dine_in_table re-checks availability itself (with a row lock) and
    // raises a Postgres exception otherwise — this earlier check is just a fast,
    // friendlier fail before hitting the DB for the common case.
    if (table.status !== 'available') {
      throw new BadRequestException(
        `Table is not available (status: ${table.status})`,
      );
    }

    try {
      return await this.dineInRepo.openTableAtomic(
        tenant.tenantId,
        tableId,
        table.branch_id,
        cashierId,
      );
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : (err as { message?: string })?.message ?? '';
      if (bookingErrorCode(message)) throw mapBookingError({ message });
      if (message.includes('not available')) {
        throw new BadRequestException(message);
      }
      throw err;
    }
  }

  async addItems(
    tenant: TenantContext,
    tableId: string,
    dto: AddDineInItemsDto,
  ) {
    await this.assertTableVisible(tenant, tableId);
    // الطلب المفتوح ونسبة الضريبة مستقلان تمامًا عن بعضهما — يُنفَّذان بالتوازي بدل التسلسل.
    const [order, taxRate] = await Promise.all([
      this.dineInRepo.findOpenOrderByTable(tenant.tenantId, tableId),
      this.tenantsRepo.getTaxRate(tenant.tenantId),
    ]);
    if (!order)
      throw new NotFoundException(
        'No open order for this table — open the table first',
      );

    // Never trust the client-supplied price: every line is re-priced from the
    // item/variant master data (dine-in has no audited override workflow).
    const pricedItems: Parameters<DineInRepository['insertItems']>[2] = [];
    for (const item of dto.items) {
      const official = await this.priceResolutionService.getOfficialUnitPrice(
        item.item_id,
        item.variant_id,
        tenant.tenantId,
      );
      if (official === null) {
        throw new NotFoundException({
          message: 'Item or variant not found',
          item_id: item.item_id,
        });
      }
      pricedItems.push({ ...item, unit_price: official });
    }

    await this.dineInRepo.insertItems(order.id, tenant.tenantId, pricedItems);
    return this.recalculateAndRespond(tenant, order, taxRate);
  }

  async removeItem(tenant: TenantContext, tableId: string, itemId: string) {
    await this.assertTableVisible(tenant, tableId);
    const [order, taxRate] = await Promise.all([
      this.dineInRepo.findOpenOrderByTable(tenant.tenantId, tableId),
      this.tenantsRepo.getTaxRate(tenant.tenantId),
    ]);
    if (!order)
      throw new NotFoundException(
        'No open order for this table — open the table first',
      );

    const removed = await this.dineInRepo.removeItem(
      itemId,
      order.id,
      tenant.tenantId,
    );
    if (!removed) throw new NotFoundException('Order item not found');

    return this.recalculateAndRespond(tenant, order, taxRate);
  }

  /**
   * Shared by addItems/removeItem — re-fetches the order's current items, recomputes
   * totals, persists them, and builds the response directly from what's already in
   * hand instead of a redundant getCurrentOrder() re-fetch (see §78's perf fix).
   */
  private async recalculateAndRespond(
    tenant: TenantContext,
    order: DineInOrderRow,
    taxRate: number,
  ) {
    const allItems = await this.dineInRepo.getOrderItems(order.id);
    const built = this.posEngine.buildInvoice(
      allItems.map((i) => ({
        item_id: i.item_id,
        item_name: i.item_name,
        variant_id: i.variant_id ?? undefined,
        variant_name: i.variant_name ?? undefined,
        quantity: i.qty,
        unit_price: i.price,
      })),
      undefined,
      taxRate,
    );

    await this.dineInRepo.updateOrderTotals(order.id, tenant.tenantId, {
      subtotal: built.subtotal,
      discount: built.discount_amount,
      tax: built.tax_amount,
      total: built.total,
    });

    return {
      ...order,
      subtotal: built.subtotal,
      discount: built.discount_amount,
      tax: built.tax_amount,
      total: built.total,
      items: allItems,
    };
  }

  /** Frees a table opened by mistake (only while its order has no items). */
  async releaseTable(
    tenant: TenantContext,
    tableId: string,
    userId: string,
    actorRole: string,
  ) {
    const table = await this.tablesRepo.findById(
      tableId,
      tenant.tenantId,
      tenant.isolated ? tenant.branchId : null,
    );
    if (!table) throw new NotFoundException('Table not found');
    const result = await this.dineInRepo.releaseEmptyTable(
      tenant,
      tableId,
      userId,
    );
    if (result === 'no_open_order') {
      // Booking engine (phase 3): on an activated tenant a paid table stays occupied until the
      // customer leaves — releasing it now ends the session and starts cleaning.
      const sessionId = this.bookingEngine && (await this.bookingEngine.isActivated(tenant.tenantId))
        ? await this.bookingEngine.activeSessionForTable(tenant.tenantId, tableId)
        : null;
      if (!sessionId) throw new NotFoundException('No open order for this table');
      await this.bookingEngine.rpc('fn_booking_end_session', {
        p_tenant: tenant.tenantId, p_session: sessionId, p_actor: userId, p_force: false,
      });
      await this.auditService.log({
        tenant_id: tenant.tenantId, actor_id: userId, actor_role: actorRole, action: 'dine_in.release',
        resource_type: 'table', resource_id: tableId, branch_id: table.branch_id, ip_address: '', device: '',
      });
      return { table_id: tableId, status: 'cleaning' };
    }
    if (result === 'has_items') {
      throw new BadRequestException(
        'Table has items ordered — check it out instead of releasing it',
      );
    }
    await this.auditService.log({
      tenant_id: tenant.tenantId,
      actor_id: userId,
      actor_role: actorRole,
      action: 'dine_in.release',
      resource_type: 'table',
      resource_id: tableId,
      branch_id: table.branch_id,
      ip_address: '',
      device: '',
    });
    return { table_id: tableId, status: 'available' };
  }

  async getCurrentOrder(tenant: TenantContext, tableId: string) {
    await this.assertTableVisible(tenant, tableId);
    const order = await this.dineInRepo.findOpenOrderByTable(
      tenant.tenantId,
      tableId,
    );
    if (!order) throw new NotFoundException('No open order for this table');
    const items = await this.dineInRepo.getOrderItems(order.id);
    return { ...order, items };
  }

  async checkout(
    tenant: TenantContext,
    tableId: string,
    dto: CheckoutDineInDto,
    cashierId: string,
    actorRole: string,
    ip: string,
    device: string,
  ) {
    await this.assertTableVisible(tenant, tableId);
    const order = await this.dineInRepo.findOpenOrderByTable(
      tenant.tenantId,
      tableId,
    );
    if (!order) throw new NotFoundException('No open order for this table');
    if (order.total <= 0) {
      throw new BadRequestException(
        'Cannot check out a table with no items ordered',
      );
    }

    if (dto.payment_method === 'cash') {
      if (!dto.cash_tendered) {
        throw new BadRequestException(
          'cash_tendered required for cash payment',
        );
      }
      this.paymentEngine.processCashPayment(order.total, dto.cash_tendered);
    } else if (dto.payment_method === 'split') {
      if (dto.cash_amount === undefined || dto.card_amount === undefined) {
        throw new BadRequestException(
          'cash_amount and card_amount required for split payment',
        );
      }
      this.paymentEngine.processSplitPayment(
        order.total,
        dto.cash_amount,
        dto.card_amount,
      );
    }

    // The customer link comes from the client: it must belong to this tenant
    // (fn_checkout_dine_in_table writes it without checking ownership).
    if (
      dto.customer_id &&
      !(await this.dineInRepo.customerBelongsToTenant(
        tenant.tenantId,
        dto.customer_id,
      ))
    ) {
      throw new BadRequestException('Customer not found');
    }
    // branch isolation: the customer must belong to the order's branch (no-op flag-off)
    await this.branchRefs?.assertSameBranch(tenant, order.branch_id, {
      customerId: dto.customer_id,
    });

    // ذرّي عبر fn_checkout_dine_in_table — إنهاء الطلب وتحرير الطاولة بمعاملة واحدة،
    // بدل خطوتين منفصلتين قد تتباعدان لو فشلت الثانية بعد نجاح الأولى.
    const numberFormat = await this.invoicesRepo.getInvoiceNumberFormat(
      tenant.tenantId,
      order.branch_id,
    );
    const finalized = await this.dineInRepo.checkoutAtomic(
      tenant,
      order.id,
      tableId,
      dto.payment_method,
      dto.customer_id ?? null,
      numberFormat,
      await this.dineInRepo.findOpenShiftId(
        tenant.tenantId,
        cashierId,
        order.branch_id,
      ),
    );
    if (!finalized) {
      throw new BadRequestException(
        'Order was already checked out or no longer open',
      );
    }

    await this.auditService.log({
      tenant_id: tenant.tenantId,
      actor_id: cashierId,
      actor_role: actorRole,
      action: 'dine_in.checkout',
      resource_type: 'order',
      resource_id: order.id,
      branch_id: (order as { branch_id?: string | null }).branch_id,
      after_data: {
        total: order.total,
        payment_method: dto.payment_method,
        table_id: tableId,
      },
      ip_address: ip,
      device,
    });

    // خصم المخزون: نفس منطق POS العادي، best-effort (راجع STATUS.md §64)
    const warehouseId = await this.invoicesRepo.getBranchDefaultWarehouse(
      order.branch_id,
    );
    if (warehouseId) {
      const items = await this.dineInRepo.getOrderItems(order.id);
      this.invoicesRepo
        .deductStockForSale(
          tenant.tenantId,
          warehouseId,
          order.id,
          cashierId,
          items.map((i) => ({
            item_id: i.item_id,
            variant_id: i.variant_id ?? null,
            quantity: i.qty,
          })),
        )
        .catch((err) => {
          this.logger.warn(
            `Stock deduction failed for dine-in order ${order.id}: ${err instanceof Error ? err.message : String(err)}`,
          );
        });
    }

    return {
      id: order.id,
      invoice_no: finalized.invoice_no,
      total: order.total,
      status: 'completed',
    };
  }
}
