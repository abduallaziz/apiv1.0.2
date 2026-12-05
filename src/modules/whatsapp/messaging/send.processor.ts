import { Processor, WorkerHost, InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Job, Queue } from 'bullmq';
import { SendWorkerService } from './send-worker.service';
import { MessagingRepository } from './messaging.repository';

export const WA_SEND_QUEUE = 'whatsapp-send';

/** BullMQ worker: one job = one message id (jobId = message id, so a message is never queued twice). */
@Processor(WA_SEND_QUEUE, { concurrency: 10 })
export class WaSendProcessor extends WorkerHost {
  constructor(private readonly sender: SendWorkerService) {
    super();
  }

  async process(job: Job<{ messageId: string }>): Promise<string> {
    return this.sender.process(job.data.messageId);
  }
}

/**
 * Dispatcher + ReconcileJob. Every 10 s: runs fn_wa_reconcile_tick (lost attempts -> unknown, 72 h review,
 * late/early webhooks) and (re)enqueues queued / restart-reserved messages. Every 15 min: reminders.
 * Off unless WHATSAPP_WORKER_ENABLED=true.
 */
@Injectable()
export class WaDispatchScheduler {
  private readonly logger = new Logger(WaDispatchScheduler.name);
  private running = false;

  constructor(
    private readonly repo: MessagingRepository,
    @InjectQueue(WA_SEND_QUEUE) private readonly queue: Queue,
  ) {}

  private enabled() {
    return process.env.WHATSAPP_WORKER_ENABLED === 'true';
  }

  @Cron(CronExpression.EVERY_10_SECONDS)
  async tick(): Promise<number | null> {
    if (!this.enabled() || this.running) return null;
    this.running = true;
    try {
      const r = await this.repo.reconcileTick();
      for (const id of r.dispatch ?? [])
        await this.queue.add(
          'send',
          { messageId: id },
          { jobId: id, removeOnComplete: true, removeOnFail: 1000 },
        );
      if (r.lost || r.under_review)
        this.logger.warn(
          `whatsapp reconcile: lost=${r.lost} under_review=${r.under_review}`,
        );
      return (r.dispatch ?? []).length;
    } catch (e) {
      this.logger.error(`whatsapp dispatch failed: ${(e as Error).message}`);
      return null;
    } finally {
      this.running = false;
    }
  }

  @Cron(CronExpression.EVERY_10_MINUTES)
  async reminders(): Promise<number | null> {
    if (!this.enabled()) return null;
    try {
      return await this.repo.enqueueReminders(2);
    } catch (e) {
      this.logger.error(`whatsapp reminders failed: ${(e as Error).message}`);
      return null;
    }
  }
}
