import type { PushSubscriptionTarget } from '../channels/web-push.sender';

export interface DispatchRow {
  id: string;
  tenant_id: string;
  branch_id: string | null;
  event_type: string;
  occurrence_key: string;
  channel: string;
  audience: 'customer' | 'staff';
  recipient_key: string;
  dispatch_key: string;
  mode: 'inline' | 'queued';
  payload: Record<string, unknown>;
  attempts: number;
}

/** Result of one channel attempt. handed_off = given to an engine that owns its own state (WhatsApp). */
export type ChannelResult =
  | { status: 'sent' | 'handed_off'; ref?: string }
  | { status: 'skipped'; reason: string }
  | { status: 'retry' | 'failed' | 'unknown'; error: string };

/**
 * The one contract every channel implements (WhatsApp, Web Push, In-App today; SMS later). Adding a channel =
 * one adapter + one notification_routes row; no activity and no orchestrator change.
 */
export interface ChannelAdapter {
  readonly channel: string;
  dispatch(d: DispatchRow): Promise<ChannelResult>;
}
export const CHANNEL_ADAPTERS = Symbol('CHANNEL_ADAPTERS');

/** DB access of the orchestrator (SQL functions of migration 354). Implemented over PostgREST in the app. */
export interface NotifyDb {
  fanout(outboxId: string): Promise<{ dispatches: string[] }>;
  claimOutbox(limit: number): Promise<{ id: string; event_type: string }[]>;
  outboxDone(outboxId: string, error: string | null): Promise<void>;
  recover(): Promise<Record<string, unknown>>;
  memberState(
    tenantId: string,
    userId: string,
    branchId: string | null,
  ): Promise<MemberState>;
  tick(): Promise<{ unknown: number; retry: number; due: string[] }>;
  begin(
    dispatchId: string,
  ): Promise<{ proceed: boolean; status?: string; dispatch?: DispatchRow }>;
  finish(
    dispatchId: string,
    status: string,
    ref: string | null,
    error: string | null,
  ): Promise<string>;
  waHandoff(
    dispatchId: string,
  ): Promise<{ status: string; ref?: string; reason?: string }>;
  pushTargets(
    tenantId: string,
    jobId: string,
  ): Promise<PushSubscriptionTarget[]>;
  pushBegin(dispatchId: string, subscriptionId: string): Promise<boolean>;
  pushFinish(
    dispatchId: string,
    subscriptionId: string,
    status: string,
    error: string | null,
  ): Promise<void>;
  inappExists(tenantId: string, dispatchKey: string): Promise<boolean>;
  emitCarReady(tenantId: string, jobId: string): Promise<string | null>;
  /** legacy stamp (same UPDATE as WashQueueRepository.markPushSent) */
  markPushSent(subscriptionIds: string[]): Promise<void>;
}
export const NOTIFY_DB = Symbol('NOTIFY_DB');

export interface MemberState {
  member: boolean;
  active?: boolean;
  role?: string;
  roles?: string[];
  in_branch?: boolean;
}

/** Decides, AT SEND TIME, whether a member may receive a notification guarded by a permission. */
export interface RecipientAuthorizer {
  can(
    user: { id: string; role: string; roles: string[]; tenantId: string },
    permission: string,
  ): Promise<boolean>;
}
export const RECIPIENT_AUTHORIZER = Symbol('RECIPIENT_AUTHORIZER');

export const orchestratorEnabled = () =>
  process.env.NOTIFY_ORCHESTRATOR_ENABLED === 'true';

/** A dispatch claimed by the batch path (fn_notify_batch_claim). claim_token is the fencing token. */
export type ClaimedDispatch = DispatchRow & {
  claim_token: string;
  lease_until: string;
};
export interface BatchInAppItem {
  id: string;
  user_id: string;
  allowed: boolean;
  reason: string | null;
  title: string | null;
  body: string | null;
  data: Record<string, unknown> | null;
}
export type BatchDeliverResult =
  | { status: 'ok'; sent: number; skipped: number; lost: string[] }
  | { status: 'revision_changed'; revision: string };

/** DB access of the batch path (SQL functions of migration 357). */
export interface NotifyBatchDb {
  batchClaim(
    worker: string,
    channel: 'in_app',
    leaseSeconds: number,
    perTenant: number,
    maxTenants: number,
  ): Promise<{
    token: string;
    rows: ClaimedDispatch[];
    tenants: number;
    expired: number;
    busy_tenants: number;
  }>;
  batchRenew(token: string, leaseSeconds: number): Promise<number>;
  batchRelease(token: string, ids: string[], error: string): Promise<number>;
  permRevision(tenantId: string): Promise<string>;
  batchInAppDeliver(
    token: string,
    tenantId: string,
    revision: string,
    items: BatchInAppItem[],
  ): Promise<BatchDeliverResult>;
  /** of these dispatch ids, the ones the batch path does not handle (non in_app) */
  unbatched(ids: string[]): Promise<string[]>;
  /** due single-path dispatches while the batch path is ON */
  dueUnbatched(limit: number): Promise<string[]>;
}
export const NOTIFY_BATCH_DB = Symbol('NOTIFY_BATCH_DB');

export const batchDispatchEnabled = () =>
  process.env.NOTIFY_BATCH_DISPATCH_ENABLED === 'true';
