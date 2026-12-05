import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { hostname } from 'os';
import { randomUUID } from 'crypto';
import {
  BatchPermissionDecision,
  PermissionsService,
} from '../../permissions/permissions.service';
import { inAppMessage } from './channel-adapters';
import {
  BatchInAppItem,
  ClaimedDispatch,
  NOTIFY_BATCH_DB,
  type NotifyBatchDb,
} from './notify.types';

const envInt = (name: string, def: number, min: number, max: number) => {
  const v = Number(process.env[name]);
  return Number.isInteger(v) && v >= min && v <= max ? v : def;
};

export interface BatchDispatchConfig {
  /** tenant groups processed at the same time by ONE worker (= max DB connections it uses) */
  concurrency: number;
  perTenant: number;
  maxTenants: number;
  leaseSeconds: number;
  /** items per deliver transaction */
  deliverChunk: number;
  /** claim rounds per drain() call */
  maxRounds: number;
}
export const batchConfigFromEnv = (): BatchDispatchConfig => ({
  concurrency: envInt('NOTIFY_BATCH_CONCURRENCY', 4, 1, 32),
  perTenant: envInt('NOTIFY_BATCH_PER_TENANT', 500, 1, 5000),
  maxTenants: envInt('NOTIFY_BATCH_MAX_TENANTS', 16, 1, 500),
  leaseSeconds: envInt('NOTIFY_BATCH_LEASE_SECONDS', 60, 2, 3600),
  deliverChunk: envInt('NOTIFY_BATCH_DELIVER_CHUNK', 500, 1, 5000),
  maxRounds: envInt('NOTIFY_BATCH_MAX_ROUNDS', 20, 1, 1000),
});

export const BATCH_DISPATCH_CONFIG = Symbol('BATCH_DISPATCH_CONFIG');

export interface BatchRunStats {
  claimed: number;
  sent: number;
  skipped: number;
  released: number;
  lost: number;
  revision_retries: number;
  expired: number;
  tenants: number;
}
const emptyStats = (): BatchRunStats => ({
  claimed: 0,
  sent: 0,
  skipped: 0,
  released: 0,
  lost: 0,
  revision_retries: 0,
  expired: 0,
  tenants: 0,
});

const REVISION_ATTEMPTS = 3;

const skipReason = (d: BatchPermissionDecision): string =>
  d.reason === 'denied'
    ? 'no_permission'
    : d.reason === 'granted'
      ? ''
      : 'not_an_active_member';

/**
 * Batch path of the in-app channel (Notification Performance P2). OFF unless NOTIFY_BATCH_DISPATCH_ENABLED=true.
 *
 * claim (lease + fencing token, per-tenant quota in SQL) -> read the tenant's permission revision -> ONE
 * PermissionsService.resolveForUsers(fresh) per (tenant, permission) -> deliver in chunks; the deliver
 * transaction re-checks token, lease, revision and membership and inserts with ON CONFLICT DO NOTHING.
 * Fail-closed: anything the engine could not decide is released for a later retry, never granted.
 * No DB lock is held between statements; nothing here calls an external provider.
 */
@Injectable()
export class NotificationBatchDispatcher {
  private readonly logger = new Logger(NotificationBatchDispatcher.name);
  readonly workerId = `${hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`;

  constructor(
    @Inject(NOTIFY_BATCH_DB) private readonly db: NotifyBatchDb,
    private readonly permissions: PermissionsService,
    @Optional()
    @Inject(BATCH_DISPATCH_CONFIG)
    config?: BatchDispatchConfig,
  ) {
    this.config = config ?? batchConfigFromEnv();
  }
  private readonly config: BatchDispatchConfig;

  /** claim rounds until nothing is claimable or maxRounds */
  async drain(maxRounds = this.config.maxRounds): Promise<BatchRunStats> {
    const total = emptyStats();
    for (let i = 0; i < maxRounds; i += 1) {
      const s = await this.runOnce();
      for (const k of Object.keys(total) as (keyof BatchRunStats)[])
        total[k] += s[k];
      if (s.claimed === 0) break;
    }
    return total;
  }

  /** one claim round: up to maxTenants tenant groups, processed with bounded concurrency */
  async runOnce(): Promise<BatchRunStats> {
    const stats = emptyStats();
    const c = await this.db.batchClaim(
      this.workerId,
      'in_app',
      this.config.leaseSeconds,
      this.config.perTenant,
      this.config.maxTenants,
    );
    const claimedAt = Date.now();
    stats.claimed = c.rows.length;
    stats.expired = c.expired;
    stats.tenants = c.tenants;
    if (!c.rows.length) return stats;
    const groups = new Map<string, ClaimedDispatch[]>();
    for (const r of c.rows) {
      const g = groups.get(r.tenant_id);
      if (g) g.push(r);
      else groups.set(r.tenant_id, [r]);
    }
    const queue = [...groups.entries()];
    const lane = async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        try {
          await this.processTenant(c.token, next[0], next[1], claimedAt, stats);
        } catch (e) {
          // never granted. Final Closure 2026-12-01: give the group back NOW through the normal release
          // (backoff + max_attempts; only rows still 'sending' under this token, so rows already delivered
          // in an earlier chunk are untouched). A failed deliver (e.g. 40P01 when a recipient is hard-deleted
          // concurrently) rolled back its whole chunk, so nothing was inserted; the next attempt re-reads the
          // permission revision and re-decides. If the release itself fails the lease is the fallback.
          const code = (e as { code?: string }).code;
          this.logger.warn(
            `batch tenant ${next[0]} deferred${code ? ` (${code})` : ''}: ${(e as Error).message}`,
          );
          try {
            stats.released += await this.db.batchRelease(
              c.token,
              next[1].map((r) => r.id),
              code ? `batch_failed:${code}` : 'batch_failed',
            );
          } catch {
            // lease expiry returns the rows (tick)
          }
        }
      }
    };
    try {
      await Promise.all(
        Array.from(
          { length: Math.min(this.config.concurrency, queue.length) },
          lane,
        ),
      );
    } finally {
      this.lastRenew.delete(c.token);
    }
    return stats;
  }

  private async processTenant(
    token: string,
    tenantId: string,
    rows: ClaimedDispatch[],
    claimedAt: number,
    stats: BatchRunStats,
  ): Promise<void> {
    let pending = rows;
    for (let attempt = 0; attempt < REVISION_ATTEMPTS; attempt += 1) {
      if (attempt > 0) stats.revision_retries += 1;
      const revision = await this.db.permRevision(tenantId);
      const decided = await this.decide(tenantId, pending);
      if (decided.unresolved.length) {
        stats.released += await this.db.batchRelease(
          token,
          decided.unresolved.map((r) => r.id),
          'permission_unresolved',
        );
      }
      const items = decided.items;
      const left: ClaimedDispatch[] = [];
      let changed = false;
      for (let i = 0; i < items.length; i += this.config.deliverChunk) {
        const chunk = items.slice(i, i + this.config.deliverChunk);
        if (changed) {
          left.push(...chunk.map((x) => x.row));
          continue;
        }
        await this.keepLease(token, claimedAt);
        const r = await this.db.batchInAppDeliver(
          token,
          tenantId,
          revision,
          chunk.map((x) => x.item),
        );
        if (r.status === 'revision_changed') {
          changed = true;
          left.push(...chunk.map((x) => x.row));
          continue;
        }
        stats.sent += r.sent;
        stats.skipped += r.skipped;
        stats.lost += r.lost.length;
      }
      if (!left.length) return;
      pending = left;
    }
    // permissions kept changing: leave the rows for a later cycle WITHOUT any grant
    stats.released += await this.db.batchRelease(
      token,
      pending.map((r) => r.id),
      'permission_revision_changed',
    );
  }

  private lastRenew = new Map<string, number>();
  private async keepLease(token: string, claimedAt: number): Promise<void> {
    const since = Date.now() - (this.lastRenew.get(token) ?? claimedAt);
    if (since < (this.config.leaseSeconds * 1000) / 2) return;
    this.lastRenew.set(token, Date.now());
    await this.db.batchRenew(token, this.config.leaseSeconds);
  }

  /** permission decision for every row (one engine call per permission key); fail-closed */
  private async decide(
    tenantId: string,
    rows: ClaimedDispatch[],
  ): Promise<{
    items: { row: ClaimedDispatch; item: BatchInAppItem }[];
    unresolved: ClaimedDispatch[];
  }> {
    const items: { row: ClaimedDispatch; item: BatchInAppItem }[] = [];
    const unresolved: ClaimedDispatch[] = [];
    const byPermission = new Map<string, ClaimedDispatch[]>();
    const deny = (row: ClaimedDispatch, reason: string, user = '') =>
      items.push({
        row,
        item: {
          id: row.id,
          user_id: user || '00000000-0000-0000-0000-000000000000',
          allowed: false,
          reason,
          title: null,
          body: null,
          data: null,
        },
      });
    for (const r of rows) {
      if (r.audience !== 'staff' || !r.recipient_key.startsWith('user:')) {
        deny(r, 'in_app_is_staff_only');
        continue;
      }
      const perm = r.payload.required_permission;
      if (typeof perm !== 'string') {
        deny(r, 'no_permission_rule', r.recipient_key.slice(5));
        continue;
      }
      const g = byPermission.get(perm);
      if (g) g.push(r);
      else byPermission.set(perm, [r]);
    }
    for (const [perm, group] of byPermission) {
      let decisions: Map<string, BatchPermissionDecision>;
      try {
        decisions = await this.permissions.resolveForUsers(
          tenantId,
          group.map((r) => r.recipient_key.slice(5)),
          perm,
          { freshness: 'fresh' },
        );
      } catch (e) {
        this.logger.warn(
          `permission engine unavailable for tenant ${tenantId}: ${(e as Error).message}`,
        );
        unresolved.push(...group);
        continue;
      }
      for (const r of group) {
        const userId = r.recipient_key.slice(5);
        const d = decisions.get(userId);
        if (!d || d.reason === 'unresolved') {
          unresolved.push(r);
          continue;
        }
        if (!d.allowed) {
          deny(r, skipReason(d), userId);
          continue;
        }
        const msg = inAppMessage(r, userId);
        if (!msg) {
          deny(r, 'no_in_app_text', userId);
          continue;
        }
        items.push({
          row: r,
          item: {
            id: r.id,
            user_id: userId,
            allowed: true,
            reason: null,
            title: msg.title,
            body: msg.body,
            data: msg.data,
          },
        });
      }
    }
    return { items, unresolved };
  }
}
