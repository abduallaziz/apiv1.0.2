import { Injectable, Logger } from '@nestjs/common';
import * as webpush from 'web-push';
import { CarReadyNotifier, CarReadyPayload } from './car-ready-notifier';
import { WashQueueRepository } from './wash-queue.repository';

/**
 * Car-ready channel: the in-app log (as before) plus Web Push to every browser that subscribed from the
 * customer's tracking page. Needs the VAPID key pair in the environment (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY,
 * VAPID_SUBJECT); without it only the log line runs. Self-hosted: no account in any third-party service.
 */
@Injectable()
export class WebPushCarReadyNotifier implements CarReadyNotifier {
  private readonly logger = new Logger(WebPushCarReadyNotifier.name);
  private readonly enabled: boolean;

  constructor(private readonly repo: WashQueueRepository) {
    const pub = process.env.VAPID_PUBLIC_KEY;
    const priv = process.env.VAPID_PRIVATE_KEY;
    this.enabled = !!pub && !!priv;
    if (this.enabled) webpush.setVapidDetails(process.env.VAPID_SUBJECT ?? 'mailto:admin@localhost', pub!, priv!);
  }

  async notify(p: CarReadyPayload): Promise<boolean> {
    this.logger.log(`Car ready: #${p.queueNumber} ${p.plate} (job ${p.jobId}, tenant ${p.tenantId})`);
    if (!this.enabled) return true;
    const subs = await this.repo.pendingPushForJob(p.tenantId, p.jobId);
    const payload = JSON.stringify({
      title: 'سيارتك جاهزة / Your car is ready',
      body: 'تفضّل لاستلامها / Come and pick it up',
      vibrate: Array.from({ length: 7 }, () => [600, 200]).flat(),
    });
    const done: string[] = [];
    for (const s of subs) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 600 });
        done.push(s.id);
      } catch (err) {
        // 404 / 410: the browser dropped the subscription, do not retry it
        const code = (err as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) done.push(s.id);
        else this.logger.warn(`Web Push failed for subscription ${s.id}: ${(err as Error).message}`);
      }
    }
    await this.repo.markPushSent(done);
    return true;
  }
}
