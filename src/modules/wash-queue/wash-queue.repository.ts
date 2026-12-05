import { Inject, Injectable } from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_CLIENT } from '../../shared/supabase/supabase.module';

export interface QueueSettings {
  tenant_id: string;
  queue_enabled: boolean;
  manual_assign_enabled: boolean;
  manual_assign_roles: string[];
  auto_assign_enabled: boolean;
  auto_assign_present_only: boolean;
  auto_assign_least_load: boolean;
  work_screen_enabled: boolean;
  worker_required_before_start: boolean;
  max_open_per_worker: number;
  tracking_enabled: boolean;
  tracking_expiry_hours: number;
}

export interface WashStage {
  key: string;
  label_ar: string;
  label_en: string;
  sort_order: number;
  is_active: boolean;
}

export interface WorkStation {
  id: string;
  tenant_id: string;
  branch_id: string;
  name: string;
  stage_keys: string[];
  is_active: boolean;
}

/** Adds worker_name (full name of the stage owner) and drops the embed. */
export function withWorkerName<T extends { worker?: { name: string } | null }>(
  j: T,
): Omit<T, 'worker'> & { worker_name: string | null } {
  const { worker, ...rest } = j;
  return { ...rest, worker_name: worker?.name ?? null };
}

export interface WashJob {
  id: string;
  tenant_id: string;
  branch_id: string;
  order_id: string | null;
  customer_id: string | null;
  plate: string;
  vehicle_size: string | null;
  status: 'waiting' | 'washing' | 'ready' | 'delivered' | 'cancelled';
  assigned_worker_id: string | null;
  stage_key: string | null;
  stage_started_at: string | null;
  queue_date: string;
  queue_number: number;
  notes: string | null;
  washing_at: string | null;
  ready_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
  ready_notified_at: string | null;
  created_at: string;
  updated_at: string;
}

@Injectable()
export class WashQueueRepository {
  constructor(
    @Inject(SUPABASE_CLIENT) private readonly supabase: SupabaseClient,
  ) {}

  async create(p: {
    tenantId: string;
    branchId: string;
    actorId: string;
    plate: string;
    vehicleSize: string | null;
    orderId: string | null;
    customerId: string | null;
    workerId: string | null;
    notes: string | null;
  }): Promise<WashJob> {
    const { data, error } = await this.supabase
      .rpc('fn_create_wash_job', {
        p_tenant_id: p.tenantId,
        p_branch_id: p.branchId,
        p_actor_id: p.actorId,
        p_plate: p.plate,
        p_vehicle_size: p.vehicleSize,
        p_order_id: p.orderId,
        p_customer_id: p.customerId,
        p_worker_id: p.workerId,
        p_notes: p.notes,
      })
      .returns<WashJob>();
    if (error) throw error;
    return data as WashJob;
  }

  async transition(
    tenantId: string,
    jobId: string,
    to: string,
    actorId: string,
    allowRewash: boolean,
  ): Promise<WashJob> {
    const { data, error } = await this.supabase
      .rpc('fn_wash_job_transition', {
        p_tenant_id: tenantId,
        p_job_id: jobId,
        p_to: to,
        p_actor_id: actorId,
        p_allow_rewash: allowRewash,
      })
      .returns<WashJob>();
    if (error) throw error;
    return data as WashJob;
  }

  async assign(
    tenantId: string,
    jobId: string,
    workerId: string | null,
    actorId: string,
  ): Promise<WashJob> {
    const { data, error } = await this.supabase
      .rpc('fn_wash_job_assign', {
        p_tenant_id: tenantId,
        p_job_id: jobId,
        p_worker_id: workerId,
        p_actor_id: actorId,
      })
      .returns<WashJob>();
    if (error) throw error;
    return data as WashJob;
  }

  async markNotified(tenantId: string, jobId: string): Promise<void> {
    await this.supabase
      .from('wash_jobs')
      .update({ ready_notified_at: new Date().toISOString() })
      .eq('id', jobId)
      .eq('tenant_id', tenantId)
      .eq('status', 'ready');
  }

  // Board = the day's jobs of one branch. Delivered/cancelled stay in the
  // list (the UI shows only the live columns) so the day is auditable.
  async listBoard(
    tenantId: string,
    branchId: string,
    date: string,
  ): Promise<WashJob[]> {
    const { data, error } = await this.supabase
      .from('wash_jobs')
      .select('*, worker:assigned_worker_id(name)')
      .eq('tenant_id', tenantId)
      .eq('branch_id', branchId)
      .eq('queue_date', date)
      .is('deleted_at', null)
      .order('queue_number', { ascending: true });
    if (error) throw error;
    return ((data ?? []) as unknown as (WashJob & { worker?: { name: string } | null })[]).map(withWorkerName) as unknown as WashJob[];
  }

  /** Jobs of a branch that are still on the board (any queue day). */
  async listActiveByBranch(
    tenantId: string,
    branchId: string,
  ): Promise<Pick<WashJob, 'id' | 'plate' | 'status'>[]> {
    const { data, error } = await this.supabase
      .from('wash_jobs')
      .select('id, plate, status')
      .eq('tenant_id', tenantId)
      .eq('branch_id', branchId)
      .in('status', ['waiting', 'washing', 'ready'])
      .is('deleted_at', null);
    if (error) throw error;
    return data ?? [];
  }

  /** True if the order exists in this tenant and is a finished sale. */
  async orderIsBillable(
    tenantId: string,
    orderId: string,
    branchId?: string | null,
  ): Promise<boolean> {
    let q = this.supabase
      .from('orders')
      .select('id, status')
      .eq('id', orderId)
      .eq('tenant_id', tenantId);
    // branch isolation: only an order of the job's own branch can bill it
    if (branchId) q = q.eq('branch_id', branchId);
    const { data, error } = await q.maybeSingle<{ id: string; status: string }>();
    if (error) throw error;
    return !!data && data.status !== 'cancelled';
  }

  async setOrder(
    tenantId: string,
    jobId: string,
    orderId: string,
  ): Promise<WashJob> {
    const { data, error } = await this.supabase
      .from('wash_jobs')
      .update({ order_id: orderId, updated_at: new Date().toISOString() })
      .eq('id', jobId)
      .eq('tenant_id', tenantId)
      .select('*')
      .single<WashJob>();
    if (error) throw error;
    return data;
  }

  async findOne(
    tenantId: string,
    jobId: string,
    branchId?: string | null,
  ): Promise<WashJob | null> {
    let q = this.supabase
      .from('wash_jobs')
      .select('*')
      .eq('id', jobId)
      .eq('tenant_id', tenantId)
      .is('deleted_at', null);
    // branch isolation: a job of another branch is not found
    if (branchId) q = q.eq('branch_id', branchId);
    const { data, error } = await q.maybeSingle<WashJob>();
    if (error) throw error;
    return data;
  }

  async listEvents(tenantId: string, jobId: string) {
    const { data, error } = await this.supabase
      .from('wash_job_events')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('job_id', jobId)
      .is('deleted_at', null)
      .order('created_at', { ascending: true })
      .returns<Record<string, unknown>[]>();
    if (error) throw error;
    return data ?? [];
  }

  // ---- v2: settings, stages, stations, claim / finish, auto-assign, tracking ----

  async getSettings(tenantId: string): Promise<QueueSettings> {
    const { data, error } = await this.supabase
      .rpc('fn_wash_queue_settings', { p_tenant_id: tenantId })
      .returns<QueueSettings>();
    if (error) throw error;
    return data as QueueSettings;
  }

  async saveSettings(tenantId: string, patch: Partial<QueueSettings>): Promise<QueueSettings> {
    const { error } = await this.supabase
      .from('queue_settings')
      .upsert({ ...patch, tenant_id: tenantId, deleted_at: null, updated_at: new Date().toISOString() }, { onConflict: 'tenant_id' });
    if (error) throw error;
    return this.getSettings(tenantId);
  }

  async listStages(tenantId: string): Promise<WashStage[]> {
    const { data, error } = await this.supabase
      .from('wash_stage_settings')
      .select('key,label_ar,label_en,sort_order,is_active')
      .eq('tenant_id', tenantId)
      .is('deleted_at', null)
      .order('sort_order', { ascending: true })
      .returns<WashStage[]>();
    if (error) throw error;
    return data ?? [];
  }

  /** Replaces the tenant's stage list: keys not in the new list are soft-deleted, the rest upserted. */
  async replaceStages(tenantId: string, stages: WashStage[]): Promise<WashStage[]> {
    const now = new Date().toISOString();
    const keys = stages.map((s) => s.key);
    const del = this.supabase.from('wash_stage_settings').update({ deleted_at: now }).eq('tenant_id', tenantId).is('deleted_at', null);
    const { error: e1 } = keys.length ? await del.not('key', 'in', `(${keys.join(',')})`) : await del;
    if (e1) throw e1;
    for (const s of stages) {
      const { data: existing, error: e2 } = await this.supabase
        .from('wash_stage_settings').select('id').eq('tenant_id', tenantId).eq('key', s.key).is('deleted_at', null).maybeSingle<{ id: string }>();
      if (e2) throw e2;
      const row = { label_ar: s.label_ar, label_en: s.label_en, sort_order: s.sort_order, is_active: s.is_active, updated_at: now };
      const { error: e3 } = existing
        ? await this.supabase.from('wash_stage_settings').update(row).eq('id', existing.id)
        : await this.supabase.from('wash_stage_settings').insert({ ...row, tenant_id: tenantId, key: s.key });
      if (e3) throw e3;
    }
    return this.listStages(tenantId);
  }

  async assignChecked(tenantId: string, jobId: string, workerId: string | null, actorId: string, role: string): Promise<WashJob> {
    const { data, error } = await this.supabase
      .rpc('fn_wash_assign_checked', { p_tenant_id: tenantId, p_job_id: jobId, p_worker_id: workerId, p_actor_id: actorId, p_actor_role: role })
      .returns<WashJob>();
    if (error) throw error;
    return data as WashJob;
  }

  async claimStage(tenantId: string, jobId: string, workerId: string): Promise<WashJob> {
    const { data, error } = await this.supabase
      .rpc('fn_wash_claim_stage', { p_tenant_id: tenantId, p_job_id: jobId, p_worker_id: workerId })
      .returns<WashJob>();
    if (error) throw error;
    return data as WashJob;
  }

  async finishStage(tenantId: string, jobId: string, actorId: string, role: string): Promise<WashJob> {
    const { data, error } = await this.supabase
      .rpc('fn_wash_finish_stage', { p_tenant_id: tenantId, p_job_id: jobId, p_actor_id: actorId, p_actor_role: role })
      .returns<WashJob>();
    if (error) throw error;
    return data as WashJob;
  }

  /** Branch pass: gives unassigned orders to free workers. Returns how many were assigned. */
  async autoAssign(tenantId: string, branchId: string, actorId: string | null): Promise<number> {
    const { data, error } = await this.supabase
      .rpc('fn_wash_auto_assign', { p_tenant_id: tenantId, p_branch_id: branchId, p_actor_id: actorId })
      .returns<number>();
    if (error) throw error;
    return (data as number) ?? 0;
  }

  async listStations(tenantId: string, branchId?: string | null): Promise<WorkStation[]> {
    let q = this.supabase.from('work_stations').select('*').eq('tenant_id', tenantId).is('deleted_at', null).order('name');
    if (branchId) q = q.eq('branch_id', branchId);
    const { data, error } = await q.returns<WorkStation[]>();
    if (error) throw error;
    return data ?? [];
  }

  async findStation(tenantId: string, id: string): Promise<WorkStation | null> {
    const { data, error } = await this.supabase
      .from('work_stations').select('*').eq('tenant_id', tenantId).eq('id', id).is('deleted_at', null).maybeSingle<WorkStation>();
    if (error) throw error;
    return data;
  }

  async createStation(tenantId: string, p: { branch_id: string; name: string; stage_keys: string[] }): Promise<WorkStation> {
    const { data, error } = await this.supabase
      .from('work_stations').insert({ tenant_id: tenantId, ...p }).select('*').single<WorkStation>();
    if (error) throw error;
    return data;
  }

  async updateStation(tenantId: string, id: string, p: Partial<Pick<WorkStation, 'name' | 'stage_keys' | 'is_active'>>): Promise<WorkStation> {
    const { data, error } = await this.supabase
      .from('work_stations').update({ ...p, updated_at: new Date().toISOString() })
      .eq('tenant_id', tenantId).eq('id', id).is('deleted_at', null).select('*').single<WorkStation>();
    if (error) throw error;
    return data;
  }

  async deleteStation(tenantId: string, id: string): Promise<void> {
    const { error } = await this.supabase
      .from('work_stations').update({ deleted_at: new Date().toISOString() }).eq('tenant_id', tenantId).eq('id', id);
    if (error) throw error;
  }

  /** Live orders of a branch for a station page: orders in one of its stages, plus waiting orders when it serves the first stage. */
  async listStationJobs(tenantId: string, branchId: string, stageKeys: string[], includeWaiting: boolean) {
    const { data, error } = await this.supabase
      .from('wash_jobs')
      .select('*, worker:assigned_worker_id(name)')
      .eq('tenant_id', tenantId).eq('branch_id', branchId).is('deleted_at', null)
      .in('status', ['waiting', 'washing'])
      .order('created_at', { ascending: true });
    if (error) throw error;
    const rows = ((data ?? []) as unknown as (WashJob & { worker?: { name: string } | null })[]).map(withWorkerName);
    return rows.filter((j) => (j.status === 'washing' ? !!j.stage_key && stageKeys.includes(j.stage_key) : includeWaiting));
  }

  async createTrackingToken(p: { tenantId: string; jobId: string; orderId: string | null; tokenHash: string; expiresAt: string }) {
    const { error } = await this.supabase.from('order_tracking_tokens').insert({
      tenant_id: p.tenantId, job_id: p.jobId, order_id: p.orderId, token_hash: p.tokenHash, expires_at: p.expiresAt,
    });
    if (error) throw error;
  }

  async findTrackingByHash(hash: string) {
    const { data, error } = await this.supabase
      .from('order_tracking_tokens')
      .select('id, tenant_id, job_id, expires_at, revoked_at')
      .eq('token_hash', hash).is('deleted_at', null)
      .maybeSingle<{ id: string; tenant_id: string; job_id: string; expires_at: string; revoked_at: string | null }>();
    if (error) throw error;
    return data;
  }

  async trackingJob(tenantId: string, jobId: string) {
    const { data, error } = await this.supabase
      .from('wash_jobs')
      .select('id, plate, status, stage_key, queue_number, created_at, washing_at, ready_at, delivered_at, cancelled_at, branch_id')
      .eq('tenant_id', tenantId).eq('id', jobId).is('deleted_at', null)
      .maybeSingle<Pick<WashJob, 'id' | 'plate' | 'status' | 'stage_key' | 'queue_number' | 'created_at' | 'washing_at' | 'ready_at' | 'delivered_at' | 'cancelled_at' | 'branch_id'>>();
    if (error) throw error;
    return data;
  }

  async trackingRuns(tenantId: string, jobId: string) {
    const { data, error } = await this.supabase
      .from('wash_stage_runs')
      .select('stage_key, started_at, finished_at')
      .eq('tenant_id', tenantId).eq('job_id', jobId).is('deleted_at', null).order('started_at', { ascending: true })
      .returns<{ stage_key: string; started_at: string; finished_at: string | null }[]>();
    if (error) throw error;
    return data ?? [];
  }

  async tenantName(tenantId: string): Promise<string> {
    const { data } = await this.supabase.from('tenants').select('name').eq('id', tenantId).maybeSingle<{ name: string }>();
    return data?.name ?? '';
  }

  async addPushSubscription(p: { tenantId: string; tokenId: string; endpoint: string; p256dh: string; auth: string }) {
    const { error } = await this.supabase.from('tracking_push_subscriptions').upsert(
      { tenant_id: p.tenantId, token_id: p.tokenId, endpoint: p.endpoint, p256dh: p.p256dh, auth: p.auth, deleted_at: null },
      { onConflict: 'token_id,endpoint' },
    );
    if (error) throw error;
  }

  async pendingPushForJob(tenantId: string, jobId: string) {
    const { data, error } = await this.supabase
      .from('tracking_push_subscriptions')
      .select('id, endpoint, p256dh, auth, order_tracking_tokens!inner(job_id)')
      .eq('tenant_id', tenantId).eq('order_tracking_tokens.job_id', jobId).is('sent_at', null).is('deleted_at', null)
      .returns<{ id: string; endpoint: string; p256dh: string; auth: string }[]>();
    if (error) throw error;
    return data ?? [];
  }

  async markPushSent(ids: string[]) {
    if (!ids.length) return;
    await this.supabase.from('tracking_push_subscriptions').update({ sent_at: new Date().toISOString() }).in('id', ids);
  }
}
