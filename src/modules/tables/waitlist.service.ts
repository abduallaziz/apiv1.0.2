import {
  Injectable,
  Optional,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { WaitlistRepository } from './repositories/waitlist.repository';
import { TablesRepository } from './repositories/tables.repository';
import { assertPartyFits } from './reservation-rules';
import { DineInService } from './dine-in.service';
import { CreateWaitlistEntryDto } from './dto/create-waitlist-entry.dto';
import { TenantContext } from '../../core/tenant/tenant-context';
import { BookingEngineRepository } from '../booking/booking-engine.repository';

@Injectable()
export class WaitlistService {
  constructor(
    private readonly repo: WaitlistRepository,
    private readonly dineInService: DineInService,
    private readonly tablesRepo: TablesRepository,
    @Optional() private readonly engine?: BookingEngineRepository,
  ) {}

  /** Booking engine activated for this tenant (permanent): writes must go through the engine. */
  private async activated(tenantId: string | null): Promise<boolean> {
    return !!this.engine && (await this.engine.isActivated(tenantId));
  }

  findAll(tenant: TenantContext, branchId?: string, status?: string) {
    const scoped = tenant.isolated && tenant.branchId ? tenant.branchId : branchId;
    return this.repo.findAll(tenant.tenantId, scoped, status);
  }

  async create(tenant: TenantContext, dto: CreateWaitlistEntryDto) {
    const branchOk = await this.repo.branchBelongsToTenant(
      dto.branch_id,
      tenant.tenantId,
    );
    if (!branchOk) throw new BadRequestException('Branch not found');
    if (tenant.isolated && tenant.branchId && dto.branch_id !== tenant.branchId) {
      throw new BadRequestException('A waitlist entry can only be created in the working branch');
    }
    if (await this.activated(tenant.tenantId)) {
      const row = await this.engine.rpcRow<{ id: string }>('fn_booking_waitlist_add', {
        p_tenant: tenant.tenantId, p_branch: dto.branch_id, p_activity: null, p_customer: dto.customer_name,
        p_phone: dto.customer_phone ?? null, p_party: dto.party_size ?? null, p_preferred_kind: null,
        p_quoted: dto.quoted_wait_minutes ?? null, p_actor: null, p_request_key: null,
      });
      return this.repo.findById(row.id, tenant.tenantId);
    }
    return this.repo.create(tenant.tenantId, dto);
  }

  async seat(
    tenant: TenantContext,
    id: string,
    tableId: string,
    actorId: string,
  ) {
    const entry = await this.repo.findById(id, tenant.tenantId);
    if (!entry) throw new NotFoundException('Waitlist entry not found');
    if (entry.status !== 'waiting') {
      throw new BadRequestException(
        `Cannot seat an entry with status: ${entry.status}`,
      );
    }

    // Capacity check: the party must fit the chosen table (B-20).
    const table = await this.tablesRepo.findById(tableId, tenant.tenantId);
    if (!table) throw new NotFoundException('Table not found');
    assertPartyFits(entry.party_size as number, table.capacity);

    if (await this.activated(tenant.tenantId)) {
      // seat + session + open bill in one engine transaction
      const res = await this.engine.resourceIdForTable(tenant.tenantId, tableId);
      if (!res) throw new NotFoundException('Table not found');
      await this.engine.rpc('fn_booking_waitlist_assign', {
        p_tenant: tenant.tenantId, p_id: id, p_resource_ids: [res.id], p_actor: actorId,
        p_override: false, p_order_id: null, p_open_order: true,
      });
      return this.repo.findById(id, tenant.tenantId);
    }

    // كان يضبط حالة الطاولة "مشغولة" مباشرة (بعد تحقق يدوي مكرَّر) بدون إنشاء أي طلب —
    // نفس خلل الحجوزات أعلاه بالضبط. openTable() يفعل التحقق + الإنشاء + ضبط الحالة
    // كعملية واحدة متسقة، فأزلنا التكرار هنا بدل نسخه.
    await this.dineInService.openTable(tenant, tableId, actorId);
    return this.repo.seat(id, tenant.tenantId, tableId);
  }

  async cancel(tenant: TenantContext, id: string) {
    const entry = await this.repo.findById(id, tenant.tenantId);
    if (!entry) throw new NotFoundException('Waitlist entry not found');
    if (entry.status !== 'waiting') {
      throw new BadRequestException(
        `Cannot cancel an entry with status: ${entry.status}`,
      );
    }
    if (await this.activated(tenant.tenantId)) {
      await this.engine.rpc('fn_booking_waitlist_cancel', { p_tenant: tenant.tenantId, p_id: id, p_actor: null });
      return this.repo.findById(id, tenant.tenantId);
    }
    return this.repo.cancel(id, tenant.tenantId);
  }
}
