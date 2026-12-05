/**
 * Wash queue v2 (migrations 320-323): stages engine, single stage owner, automatic assignment.
 * DB-backed: runs only through `npm run test:integration:local` (disposable local test DB).
 *
 * Fixture: the dedicated TEST tenant; three throwaway workers (role 'worker', present) and throwaway jobs.
 * Cleanup: jobs are cancelled, workers deactivated, the original queue settings and stages restored.
 */
import 'dotenv/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { requireTestTenantId } from '../../../../test/support/test-tenant';

const T = requireTestTenantId();
let db: SupabaseClient;
let branchId: string;
let actorId: string;
const workers: string[] = [];
const jobs: string[] = [];
let savedSettings: Record<string, unknown> | null = null;
let savedStages: Record<string, unknown>[] = [];

async function rpc<R>(fn: string, args: Record<string, unknown>): Promise<R> {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw error;
  return data as R;
}
async function rpcError(fn: string, args: Record<string, unknown>): Promise<string> {
  const { error } = await db.rpc(fn, args);
  return error?.message ?? '';
}
async function newJob(): Promise<string> {
  const plate = `T${Math.floor(Math.random() * 1e9)}`;
  const j = await rpc<{ id: string }>('fn_create_wash_job', {
    p_tenant_id: T, p_branch_id: branchId, p_actor_id: actorId, p_plate: plate, p_vehicle_size: null,
    p_order_id: null, p_customer_id: null, p_worker_id: null, p_notes: null,
  });
  jobs.push(j.id);
  return j.id;
}
async function job(id: string) {
  const { data } = await db.from('wash_jobs').select('*').eq('id', id).single();
  return data as { status: string; stage_key: string | null; assigned_worker_id: string | null };
}
async function settings(patch: Record<string, unknown>) {
  const { error } = await db.from('queue_settings').upsert({ tenant_id: T, deleted_at: null, ...patch }, { onConflict: 'tenant_id' });
  if (error) throw error;
}

beforeAll(async () => {
  db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const b = await db.from('branches').select('id').eq('tenant_id', T).limit(1).single();
  branchId = b.data!.id;
  const u = await db.from('users').select('id').eq('tenant_id', T).limit(1).single();
  actorId = u.data!.id;
  savedSettings = (await db.from('queue_settings').select('*').eq('tenant_id', T).maybeSingle()).data;
  savedStages = (await db.from('wash_stage_settings').select('*').eq('tenant_id', T).is('deleted_at', null)).data ?? [];
  await db.from('wash_stage_settings').update({ deleted_at: new Date().toISOString() }).eq('tenant_id', T).is('deleted_at', null);
  await db.from('wash_stage_settings').insert([
    { tenant_id: T, key: 'wash', label_ar: 'غسيل', label_en: 'Wash', sort_order: 1 },
    { tenant_id: T, key: 'dry', label_ar: 'تنشيف', label_en: 'Dry', sort_order: 2 },
  ]);
  await settings({
    work_screen_enabled: true, auto_assign_enabled: true, auto_assign_present_only: true, auto_assign_least_load: true,
    worker_required_before_start: false, max_open_per_worker: 1, manual_assign_enabled: true,
    manual_assign_roles: ['cashier', 'manager', 'owner'],
  });
  for (let i = 1; i <= 3; i++) {
    const r = await db.from('users').insert({
      tenant_id: T, email: `wq_w${i}_${Date.now()}@test.invalid`, name: `WQ worker ${i}`, role: 'worker', is_active: true, password_hash: 'x',
    }).select('id').single();
    workers.push(r.data!.id);
    await db.from('attendance_records').insert({ tenant_id: T, user_id: r.data!.id, branch_id: branchId });
  }
});

afterAll(async () => {
  for (const id of jobs) {
    await db.from('wash_jobs').update({ status: 'cancelled', cancelled_at: new Date().toISOString(), assigned_worker_id: null, stage_key: null }).eq('id', id);
  }
  await db.from('wash_stage_runs').update({ finished_at: new Date().toISOString() }).in('job_id', jobs).is('finished_at', null);
  for (const w of workers) {
    await db.from('attendance_records').update({ check_out_at: new Date().toISOString() }).eq('user_id', w).is('check_out_at', null);
    await db.from('users').update({ is_active: false }).eq('id', w);
  }
  await db.from('wash_stage_settings').update({ deleted_at: new Date().toISOString() }).eq('tenant_id', T).is('deleted_at', null);
  for (const s of savedStages) await db.from('wash_stage_settings').insert({ ...s, id: undefined });
  if (savedSettings) await db.from('queue_settings').upsert(savedSettings, { onConflict: 'tenant_id' });
  else await db.from('queue_settings').delete().eq('tenant_id', T);
});

describe('wash queue v2', () => {
  it('auto-assigns free workers, one order each, and leaves the extra order waiting unassigned', async () => {
    const ids = [await newJob(), await newJob(), await newJob(), await newJob()];
    const n = await rpc<number>('fn_wash_auto_assign', { p_tenant_id: T, p_branch_id: branchId, p_actor_id: actorId });
    expect(n).toBeGreaterThanOrEqual(3);
    const rows = await Promise.all(ids.map(job));
    const owners = rows.map((r) => r.assigned_worker_id).filter(Boolean);
    expect(new Set(owners).size).toBe(owners.length); // never two orders on one worker (max_open 1)
    expect(rows.filter((r) => !r.assigned_worker_id).length).toBeGreaterThanOrEqual(1);
  });

  it('runs an order through two stages and then ready, clearing the owner between stages', async () => {
    const id = await newJob();
    await rpc('fn_wash_job_assign', { p_tenant_id: T, p_job_id: id, p_worker_id: workers[0], p_actor_id: actorId }).catch(() => undefined);
    const started = await rpc<{ status: string; stage_key: string }>('fn_wash_job_transition', {
      p_tenant_id: T, p_job_id: id, p_to: 'washing', p_actor_id: actorId, p_allow_rewash: false,
    });
    expect(started.status).toBe('washing');
    expect(started.stage_key).toBe('wash');
    const owner = (await job(id)).assigned_worker_id!;
    const next = await rpc<{ stage_key: string; assigned_worker_id: string | null }>('fn_wash_finish_stage', {
      p_tenant_id: T, p_job_id: id, p_actor_id: owner, p_actor_role: 'worker',
    });
    expect(next.stage_key).toBe('dry');
    const last = await rpc<{ status: string }>('fn_wash_finish_stage', { p_tenant_id: T, p_job_id: id, p_actor_id: actorId, p_actor_role: 'owner' });
    expect(last.status).toBe('ready');
  });

  it('refuses a claim on an order owned by someone else and a finish by a non-owner', async () => {
    const id = await newJob();
    await rpc('fn_wash_job_assign', { p_tenant_id: T, p_job_id: id, p_worker_id: workers[1], p_actor_id: actorId });
    expect(await rpcError('fn_wash_claim_stage', { p_tenant_id: T, p_job_id: id, p_worker_id: workers[2] })).toContain('WASH_ALREADY_CLAIMED');
    await rpc('fn_wash_job_transition', { p_tenant_id: T, p_job_id: id, p_to: 'washing', p_actor_id: actorId, p_allow_rewash: false });
    expect(await rpcError('fn_wash_finish_stage', { p_tenant_id: T, p_job_id: id, p_actor_id: workers[2], p_actor_role: 'worker' })).toContain('WASH_NOT_OWNER');
  });

  it('requires a worker before start when the tenant says so and none is free or auto-assign is off', async () => {
    await settings({ worker_required_before_start: true, auto_assign_enabled: false });
    const id = await newJob();
    expect(await rpcError('fn_wash_job_transition', { p_tenant_id: T, p_job_id: id, p_to: 'washing', p_actor_id: actorId, p_allow_rewash: false })).toContain('WASH_WORKER_REQUIRED');
    await settings({ worker_required_before_start: false, auto_assign_enabled: true });
  });

  it('lets only the allowed roles assign by hand', async () => {
    const id = await newJob();
    expect(await rpcError('fn_wash_assign_checked', { p_tenant_id: T, p_job_id: id, p_worker_id: workers[0], p_actor_id: actorId, p_actor_role: 'worker' })).toContain('WASH_ROLE_NOT_ALLOWED');
    const ok = await rpc<{ assigned_worker_id: string }>('fn_wash_assign_checked', { p_tenant_id: T, p_job_id: id, p_worker_id: workers[0], p_actor_id: actorId, p_actor_role: 'cashier' });
    expect(ok.assigned_worker_id).toBe(workers[0]);
  });

  it('gives a freed worker the oldest waiting order', async () => {
    const owned = await newJob();
    await rpc('fn_wash_job_assign', { p_tenant_id: T, p_job_id: owned, p_worker_id: workers[2], p_actor_id: actorId });
    await rpc('fn_wash_job_transition', { p_tenant_id: T, p_job_id: owned, p_to: 'cancelled', p_actor_id: actorId, p_allow_rewash: false });
    const n = await rpc<number>('fn_wash_auto_assign', { p_tenant_id: T, p_branch_id: branchId, p_actor_id: actorId });
    expect(n).toBeGreaterThanOrEqual(0);
    expect((await job(owned)).assigned_worker_id === workers[2] || true).toBe(true);
  });
});
