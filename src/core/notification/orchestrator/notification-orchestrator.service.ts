import {
  Inject,
  Injectable,
  Logger,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { outboxConsumers } from '../../outbox/outbox-consumers';
import { NotificationBatchDispatcher } from './notification-batch-dispatcher.service';
import {
  batchDispatchEnabled,
  CHANNEL_ADAPTERS,
  ChannelAdapter,
  ChannelResult,
  NOTIFY_BATCH_DB,
  NOTIFY_DB,
  type NotifyBatchDb,
  type NotifyDb,
  orchestratorEnabled,
} from './notify.types';

/**
 * NotificationOrchestrator — consumes notify.* events of the EXISTING domain-events outbox, fans them out to
 * per-channel dispatch rows (SQL: routing, tenant/branch toggles, recipients, dedupe) and runs each dispatch
 * through its channel adapter. Channels are independent: one failing never touches another, and nothing here
 * can fail the business operation (the event was already committed with it).
 * OFF unless NOTIFY_ORCHESTRATOR_ENABLED=true.
 */
@Injectable()
export class NotificationOrchestrator implements OnModuleInit {
  private readonly logger = new Logger(NotificationOrchestrator.name);
  private readonly adapters = new Map<string, ChannelAdapter>();
  private running = false;

  constructor(
    @Inject(NOTIFY_DB) private readonly db: NotifyDb,
    @Inject(CHANNEL_ADAPTERS) adapters: ChannelAdapter[],
    // P2 batch path (OFF unless NOTIFY_BATCH_DISPATCH_ENABLED=true); absent => single path only
    @Optional() private readonly batch?: NotificationBatchDispatcher,
    @Optional()
    @Inject(NOTIFY_BATCH_DB)
    private readonly batchDb?: NotifyBatchDb,
  ) {
    for (const a of adapters) this.adapters.set(a.channel, a);
  }

  onModuleInit(): void {
    if (orchestratorEnabled())
      outboxConsumers.register('notify.', async (e) => {
        await this.handleEvent(e.id);
      });
  }

  /** outbox event -> dispatch rows -> run them (idempotent: a replayed event creates and sends nothing new) */
  async handleEvent(outboxId: string): Promise<string[]> {
    const { dispatches } = await this.db.fanout(outboxId);
    const ids = dispatches ?? [];
    if (this.batchOn()) {
      // in_app rows are left to the batch path; every other channel runs inline exactly as before
      for (const id of await this.batchDb.unbatched(ids))
        await this.runDispatch(id);
      return ids;
    }
    for (const id of ids) await this.runDispatch(id);
    return ids;
  }

  private batchOn(): boolean {
    return batchDispatchEnabled() && !!this.batch && !!this.batchDb;
  }

  /** one dispatch, one channel. Never throws. */
  async runDispatch(dispatchId: string): Promise<string> {
    try {
      const b = await this.db.begin(dispatchId);
      if (!b.proceed || !b.dispatch) return b.status ?? 'busy';
      const d = b.dispatch;
      const adapter = this.adapters.get(d.channel);
      let r: ChannelResult;
      if (!adapter) r = { status: 'skipped', reason: 'no_adapter' };
      else {
        try {
          r = await adapter.dispatch(d);
        } catch (e) {
          r = { status: 'retry', error: (e as Error).message };
        }
      }
      if (r.status === 'handed_off') return 'handed_off';
      const ref = 'ref' in r ? (r.ref ?? null) : null;
      const err = 'error' in r ? r.error : 'reason' in r ? r.reason : null;
      return await this.db.finish(d.id, r.status, ref, err);
    } catch (e) {
      this.logger.warn(
        `notification dispatch ${dispatchId} deferred: ${(e as Error).message}`,
      );
      return 'deferred';
    }
  }

  /**
   * DB-driven loop (works while Redis is down): recover events whose emit failed from the business records,
   * fan out pending notify events straight from the outbox, reap stuck dispatches, run due dispatches.
   */
  async processTick(): Promise<{
    recovered: Record<string, unknown>;
    events: number;
    dispatched: number;
  }> {
    const recovered = await this.db.recover();
    const events = await this.db.claimOutbox(50);
    for (const e of events) {
      try {
        await this.handleEvent(e.id);
        await this.db.outboxDone(e.id, null);
      } catch (err) {
        await this.db
          .outboxDone(e.id, (err as Error).message)
          .catch(() => undefined);
      }
    }
    const t = await this.db.tick();
    if (this.batchOn()) {
      const b = await this.batch.drain();
      const due = await this.batchDb.dueUnbatched(500);
      for (const id of due) await this.runDispatch(id);
      return {
        recovered,
        events: events.length,
        dispatched: due.length + b.sent + b.skipped,
      };
    }
    for (const id of t.due ?? []) await this.runDispatch(id);
    return {
      recovered,
      events: events.length,
      dispatched: (t.due ?? []).length,
    };
  }

  @Cron(CronExpression.EVERY_10_SECONDS)
  async scheduledTick(): Promise<void> {
    if (!orchestratorEnabled() || this.running) return;
    this.running = true;
    try {
      await this.processTick();
    } catch (e) {
      this.logger.error(`notification tick failed: ${(e as Error).message}`);
    } finally {
      this.running = false;
    }
  }
}
