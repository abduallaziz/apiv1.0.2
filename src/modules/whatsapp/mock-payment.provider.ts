import { ForbiddenException, Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';

/**
 * Phase B payment provider: MOCK ONLY. No real gateway, no keys, no money.
 * Refuses to operate in production (NODE_ENV) or in a live WhatsApp environment; the database also
 * refuses provider 'mock' outside environment 'test' (wa_purchase_mock_in_test).
 */
@Injectable()
export class MockPaymentProvider {
  readonly name = 'mock';

  assertUsable(): void {
    if (process.env.NODE_ENV === 'production' || waEnvironment() !== 'test') {
      throw new ForbiddenException({
        code: 'WA_MOCK_DISABLED',
        message:
          'The mock payment provider is disabled outside development/test',
      });
    }
  }

  /** what a real gateway would return when starting a checkout */
  createPayment(purchaseId: string, totalMr: number) {
    this.assertUsable();
    return {
      provider: this.name,
      provider_payment_id: `mock_pay_${purchaseId}`,
      amount_mr: totalMr,
      checkout: 'mock',
    };
  }

  /** a synthetic gateway webhook id (unique per simulated notification) */
  eventId(): string {
    return `mock_ev_${randomUUID()}`;
  }
}

/** WhatsApp money environment. Phase B: only 'test' is supported (live is refused at boot). */
export function waEnvironment(): 'test' | 'live' {
  return process.env.WHATSAPP_ENV === 'live' ? 'live' : 'test';
}
