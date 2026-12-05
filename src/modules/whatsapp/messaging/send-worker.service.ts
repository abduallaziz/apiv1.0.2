import { Inject, Injectable, Logger } from '@nestjs/common';
import { MessagingRepository } from './messaging.repository';
import { WHATSAPP_PROVIDER, WhatsAppProvider } from './whatsapp-provider';

export type SendResult =
  | 'blocked'
  | 'skipped'
  | 'busy'
  | 'accepted'
  | 'retry'
  | 'failed'
  | 'unknown'
  | 'already_recorded'
  | 'stale_attempt';

/**
 * One message, one pass: prepare (all gates + atomic reservation) -> open ONE attempt -> provider ->
 * record the classified outcome. Every step is a SQL function, so a crash between steps leaves a state
 * the ReconcileJob understands: queued/reserved (re-dispatched) or an open attempt (=> unknown, never resent).
 * Used by the BullMQ processor and directly by tests.
 */
@Injectable()
export class SendWorkerService {
  private readonly logger = new Logger(SendWorkerService.name);

  constructor(
    private readonly repo: MessagingRepository,
    @Inject(WHATSAPP_PROVIDER) private readonly provider: WhatsAppProvider,
  ) {}

  async process(messageId: string): Promise<SendResult> {
    const prep = await this.repo.prepare(messageId);
    if (!prep.proceed) return prep.status === 'blocked' ? 'blocked' : 'skipped';
    if (prep.provider && prep.provider !== this.provider.name) {
      this.logger.error(
        `message ${messageId} belongs to provider ${prep.provider}, worker runs ${this.provider.name}`,
      );
      return 'skipped';
    }
    const attemptId = await this.repo.attemptStart(messageId);
    if (!attemptId) return 'busy';

    let outcome: string;
    let providerMessageId: string | null = null;
    let error: string | null = null;
    try {
      const r = await this.provider.sendTemplate({
        messageId,
        phoneNumberId: prep.phone_number_id ?? '',
        to: prep.to ?? '',
        template: prep.template ?? '',
        language: prep.language ?? 'ar',
        vars: prep.vars ?? {},
      });
      outcome = r.outcome;
      if (r.outcome === 'accepted') providerMessageId = r.providerMessageId;
      else error = r.error;
    } catch (e) {
      // the request may have reached the provider: never resend automatically
      outcome = 'ambiguous';
      error = (e as Error).message.slice(0, 300);
    }
    return (await this.repo.attemptResult(
      attemptId,
      outcome,
      providerMessageId,
      error,
    )) as SendResult;
  }
}
