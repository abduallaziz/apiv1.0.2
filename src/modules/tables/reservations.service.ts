import {
  Injectable,
  Optional,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { BookingEngineRepository } from '../booking/booking-engine.repository';
import { ReservationsRepository } from './repositories/reservations.repository';
import { DineInService } from './dine-in.service';
import { CreateReservationDto } from './dto/create-reservation.dto';
import { UpdateReservationDto } from './dto/update-reservation.dto';
import { TenantContext } from '../../core/tenant/tenant-context';
import {
  assertNoConflict,
  assertNotInPast,
  assertPartyFits,
  canChangeStatus,
  conflictWindow,
  ReservationStatus,
} from './reservation-rules';

@Injectable()
export class ReservationsService {
  constructor(
    private readonly repo: ReservationsRepository,
    private readonly dineInService: DineInService,
    @Optional() private readonly engine?: BookingEngineRepository,
  ) {}

  /** Booking engine activated for this tenant (permanent): writes must go through the engine. */
  private async activated(tenantId: string | null): Promise<boolean> {
    return !!this.engine && (await this.engine.isActivated(tenantId));
  }

  private isolatedBranch(tenant: TenantContext): string | null {
    return tenant.isolated && tenant.branchId ? tenant.branchId : null;
  }

  async findAll(
    tenant: TenantContext,
    filters: { tableId?: string; from?: string; to?: string; status?: string },
  ) {
    return this.repo.findAll(
      tenant.tenantId,
      filters,
      this.isolatedBranch(tenant),
      await this.activated(tenant.tenantId),
    );
  }

  async findOne(id: string, tenant: TenantContext) {
    const reservation = await this.repo.findById(
      id,
      tenant.tenantId,
      this.isolatedBranch(tenant),
      await this.activated(tenant.tenantId),
    );
    if (!reservation) throw new NotFoundException('Reservation not found');
    return reservation;
  }

  async create(tenant: TenantContext, dto: CreateReservationDto) {
    const table = await this.repo.findTable(
      dto.table_id,
      tenant.tenantId,
      this.isolatedBranch(tenant),
    );
    if (!table) throw new BadRequestException('Table not found');
    assertNotInPast(dto.reservation_time);
    assertPartyFits(dto.party_size, table.capacity);
    // Booking engine (phase 3): an activated tenant writes only through the engine, which enforces
    // overlaps in the DB (EXCLUDE). Response shape is unchanged (re-read via the same repository).
    if (await this.activated(tenant.tenantId)) {
      const res = await this.engine.resourceIdForTable(tenant.tenantId, dto.table_id);
      if (!res) throw new BadRequestException('Table not found');
      const row = await this.engine.rpcRow<{ id: string }>('fn_booking_reservation_create', {
        p_tenant: tenant.tenantId, p_branch: res.branch_id, p_activity: res.activity_code, p_resource_ids: [res.id],
        p_customer: dto.customer_name, p_phone: dto.customer_phone ?? null, p_party: dto.party_size ?? null,
        p_start: dto.reservation_time, p_end: null, p_notes: dto.notes ?? null, p_actor: null, p_request_key: null,
      });
      return this.findOne(row.id, tenant);
    }
    await this.checkConflict(tenant, dto.table_id, dto.reservation_time);
    return this.repo.create(tenant.tenantId, dto);
  }

  async update(
    id: string,
    tenant: TenantContext,
    dto: UpdateReservationDto,
    actorId: string,
  ) {
    const reservation = await this.findOne(id, tenant);
    const from = reservation.status as ReservationStatus;
    const to = dto.status ?? from;

    if (!canChangeStatus(from, to)) {
      throw new BadRequestException(
        `Cannot change a ${from} reservation to ${to}`,
      );
    }
    if (await this.activated(tenant.tenantId)) {
      return this.updateViaEngine(id, tenant, dto, actorId, from, to);
    }
    // Details (time/party/name/notes) can only be edited while it is still open.
    const editsDetails =
      dto.reservation_time !== undefined ||
      dto.party_size !== undefined ||
      dto.customer_name !== undefined ||
      dto.customer_phone !== undefined ||
      dto.notes !== undefined;
    if (editsDetails && from !== 'confirmed') {
      throw new BadRequestException(
        'Only a confirmed reservation can be edited',
      );
    }

    if (to === 'confirmed') {
      const timeChanged = dto.reservation_time !== undefined;
      const reconfirm = from !== 'confirmed';
      if (timeChanged || dto.party_size !== undefined || reconfirm) {
        const table = await this.repo.findTable(
          reservation.table_id,
          tenant.tenantId,
        );
        if (!table) throw new BadRequestException('Table not found');
        const time = dto.reservation_time ?? reservation.reservation_time;
        if (timeChanged || reconfirm) assertNotInPast(time);
        assertPartyFits(
          dto.party_size ?? reservation.party_size,
          table.capacity,
        );
        if (timeChanged || reconfirm) {
          await this.checkConflict(tenant, reservation.table_id, time, id);
        }
      }
    }

    // كان يضبط حالة الطاولة "مشغولة" مباشرة بدون إنشاء أي طلب فعلي — فيظهر الموظف
    // "الطاولة مشغولة" لكن أي محاولة إضافة صنف ترمي "No open order for this table"،
    // لأن جدول الطلبات (orders) لا يعرف شيئًا عن هذا الحجز إطلاقًا. الحل الجذري:
    // فتح الطاولة فعليًا (إنشاء الطلب + ضبط الحالة معًا بعملية واحدة متسقة) بدل تكرار
    // نصف المنطق هنا فقط.
    if (to === 'seated' && from !== 'seated') {
      await this.dineInService.openTable(tenant, reservation.table_id, actorId);
    }

    return this.repo.update(id, tenant.tenantId, dto);
  }

  async remove(id: string, tenant: TenantContext) {
    await this.findOne(id, tenant);
    if (await this.activated(tenant.tenantId)) {
      // history is never hard-deleted once the engine is active: cancel + soft delete
      await this.engine.rpc('fn_booking_reservation_cancel', {
        p_tenant: tenant.tenantId, p_id: id, p_actor: null, p_soft_delete: true,
      });
      return { id };
    }
    await this.repo.remove(id, tenant.tenantId);
    return { id };
  }

  /** Same PATCH contract, executed by the engine functions (activated tenants only). */
  private async updateViaEngine(
    id: string,
    tenant: TenantContext,
    dto: UpdateReservationDto,
    actorId: string,
    from: ReservationStatus,
    to: ReservationStatus,
  ) {
    const p = { p_tenant: tenant.tenantId, p_id: id, p_actor: actorId };
    const editsDetails =
      dto.reservation_time !== undefined || dto.party_size !== undefined ||
      dto.customer_name !== undefined || dto.customer_phone !== undefined || dto.notes !== undefined;
    if (editsDetails && from !== 'confirmed') {
      throw new BadRequestException('Only a confirmed reservation can be edited');
    }
    if (from === to || to === 'confirmed') {
      if (from !== 'confirmed') await this.engine.rpc('fn_booking_reservation_reopen', p);
      if (editsDetails) {
        if (dto.reservation_time !== undefined) assertNotInPast(dto.reservation_time);
        await this.engine.rpc('fn_booking_reservation_edit', {
          p_tenant: tenant.tenantId, p_id: id, p_version: null, p_resource_ids: null,
          p_customer: dto.customer_name ?? null, p_phone: dto.customer_phone ?? null,
          p_party: dto.party_size ?? null, p_start: dto.reservation_time ?? null, p_end: null,
          p_notes: dto.notes ?? null, p_actor: actorId,
        });
      }
    } else if (to === 'cancelled') {
      await this.engine.rpc('fn_booking_reservation_cancel', { ...p, p_soft_delete: false });
    } else if (to === 'no_show') {
      await this.engine.rpc('fn_booking_reservation_mark_no_show', p);
    } else if (to === 'seated') {
      // seat + open the bill in ONE transaction (legacy did openTable then update)
      await this.engine.rpc('fn_booking_reservation_check_in', {
        ...p, p_override: false, p_resource_ids: null, p_order_id: null, p_open_order: true,
      });
    }
    return this.findOne(id, tenant);
  }

  private async checkConflict(
    tenant: TenantContext,
    tableId: string,
    time: string,
    excludeId?: string,
  ) {
    const w = conflictWindow(time);
    assertNoConflict(
      await this.repo.countActiveInWindow(
        tenant.tenantId,
        tableId,
        w.from,
        w.to,
        excludeId,
      ),
    );
  }
}
