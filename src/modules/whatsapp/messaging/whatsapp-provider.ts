import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { waEnvironment } from '../mock-payment.provider';

/** Provider-neutral send request (booking/queue logic never sees the provider). */
export interface SendTemplateRequest {
  messageId: string; // our id, echoed back by Meta as biz_opaque_callback_data
  phoneNumberId: string;
  to: string;
  template: string;
  language: string;
  vars: Record<string, unknown>;
}

/** Classified outcome — maps 1:1 to fn_wa_message_attempt_result outcomes. */
export type SendOutcome =
  | { outcome: 'accepted'; providerMessageId: string }
  | {
      outcome:
        | 'permanent'
        | 'transient'
        | 'rate_limited'
        | 'ambiguous'
        | 'account_error';
      error: string;
    };

export interface WhatsAppProvider {
  readonly name: 'fake' | 'meta';
  sendTemplate(req: SendTemplateRequest): Promise<SendOutcome>;
}

export const WHATSAPP_PROVIDER = Symbol('WHATSAPP_PROVIDER');

type FakeScript = SendOutcome['outcome'] | 'throw';

/**
 * FakeWhatsAppProvider — development/test only. Never contacts anything. Refuses to run in production
 * or in a live WhatsApp environment. Outcomes can be scripted per recipient (tests) — default: accepted.
 */
@Injectable()
export class FakeWhatsAppProvider implements WhatsAppProvider {
  readonly name = 'fake' as const;
  private readonly logger = new Logger(FakeWhatsAppProvider.name);
  private readonly script = new Map<string, FakeScript[]>();
  readonly sent: SendTemplateRequest[] = [];

  static assertAllowed(): void {
    if (process.env.NODE_ENV === 'production' || waEnvironment() !== 'test') {
      throw new Error(
        'WA_FAKE_PROVIDER_FORBIDDEN: the fake WhatsApp provider cannot run in production / live',
      );
    }
  }

  constructor() {
    FakeWhatsAppProvider.assertAllowed();
  }

  /** test hook: next outcomes for a recipient */
  scriptFor(to: string, ...outcomes: FakeScript[]): void {
    this.script.set(to, outcomes);
  }

  sendTemplate(req: SendTemplateRequest): Promise<SendOutcome> {
    try {
      FakeWhatsAppProvider.assertAllowed();
    } catch (e) {
      return Promise.reject(e as Error);
    }
    const next = this.script.get(req.to)?.shift() ?? 'accepted';
    if (next === 'throw')
      return Promise.reject(new Error('fake network drop after request'));
    this.sent.push(req);
    // never log the full number
    this.logger.debug(
      `fake send ${req.template} -> ***${req.to.slice(-3)} (${next})`,
    );
    if (next === 'accepted')
      return Promise.resolve({
        outcome: 'accepted',
        providerMessageId: `fake.${randomUUID()}`,
      });
    return Promise.resolve({ outcome: next, error: `fake_${next}` });
  }
}
