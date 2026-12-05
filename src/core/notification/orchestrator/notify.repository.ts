import { Inject, Injectable } from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_CLIENT } from '../../../shared/supabase/supabase.module';
import type { PushSubscriptionTarget } from '../channels/web-push.sender';
import type {
  BatchDeliverResult,
  BatchInAppItem,
  ClaimedDispatch,
  DispatchRow,
  MemberState,
  NotifyBatchDb,
  NotifyDb,
} from './notify.types';

/** PostgREST implementation of NotifyDb. The API role can only SELECT the notification tables. */
@Injectable()
export class NotifyRepository implements NotifyDb, NotifyBatchDb {
  constructor(
    @Inject(SUPABASE_CLIENT) private readonly supabase: SupabaseClient,
  ) {}

  private async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    const res = await this.supabase.rpc(fn, args);
    if (res.error) throw new Error(`${fn}: ${res.error.message}`);
    return res.data as T;
  }

  fanout(outboxId: string) {
    return this.rpc<{ dispatches: string[] }>('fn_notify_fanout', {
      p_outbox: outboxId,
    });
  }
  claimOutbox(limit: number) {
    return this.rpc<{ id: string; event_type: string }[]>(
      'fn_notify_claim_outbox',
      { p_limit: limit },
    );
  }
  async outboxDone(outboxId: string, error: string | null) {
    await this.rpc('fn_notify_outbox_done', {
      p_outbox: outboxId,
      p_error: error,
    });
  }
  recover() {
    return this.rpc<Record<string, unknown>>('fn_notify_recover', {});
  }
  memberState(tenantId: string, userId: string, branchId: string | null) {
    return this.rpc<MemberState>('fn_notify_member_state', {
      p_tenant: tenantId,
      p_user: userId,
      p_branch: branchId,
    });
  }
  tick() {
    return this.rpc<{ unknown: number; retry: number; due: string[] }>(
      'fn_notify_tick',
      {},
    );
  }
  begin(dispatchId: string) {
    return this.rpc<{
      proceed: boolean;
      status?: string;
      dispatch?: DispatchRow;
    }>('fn_notify_dispatch_begin', {
      p_dispatch: dispatchId,
    });
  }
  finish(
    dispatchId: string,
    status: string,
    ref: string | null,
    error: string | null,
  ) {
    return this.rpc<string>('fn_notify_dispatch_finish', {
      p_dispatch: dispatchId,
      p_status: status,
      p_ref: ref,
      p_error: error,
    });
  }
  waHandoff(dispatchId: string) {
    return this.rpc<{ status: string; ref?: string; reason?: string }>(
      'fn_notify_wa_handoff',
      {
        p_dispatch: dispatchId,
      },
    );
  }
  pushTargets(tenantId: string, jobId: string) {
    return this.rpc<PushSubscriptionTarget[]>('fn_notify_push_targets', {
      p_tenant: tenantId,
      p_job: jobId,
    });
  }
  pushBegin(dispatchId: string, subscriptionId: string) {
    return this.rpc<boolean>('fn_notify_push_begin', {
      p_dispatch: dispatchId,
      p_subscription: subscriptionId,
    });
  }
  async pushFinish(
    dispatchId: string,
    subscriptionId: string,
    status: string,
    error: string | null,
  ) {
    await this.rpc('fn_notify_push_finish', {
      p_dispatch: dispatchId,
      p_subscription: subscriptionId,
      p_status: status,
      p_error: error,
    });
  }
  inappExists(tenantId: string, dispatchKey: string) {
    return this.rpc<boolean>('fn_notify_inapp_exists', {
      p_tenant: tenantId,
      p_dispatch_key: dispatchKey,
    });
  }
  async markPushSent(subscriptionIds: string[]) {
    if (!subscriptionIds.length) return;
    // identical to WashQueueRepository.markPushSent (errors were never surfaced there either)
    await this.supabase
      .from('tracking_push_subscriptions')
      .update({ sent_at: new Date().toISOString() })
      .in('id', subscriptionIds);
  }
  emitCarReady(tenantId: string, jobId: string) {
    return this.rpc<string | null>('fn_notify_emit_car_ready', {
      p_tenant: tenantId,
      p_job: jobId,
    });
  }

  // ── batch path (migration 357) ──
  batchClaim(
    worker: string,
    channel: 'in_app',
    leaseSeconds: number,
    perTenant: number,
    maxTenants: number,
  ) {
    return this.rpc<{
      token: string;
      rows: ClaimedDispatch[];
      tenants: number;
      expired: number;
      busy_tenants: number;
    }>('fn_notify_batch_claim', {
      p_worker: worker,
      p_channel: channel,
      p_lease_seconds: leaseSeconds,
      p_per_tenant: perTenant,
      p_max_tenants: maxTenants,
    });
  }
  batchRenew(token: string, leaseSeconds: number) {
    return this.rpc<number>('fn_notify_batch_renew', {
      p_token: token,
      p_lease_seconds: leaseSeconds,
    });
  }
  batchRelease(token: string, ids: string[], error: string) {
    return this.rpc<number>('fn_notify_batch_release', {
      p_token: token,
      p_ids: ids,
      p_error: error,
    });
  }
  permRevision(tenantId: string) {
    return this.rpc<string>('fn_notify_perm_revision', { p_tenant: tenantId });
  }
  batchInAppDeliver(
    token: string,
    tenantId: string,
    revision: string,
    items: BatchInAppItem[],
  ) {
    return this.rpc<BatchDeliverResult>('fn_notify_batch_inapp_deliver', {
      p_token: token,
      p_tenant: tenantId,
      p_revision: revision,
      p_items: items,
    });
  }
  async unbatched(ids: string[]) {
    if (!ids.length) return [];
    return (
      (await this.rpc<string[] | null>('fn_notify_batch_unbatched', {
        p_ids: ids,
      })) ?? []
    );
  }
  async dueUnbatched(limit: number) {
    return (
      (await this.rpc<string[] | null>('fn_notify_batch_due_unbatched', {
        p_limit: limit,
      })) ?? []
    );
  }
}
