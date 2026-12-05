import { Inject, Injectable, Logger } from '@nestjs/common';
import type {
  CarReadyNotifier,
  CarReadyPayload,
} from '../../../modules/wash-queue/car-ready-notifier';
import { CAR_READY_PUSH, WebPushSender } from '../channels/web-push.sender';
import { NotificationOrchestrator } from './notification-orchestrator.service';
import { NOTIFY_DB, type NotifyDb, orchestratorEnabled } from './notify.types';

/**
 * Generic CarReadyNotifier for the wash queue (NOT a wash-specific composite): the "car ready" state change
 * becomes the notify.wash.car_ready event and the orchestrator routes it (Web Push inline, WhatsApp, ...).
 * While the orchestrator is OFF it behaves exactly like the current WebPushCarReadyNotifier (same log line,
 * same recipients, payload, TTL, 404/410 handling and sent stamp), so binding it changes nothing by itself.
 *
 * NOT BOUND YET: binding = CAR_READY_NOTIFIER in WashQueueModule (another session's file) — pending coordination.
 */
@Injectable()
export class NotifyingCarReadyNotifier implements CarReadyNotifier {
  private readonly logger = new Logger(NotifyingCarReadyNotifier.name);

  constructor(
    @Inject(NOTIFY_DB) private readonly db: NotifyDb,
    private readonly orchestrator: NotificationOrchestrator,
    private readonly sender: WebPushSender,
  ) {}

  async notify(p: CarReadyPayload): Promise<boolean> {
    this.logger.log(
      `Car ready: #${p.queueNumber} ${p.plate} (job ${p.jobId}, tenant ${p.tenantId})`,
    );
    if (orchestratorEnabled()) {
      try {
        const eventId = await this.db.emitCarReady(p.tenantId, p.jobId);
        // inline: same moment as before. If anything fails here the event is still in the outbox (or is
        // recovered from wash_jobs.ready_at) and the tick finishes it — the queue status change is never affected.
        if (eventId) await this.orchestrator.handleEvent(eventId);
        if (eventId) return true;
      } catch (e) {
        this.logger.warn(
          `car-ready event deferred for job ${p.jobId}: ${(e as Error).message}`,
        );
        return true;
      }
    }
    await this.legacyPush(p);
    return true;
  }

  /** the current behaviour, unchanged */
  private async legacyPush(p: CarReadyPayload): Promise<void> {
    if (!this.sender.enabled) return;
    const subs = await this.db.pushTargets(p.tenantId, p.jobId);
    const done: string[] = [];
    for (const s of subs) {
      const r = await this.sender.send(
        s,
        CAR_READY_PUSH.payload,
        CAR_READY_PUSH.ttl,
      );
      if (r.status !== 'failed') done.push(s.id);
    }
    await this.db.markPushSent(done);
  }
}
