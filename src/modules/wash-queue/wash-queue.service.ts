import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { TenantContext } from '../../core/tenant/tenant.context';
import { AuditService } from '../../core/audit/audit.service';
import { BranchReferenceValidator } from '../invoices/branch-reference.validator';
import { WashJob, WashQueueRepository } from './wash-queue.repository';
import { CreateWashJobDto } from './dto/create-wash-job.dto';
import { ChangeWashStatusDto } from './dto/change-status.dto';
import {
  CreateStationDto,
  ReplaceStagesDto,
  UpdateQueueSettingsDto,
  UpdateStationDto,
} from './dto/queue-v2.dto';
import {
  toEnglishDigits,
  normalizePlate,
} from '../customers/customer-normalize';
import { CAR_READY_NOTIFIER, CarReadyNotifier } from './car-ready-notifier';
import {
  canRewash,
  canTransition,
  isRewash,
  WASH_STATUSES,
} from './wash-queue.state-machine';

// RAISE EXCEPTION in the wash functions (code P0001, message "WASH_XXX: ...")
// are business-rule rejections -> 400 (404 for not-found, 403 for re-wash).
function mapDbError(err: unknown): never {
  const e = err as { code?: string; message?: string };
  if (e?.code === 'P0001' && e.message) {
    if (e.message.startsWith('WASH_JOB_NOT_FOUND')) {
      throw new NotFoundException('Wash job not found');
    }
    if (e.message.startsWith('WASH_REWASH_NOT_ALLOWED')) {
      throw new ForbiddenException(e.message);
    }
    if (
      e.message.startsWith('WASH_ROLE_NOT_ALLOWED') ||
      e.message.startsWith('WASH_NOT_OWNER')
    ) {
      throw new ForbiddenException(e.message);
    }
    if (
      e.message.startsWith('WASH_ALREADY_CLAIMED') ||
      e.message.startsWith('WASH_WORKER_AT_CAPACITY')
    ) {
      throw new ConflictException(e.message);
    }
    throw new BadRequestException(e.message);
  }
  throw err;
}

export interface Actor {
  id: string;
  role: string;
  ip?: string;
  device?: string;
}

@Injectable()
export class WashQueueService {
  private readonly logger = new Logger(WashQueueService.name);

  constructor(
    private readonly repo: WashQueueRepository,
    private readonly audit: AuditService,
    @Inject(CAR_READY_NOTIFIER) private readonly notifier: CarReadyNotifier,
    @Optional() private readonly branchRefs?: BranchReferenceValidator,
  ) {}

  /** The context branch when the tenant runs with branch isolation, else null (no filter). */
  private isolatedBranch(tenant: TenantContext): string | null {
    return tenant.isolated && tenant.branchId ? tenant.branchId : null;
  }

  async create(tenant: TenantContext, dto: CreateWashJobDto, actor: Actor) {
    // English digits only, collapsed whitespace (B-22).
    const plate = toEnglishDigits(dto.plate).replace(/\s+/g, ' ').trim();
    if (!plate) throw new BadRequestException('plate must not be empty');
    // One live ticket per plate per branch (B-22).
    const key = normalizePlate(plate);
    if (tenant.isolated && tenant.branchId && dto.branch_id !== tenant.branchId) {
      throw new BadRequestException('A wash job can only be created in the working branch');
    }
    // customer / worker must belong to the job's branch (no-op flag-off)
    await this.branchRefs?.assertSameBranch(tenant, dto.branch_id, {
      customerId: dto.customer_id,
      workerIds: [dto.assigned_worker_id],
    });
    const active = await this.repo.listActiveByBranch(
      tenant.tenantId,
      dto.branch_id,
    );
    if (active.some((j) => normalizePlate(j.plate) === key)) {
      throw new ConflictException('This vehicle is already in the wash queue');
    }
    try {
      const job = await this.repo.create({
        tenantId: tenant.tenantId,
        branchId: dto.branch_id,
        actorId: actor.id,
        plate,
        vehicleSize: dto.vehicle_size ?? null,
        orderId: dto.order_id ?? null,
        customerId: dto.customer_id ?? null,
        workerId: dto.assigned_worker_id ?? null,
        notes: dto.notes ?? null,
      });
      await this.auditLog(tenant, actor, 'wash_job.create', job, null);
      await this.autoPass(tenant, job.branch_id, actor.id);
      return job;
    } catch (err) {
      return mapDbError(err);
    }
  }

  async board(tenant: TenantContext, branchId: string, date?: string) {
    // branch isolation: the board is ALWAYS the working branch's
    branchId = this.isolatedBranch(tenant) ?? branchId;
    const day = date ?? new Date().toISOString().slice(0, 10);
    const jobs = await this.repo.listBoard(tenant.tenantId, branchId, day);
    const columns: Record<string, WashJob[]> = {};
    for (const s of WASH_STATUSES) columns[s] = [];
    for (const j of jobs) columns[j.status].push(j);
    return { branch_id: branchId, date: day, columns };
  }

  async getOne(tenant: TenantContext, jobId: string) {
    const job = await this.repo.findOne(
      tenant.tenantId,
      jobId,
      this.isolatedBranch(tenant),
    );
    if (!job) throw new NotFoundException('Wash job not found');
    const events = await this.repo.listEvents(tenant.tenantId, jobId);
    return { ...job, events };
  }

  async changeStatus(
    tenant: TenantContext,
    jobId: string,
    dto: ChangeWashStatusDto,
    actor: Actor,
  ) {
    const before = await this.repo.findOne(
      tenant.tenantId,
      jobId,
      this.isolatedBranch(tenant),
    );
    if (!before) throw new NotFoundException('Wash job not found');

    const allowRewash = canRewash(actor.role);
    if (isRewash(before.status, dto.status) && !allowRewash) {
      throw new ForbiddenException(
        'Only an authorised role may send a ready car back to washing',
      );
    }
    if (!canTransition(before.status, dto.status, allowRewash)) {
      throw new BadRequestException(
        `Cannot change a ${before.status} job to ${dto.status}`,
      );
    }

    let job: WashJob;
    try {
      job = await this.repo.transition(
        tenant.tenantId,
        jobId,
        dto.status,
        actor.id,
        allowRewash,
      );
    } catch (err) {
      return mapDbError(err);
    }

    await this.auditLog(tenant, actor, 'wash_job.status', job, before.status);

    if (job.status === 'ready') {
      job = await this.notifyReady(tenant, job);
    }
    await this.autoPass(tenant, job.branch_id, actor.id);
    return job;
  }

  /** Links the invoice that billed this job (B-21). Only once, only a live sale. */
  async linkOrder(
    tenant: TenantContext,
    jobId: string,
    orderId: string,
    actor: Actor,
  ) {
    const job = await this.repo.findOne(
      tenant.tenantId,
      jobId,
      this.isolatedBranch(tenant),
    );
    if (!job) throw new NotFoundException('Wash job not found');
    if (job.status === 'cancelled') {
      throw new BadRequestException('Cannot bill a cancelled job');
    }
    if (job.order_id) {
      throw new ConflictException('This job is already billed');
    }
    if (!(await this.repo.orderIsBillable(
        tenant.tenantId,
        orderId,
        this.isolatedBranch(tenant),
      ))) {
      throw new BadRequestException('Order not found');
    }
    const updated = await this.repo.setOrder(tenant.tenantId, jobId, orderId);
    await this.auditLog(tenant, actor, 'wash_job.bill', updated, null);
    return updated;
  }

  async assign(
    tenant: TenantContext,
    jobId: string,
    workerId: string | null,
    actor: Actor,
  ) {
    if (this.isolatedBranch(tenant)) {
      const current = await this.repo.findOne(
        tenant.tenantId,
        jobId,
        this.isolatedBranch(tenant),
      );
      if (!current) throw new NotFoundException('Wash job not found');
      await this.branchRefs?.assertSameBranch(tenant, current.branch_id, {
        workerIds: [workerId],
      });
    }
    try {
      const job = await this.repo.assignChecked(
        tenant.tenantId,
        jobId,
        workerId,
        actor.id,
        actor.role,
      );
      await this.auditLog(tenant, actor, 'wash_job.assign', job, null);
      if (!workerId) await this.autoPass(tenant, job.branch_id, actor.id);
      return job;
    } catch (err) {
      return mapDbError(err);
    }
  }

  // ---------------------------------------------------------------------
  // v2: settings, stages, stations, claim / finish, automatic assignment, tracking links
  // ---------------------------------------------------------------------

  private assertManager(actor: Actor) {
    if (!['superadmin', 'owner', 'manager'].includes(actor.role)) {
      throw new ForbiddenException('Only an owner or manager may change the queue configuration');
    }
  }

  /** Gives unassigned orders of a branch to free workers. Never blocks the caller's action. */
  private async autoPass(tenant: TenantContext, branchId: string, actorId: string | null) {
    try {
      await this.repo.autoAssign(tenant.tenantId, branchId, actorId);
    } catch (err) {
      this.logger.warn(`Auto-assign pass failed for branch ${branchId}: ${(err as Error).message}`);
    }
  }

  async getSettings(tenant: TenantContext) {
    const settings = await this.repo.getSettings(tenant.tenantId);
    const stages = await this.repo.listStages(tenant.tenantId);
    return {
      ...settings,
      stages: stages.length ? stages : [{ key: 'wash', label_ar: 'غسيل', label_en: 'Wash', sort_order: 1, is_active: true }],
    };
  }

  async updateSettings(tenant: TenantContext, patch: UpdateQueueSettingsDto, actor: Actor) {
    this.assertManager(actor);
    const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
    await this.repo.saveSettings(tenant.tenantId, clean);
    await this.audit.log({
      tenant_id: tenant.tenantId, actor_id: actor.id, actor_role: actor.role, action: 'wash_queue.settings',
      resource_type: 'queue_settings', resource_id: tenant.tenantId, after_data: clean,
      ip_address: actor.ip, device: actor.device,
    });
    return this.getSettings(tenant);
  }

  async replaceStages(tenant: TenantContext, dto: ReplaceStagesDto, actor: Actor) {
    this.assertManager(actor);
    const keys = dto.stages.map((s) => s.key);
    if (new Set(keys).size !== keys.length) throw new BadRequestException('Stage keys must be unique');
    if (keys.some((k) => ['waiting', 'ready', 'delivered', 'cancelled'].includes(k))) {
      throw new BadRequestException('waiting, ready, delivered and cancelled are system stages');
    }
    if (!dto.stages.some((s) => s.is_active !== false)) {
      throw new BadRequestException('At least one work stage must be active');
    }
    await this.repo.replaceStages(
      tenant.tenantId,
      dto.stages.map((s) => ({ key: s.key, label_ar: s.label_ar, label_en: s.label_en, sort_order: s.sort_order, is_active: s.is_active !== false })),
    );
    return this.getSettings(tenant);
  }

  async listStations(tenant: TenantContext, branchId?: string) {
    return this.repo.listStations(tenant.tenantId, this.isolatedBranch(tenant) ?? branchId ?? null);
  }

  async createStation(tenant: TenantContext, dto: CreateStationDto, actor: Actor) {
    this.assertManager(actor);
    await this.assertStageKeys(tenant, dto.stage_keys);
    try {
      return await this.repo.createStation(tenant.tenantId, dto);
    } catch (err) {
      if ((err as { code?: string }).code === '23505') throw new ConflictException('A station with this name already exists in the branch');
      throw err;
    }
  }

  async updateStation(tenant: TenantContext, id: string, dto: UpdateStationDto, actor: Actor) {
    this.assertManager(actor);
    if (dto.stage_keys) await this.assertStageKeys(tenant, dto.stage_keys);
    if (!(await this.repo.findStation(tenant.tenantId, id))) throw new NotFoundException('Station not found');
    return this.repo.updateStation(tenant.tenantId, id, dto);
  }

  async deleteStation(tenant: TenantContext, id: string, actor: Actor) {
    this.assertManager(actor);
    if (!(await this.repo.findStation(tenant.tenantId, id))) throw new NotFoundException('Station not found');
    await this.repo.deleteStation(tenant.tenantId, id);
    return { deleted: true };
  }

  private async assertStageKeys(tenant: TenantContext, keys: string[]) {
    const stages = (await this.getSettings(tenant)).stages.map((s) => s.key);
    const bad = keys.filter((k) => !stages.includes(k));
    if (bad.length) throw new BadRequestException(`Unknown stage: ${bad.join(', ')}`);
  }

  /** The page of one work station: its orders, with the owner's full name. */
  async stationBoard(tenant: TenantContext, stationId: string) {
    const station = await this.repo.findStation(tenant.tenantId, stationId);
    if (!station || !station.is_active) throw new NotFoundException('Station not found');
    const settings = await this.getSettings(tenant);
    if (!settings.work_screen_enabled) throw new BadRequestException('WASH_STATION_DISABLED: the work screen is not enabled');
    const first = settings.stages.filter((s) => s.is_active).sort((a, b) => a.sort_order - b.sort_order)[0]?.key;
    const jobs = await this.repo.listStationJobs(
      tenant.tenantId, station.branch_id, station.stage_keys, !!first && station.stage_keys.includes(first),
    );
    return { station, jobs };
  }

  /** A worker claims the current stage from a station device. */
  async claim(tenant: TenantContext, jobId: string, workerId: string, actor: Actor) {
    const before = await this.repo.findOne(tenant.tenantId, jobId, this.isolatedBranch(tenant));
    if (!before) throw new NotFoundException('Wash job not found');
    try {
      const job = await this.repo.claimStage(tenant.tenantId, jobId, workerId);
      await this.auditLog(tenant, actor, 'wash_job.claim', job, before.status);
      return job;
    } catch (err) {
      return mapDbError(err);
    }
  }

  async finishStage(tenant: TenantContext, jobId: string, workerId: string | undefined, actor: Actor) {
    const before = await this.repo.findOne(tenant.tenantId, jobId, this.isolatedBranch(tenant));
    if (!before) throw new NotFoundException('Wash job not found');
    let job: WashJob;
    try {
      job = await this.repo.finishStage(tenant.tenantId, jobId, workerId ?? actor.id, actor.role);
    } catch (err) {
      return mapDbError(err);
    }
    await this.auditLog(tenant, actor, 'wash_job.finish_stage', job, before.status);
    if (job.status === 'ready') job = await this.notifyReady(tenant, job);
    // the finishing worker is free again: the oldest waiting order goes to the first free worker
    await this.autoPass(tenant, job.branch_id, actor.id);
    return job;
  }

  async autoAssignBranch(tenant: TenantContext, branchId: string, actor: Actor) {
    const branch = this.isolatedBranch(tenant) ?? branchId;
    const assigned = await this.repo.autoAssign(tenant.tenantId, branch, actor.id);
    return { assigned };
  }

  // G9: a failing/false channel never blocks the status change.
  private async notifyReady(
    tenant: TenantContext,
    job: WashJob,
  ): Promise<WashJob> {
    try {
      const delivered = await this.notifier.notify({
        tenantId: tenant.tenantId,
        jobId: job.id,
        branchId: job.branch_id,
        plate: job.plate,
        queueNumber: job.queue_number,
        customerId: job.customer_id,
        orderId: job.order_id,
      });
      if (delivered) {
        await this.repo.markNotified(tenant.tenantId, job.id);
        return { ...job, ready_notified_at: new Date().toISOString() };
      }
    } catch (err) {
      this.logger.warn(
        `Car-ready notifier failed for job ${job.id}: ${(err as Error).message}`,
      );
    }
    return job;
  }

  private async auditLog(
    tenant: TenantContext,
    actor: Actor,
    action: string,
    job: WashJob,
    fromStatus: string | null,
  ) {
    await this.audit.log({
      tenant_id: tenant.tenantId,
      actor_id: actor.id,
      actor_role: actor.role,
      action,
      resource_type: 'wash_job',
      resource_id: job.id,
      before_data: fromStatus ? { status: fromStatus } : undefined,
      after_data: {
        status: job.status,
        plate: job.plate,
        queue_number: job.queue_number,
        assigned_worker_id: job.assigned_worker_id,
      },
      ip_address: actor.ip,
      device: actor.device,
      branch_id: job.branch_id,
    });
  }
}
