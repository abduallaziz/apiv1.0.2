import { createHash, randomBytes } from 'crypto';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { TenantContext } from '../../core/tenant/tenant.context';
import { WashQueueRepository } from './wash-queue.repository';

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/; // 32 random bytes, base64url
const SYSTEM_LABELS = {
  waiting: { ar: 'تم استلام طلبك', en: 'Order received' },
  ready: { ar: 'جاهزة للاستلام', en: 'Ready for pickup' },
};

export function hashTrackingToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** "أ ب ج 1234" -> "أ ب * 34": the public page never shows a full plate. */
export function maskPlate(plate: string): string {
  const parts = plate.trim().split(/\s+/);
  const last = parts[parts.length - 1] ?? '';
  if (parts.length > 1 && /^\d+$/.test(last)) {
    return [...parts.slice(0, -1).slice(0, 2), '*', last.slice(-2)].join(' ');
  }
  return plate.length > 2 ? `${plate.slice(0, 2)}*` : plate;
}

export interface TrackingStage {
  key: string;
  label: { ar: string; en: string };
  state: 'done' | 'current' | 'upcoming';
  at: string | null;
}

export interface TrackingView {
  tenant_name: string;
  order_number: string;
  plate: string;
  current_stage_key: string;
  stages: TrackingStage[];
  is_ready: boolean;
  ready_at: string | null;
  cancelled: boolean;
  push_public_key: string | null;
}

/**
 * Customer order tracking: the receipt QR carries a long random token; only its SHA-256 hash is stored.
 * The public view returns nothing but tenant name, order number, masked plate and the stage timeline
 * (no worker names, prices or customer data). Unknown, revoked and expired tokens are the same "not found".
 */
@Injectable()
export class TrackingService {
  constructor(private readonly repo: WashQueueRepository) {}

  /** Creates the tracking link of a job (called when the receipt is printed). */
  async issue(tenant: TenantContext, jobId: string) {
    const settings = await this.repo.getSettings(tenant.tenantId);
    if (!settings.tracking_enabled) throw new BadRequestException('Order tracking is not enabled');
    const job = await this.repo.findOne(tenant.tenantId, jobId, tenant.isolated && tenant.branchId ? tenant.branchId : null);
    if (!job) throw new NotFoundException('Wash job not found');
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
    await this.repo.createTrackingToken({
      tenantId: tenant.tenantId, jobId, orderId: job.order_id, tokenHash: hashTrackingToken(token), expiresAt,
    });
    const base = (process.env.PUBLIC_WEB_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
    return { token, tracking_url: `${base}/ar/public/track/${token}`, expires_at: expiresAt };
  }

  /** The public view, or null (callers answer 404). */
  async read(token: string): Promise<TrackingView | null> {
    if (!TOKEN_RE.test(token)) return null;
    const row = await this.repo.findTrackingByHash(hashTrackingToken(token));
    if (!row || row.revoked_at || new Date(row.expires_at).getTime() < Date.now()) return null;
    const job = await this.repo.trackingJob(row.tenant_id, row.job_id);
    if (!job) return null;
    const settings = await this.repo.getSettings(row.tenant_id);
    if (!settings.tracking_enabled) return null;

    // after delivery / cancellation the link works only for tracking_expiry_hours
    const ended = job.delivered_at ?? job.cancelled_at;
    if (ended && Date.now() > new Date(ended).getTime() + settings.tracking_expiry_hours * 3600 * 1000) return null;

    const configured = (await this.repo.listStages(row.tenant_id)).filter((s) => s.is_active);
    const stageDefs = configured.length ? configured : [{ key: 'wash', label_ar: 'غسيل', label_en: 'Wash', sort_order: 1, is_active: true }];
    const runs = await this.repo.trackingRuns(row.tenant_id, row.job_id);

    const keys = ['waiting', ...stageDefs.map((s) => s.key), 'ready'];
    const cancelled = job.status === 'cancelled';
    const finished = job.status === 'ready' || job.status === 'delivered';
    let cur = 0;
    if (job.status === 'washing') cur = Math.max(1, keys.indexOf(job.stage_key ?? stageDefs[0].key));
    if (finished) cur = keys.length - 1;

    const startOf = (key: string) => runs.find((r) => r.stage_key === key)?.started_at ?? null;
    const stages: TrackingStage[] = keys.map((key, i) => {
      const label = key === 'waiting' ? SYSTEM_LABELS.waiting : key === 'ready' ? SYSTEM_LABELS.ready
        : { ar: stageDefs.find((s) => s.key === key)!.label_ar, en: stageDefs.find((s) => s.key === key)!.label_en };
      const state: TrackingStage['state'] = cancelled ? 'upcoming' : finished || i < cur ? 'done' : i === cur ? 'current' : 'upcoming';
      const at = key === 'waiting' ? job.created_at : key === 'ready' ? job.ready_at : startOf(key);
      return { key, label, state, at: state === 'upcoming' ? null : at };
    });

    return {
      tenant_name: await this.repo.tenantName(row.tenant_id),
      order_number: String(job.queue_number).padStart(3, '0'),
      plate: maskPlate(job.plate),
      current_stage_key: finished ? 'ready' : keys[cur],
      stages,
      is_ready: finished,
      ready_at: job.ready_at,
      cancelled,
      push_public_key: process.env.VAPID_PUBLIC_KEY ?? null,
    };
  }

  async addPush(token: string, sub: { endpoint: string; p256dh: string; auth: string }): Promise<boolean> {
    if (!TOKEN_RE.test(token)) return false;
    const row = await this.repo.findTrackingByHash(hashTrackingToken(token));
    if (!row || row.revoked_at || new Date(row.expires_at).getTime() < Date.now()) return false;
    await this.repo.addPushSubscription({ tenantId: row.tenant_id, tokenId: row.id, ...sub });
    return true;
  }
}
