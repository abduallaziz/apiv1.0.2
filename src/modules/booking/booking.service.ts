import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { TenantContext } from '../../core/tenant/tenant-context';
import { PermissionsService } from '../../core/permissions/permissions.service';
import { resolveUserPermission } from '../../core/permissions/permission-resolution.util';
import { JwtPayload } from '../../shared/types/jwt-payload.type';
import { BookingEngineRepository } from './booking-engine.repository';
import {
  AddWaitlistDto,
  AssignWaitlistDto,
  BookingSettingsDto,
  CheckInDto,
  CreateBookingReservationDto,
  EditBookingReservationDto,
  StartSessionDto,
} from './dto/booking.dto';

type Entity =
  | 'table_reservations'
  | 'waitlist_entries'
  | 'booking_sessions'
  | 'booking_resources';

/**
 * New booking endpoints (design §5). Every write is one engine SQL function (one transaction);
 * this layer only does: engine-enabled gate, branch scope, and the sensitive-permission checks.
 */
@Injectable()
export class BookingService {
  private readonly logger = new Logger(BookingService.name);

  constructor(
    private readonly repo: BookingEngineRepository,
    private readonly permissions: PermissionsService,
  ) {}

  // ── guards ─────────────────────────────────────────────────────────────
  private async assertEnabled(tenant: TenantContext) {
    const f = await this.repo.flags(tenant.tenantId);
    if (!f?.booking_engine_enabled) {
      throw new ConflictException({
        code: 'BOOKING_ENGINE_DISABLED',
        message: 'The booking engine is not enabled for this business yet',
      });
    }
  }

  /** Branch the caller may act on: an isolated (branch-bound) user only ever gets its own branch. */
  private scope(tenant: TenantContext, requested?: string | null): string {
    if (tenant.isolated && tenant.branchId) {
      if (requested && requested !== tenant.branchId)
        throw new ForbiddenException({
          code: 'WRONG_BRANCH',
          message: 'Other branch',
        });
      return tenant.branchId;
    }
    if (!requested)
      throw new BadRequestException({
        code: 'VALIDATION',
        message: 'branch_id is required',
      });
    return requested;
  }

  private async scopeEntity(tenant: TenantContext, table: Entity, id: string) {
    const branch = await this.repo.entityBranch(table, id, tenant.tenantId);
    if (branch === undefined) throw new NotFoundException();
    if (
      tenant.isolated &&
      tenant.branchId &&
      branch &&
      branch !== tenant.branchId
    )
      throw new NotFoundException();
    return branch;
  }

  private async can(user: JwtPayload, key: string) {
    return resolveUserPermission(this.permissions, this.logger, user, key);
  }

  private async require(user: JwtPayload, key: string) {
    if (!(await this.can(user, key)))
      throw new ForbiddenException({
        code: 'PERMISSION_REQUIRED',
        message: key,
      });
  }

  // ── board ──────────────────────────────────────────────────────────────
  async board(
    tenant: TenantContext,
    branchId: string | undefined,
    since?: string,
  ) {
    await this.assertEnabled(tenant);
    return this.repo.board(
      tenant.tenantId,
      this.scope(tenant, branchId),
      since,
    );
  }

  // ── sessions ───────────────────────────────────────────────────────────
  async startSession(
    tenant: TenantContext,
    user: JwtPayload,
    dto: StartSessionDto,
  ) {
    await this.assertEnabled(tenant);
    const branch = this.scope(tenant, dto.branch_id);
    const r = await this.repo.rpc<{ session_id: string }>(
      'fn_booking_start_session',
      {
        p_tenant: tenant.tenantId,
        p_branch: branch,
        p_activity: dto.activity_code,
        p_resource_ids: dto.resource_ids,
        p_party: dto.party_size ?? null,
        p_order_id: null,
        p_actor: user.sub,
        p_request_key: dto.request_key ?? null,
      },
    );
    return r;
  }

  async endSession(
    tenant: TenantContext,
    user: JwtPayload,
    id: string,
    force = false,
  ) {
    await this.assertEnabled(tenant);
    await this.scopeEntity(tenant, 'booking_sessions', id);
    if (force) await this.require(user, 'booking.override_no_show');
    return this.repo.rpc('fn_booking_end_session', {
      p_tenant: tenant.tenantId,
      p_session: id,
      p_actor: user.sub,
      p_force: force,
    });
  }

  async finishCleaning(
    tenant: TenantContext,
    user: JwtPayload,
    resourceId: string,
  ) {
    await this.assertEnabled(tenant);
    await this.scopeEntity(tenant, 'booking_resources', resourceId);
    await this.repo.rpc('fn_booking_finish_cleaning', {
      p_tenant: tenant.tenantId,
      p_resource: resourceId,
      p_actor: user.sub,
    });
    return { resource_id: resourceId };
  }

  // ── reservations ───────────────────────────────────────────────────────
  async createReservation(
    tenant: TenantContext,
    user: JwtPayload,
    dto: CreateBookingReservationDto,
  ) {
    await this.assertEnabled(tenant);
    const branch = this.scope(tenant, dto.branch_id);
    return this.repo.rpcRow('fn_booking_reservation_create', {
      p_tenant: tenant.tenantId,
      p_branch: branch,
      p_activity: dto.activity_code,
      p_resource_ids: dto.resource_ids,
      p_customer: dto.customer_name,
      p_phone: dto.customer_phone ?? null,
      p_party: dto.party_size ?? null,
      p_start: dto.start_at,
      p_end: dto.end_at ?? null,
      p_notes: dto.notes ?? null,
      p_actor: user.sub,
      p_request_key: dto.request_key ?? null,
    });
  }

  async editReservation(
    tenant: TenantContext,
    user: JwtPayload,
    id: string,
    dto: EditBookingReservationDto,
  ) {
    await this.assertEnabled(tenant);
    await this.scopeEntity(tenant, 'table_reservations', id);
    return this.repo.rpcRow('fn_booking_reservation_edit', {
      p_tenant: tenant.tenantId,
      p_id: id,
      p_version: dto.version ?? null,
      p_resource_ids: dto.resource_ids ?? null,
      p_customer: dto.customer_name ?? null,
      p_phone: dto.customer_phone ?? null,
      p_party: dto.party_size ?? null,
      p_start: dto.start_at ?? null,
      p_end: dto.end_at ?? null,
      p_notes: dto.notes ?? null,
      p_actor: user.sub,
    });
  }

  async cancelReservation(tenant: TenantContext, user: JwtPayload, id: string) {
    await this.assertEnabled(tenant);
    await this.scopeEntity(tenant, 'table_reservations', id);
    return this.repo.rpcRow('fn_booking_reservation_cancel', {
      p_tenant: tenant.tenantId,
      p_id: id,
      p_actor: user.sub,
      p_soft_delete: false,
    });
  }

  async markNoShow(tenant: TenantContext, user: JwtPayload, id: string) {
    await this.assertEnabled(tenant);
    await this.scopeEntity(tenant, 'table_reservations', id);
    return this.repo.rpcRow('fn_booking_reservation_mark_no_show', {
      p_tenant: tenant.tenantId,
      p_id: id,
      p_actor: user.sub,
    });
  }

  async checkIn(
    tenant: TenantContext,
    user: JwtPayload,
    id: string,
    dto: CheckInDto,
  ) {
    await this.assertEnabled(tenant);
    await this.scopeEntity(tenant, 'table_reservations', id);
    const override = !!dto.accept_late;
    if (override) await this.require(user, 'booking.override_no_show');
    return this.repo.rpcRow('fn_booking_reservation_check_in', {
      p_tenant: tenant.tenantId,
      p_id: id,
      p_actor: user.sub,
      p_override: override,
      p_resource_ids: dto.resource_ids ?? null,
      p_order_id: null,
      p_open_order: !!dto.open_order,
    });
  }

  // ── waitlist ───────────────────────────────────────────────────────────
  async addWaitlist(
    tenant: TenantContext,
    user: JwtPayload,
    dto: AddWaitlistDto,
  ) {
    await this.assertEnabled(tenant);
    const branch = this.scope(tenant, dto.branch_id);
    return this.repo.rpcRow('fn_booking_waitlist_add', {
      p_tenant: tenant.tenantId,
      p_branch: branch,
      p_activity: dto.activity_code,
      p_customer: dto.customer_name,
      p_phone: dto.customer_phone ?? null,
      p_party: dto.party_size ?? null,
      p_preferred_kind: dto.preferred_kind ?? null,
      p_quoted: dto.quoted_wait_minutes ?? null,
      p_actor: user.sub,
      p_request_key: dto.request_key ?? null,
    });
  }

  async callWaitlist(tenant: TenantContext, user: JwtPayload, id: string) {
    await this.assertEnabled(tenant);
    await this.scopeEntity(tenant, 'waitlist_entries', id);
    return this.repo.rpcRow('fn_booking_waitlist_call', {
      p_tenant: tenant.tenantId,
      p_id: id,
      p_actor: user.sub,
    });
  }

  async assignWaitlist(
    tenant: TenantContext,
    user: JwtPayload,
    id: string,
    dto: AssignWaitlistDto,
  ) {
    await this.assertEnabled(tenant);
    await this.scopeEntity(tenant, 'waitlist_entries', id);
    const override = !!dto.accept_late;
    if (override) await this.require(user, 'booking.override_no_show');
    return this.repo.rpcRow('fn_booking_waitlist_assign', {
      p_tenant: tenant.tenantId,
      p_id: id,
      p_resource_ids: dto.resource_ids,
      p_actor: user.sub,
      p_override: override,
      p_order_id: null,
      p_open_order: !!dto.open_order,
    });
  }

  async cancelWaitlist(tenant: TenantContext, user: JwtPayload, id: string) {
    await this.assertEnabled(tenant);
    await this.scopeEntity(tenant, 'waitlist_entries', id);
    return this.repo.rpcRow('fn_booking_waitlist_cancel', {
      p_tenant: tenant.tenantId,
      p_id: id,
      p_actor: user.sub,
    });
  }

  async reorderWaitlist(
    tenant: TenantContext,
    user: JwtPayload,
    id: string,
    beforeId?: string,
  ) {
    await this.assertEnabled(tenant);
    await this.scopeEntity(tenant, 'waitlist_entries', id);
    return this.repo.rpcRow('fn_booking_waitlist_reorder', {
      p_tenant: tenant.tenantId,
      p_id: id,
      p_before: beforeId ?? null,
      p_actor: user.sub,
    });
  }

  // ── settings (tenant row + branch override rows) ─────────────────────────
  async getSettings(tenant: TenantContext, branchId?: string) {
    const branch =
      tenant.isolated && tenant.branchId ? tenant.branchId : (branchId ?? null);
    const [rows, effective] = await Promise.all([
      this.repo.settingsRows(tenant.tenantId, branch),
      branch
        ? this.repo.rpcRow('fn_booking_effective_settings', {
            p_tenant: tenant.tenantId,
            p_branch: branch,
          })
        : null,
    ]);
    return {
      tenant:
        rows.find((r: { branch_id: string | null }) => r.branch_id === null) ??
        null,
      branch: branch
        ? (rows.find(
            (r: { branch_id: string | null }) => r.branch_id === branch,
          ) ?? null)
        : null,
      effective,
    };
  }

  async putSettings(
    tenant: TenantContext,
    user: JwtPayload,
    dto: BookingSettingsDto,
  ) {
    const { branch_id, ...values } = dto;
    const tenantWide = await this.can(user, 'booking.settings');
    if (!branch_id) {
      if (!tenantWide)
        throw new ForbiddenException({
          code: 'PERMISSION_REQUIRED',
          message: 'booking.settings',
        });
    } else {
      if (tenant.isolated && tenant.branchId && branch_id !== tenant.branchId) {
        throw new ForbiddenException({
          code: 'WRONG_BRANCH',
          message: 'Other branch',
        });
      }
      if (!tenantWide) {
        await this.require(user, 'booking.settings.branch');
        // a branch-level manager may edit only the branch it is bound to
        if (!tenant.branchId || tenant.branchId !== branch_id) {
          throw new ForbiddenException({
            code: 'WRONG_BRANCH',
            message: 'Own branch only',
          });
        }
      }
    }
    await this.repo.upsertSettings(
      tenant.tenantId,
      branch_id ?? null,
      values,
      user.sub,
    );
    return this.getSettings(tenant, branch_id);
  }

  // ── rollout operations (§9) — superadmin only ────────────────────────────
  private assertPlatformAdmin(user: JwtPayload) {
    const roles = Array.isArray(user.roles) ? user.roles : [user.role];
    if (!roles.includes('superadmin'))
      throw new ForbiddenException({
        code: 'PERMISSION_REQUIRED',
        message: 'superadmin',
      });
  }

  async adminOp(
    user: JwtPayload,
    op: 'activate' | 'rollback' | 'reconcile' | 'health',
    tenantId: string,
  ) {
    this.assertPlatformAdmin(user);
    const fn = {
      activate: 'fn_booking_engine_activate',
      rollback: 'fn_booking_engine_rollback',
      reconcile: 'fn_booking_engine_reconcile',
      health: 'fn_booking_health',
    }[op];
    const args: Record<string, unknown> = { p_tenant: tenantId };
    if (op !== 'health') args.p_actor = user.sub;
    return this.repo.rpc(fn, args);
  }
}
