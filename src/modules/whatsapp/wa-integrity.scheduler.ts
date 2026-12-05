import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { WaWalletRepository } from './wa-wallet.repository';

/**
 * Daily wallet/ledger verification (§7.2.1, v4.2). A mismatch puts ONLY that tenant on integrity hold
 * (sending stops for it) and opens a critical incident — done inside fn_wa_wallet_verify_all.
 * Off unless WHATSAPP_VERIFY_ENABLED=true (no surprise jobs on any environment).
 */
@Injectable()
export class WaIntegrityScheduler {
  private readonly logger = new Logger(WaIntegrityScheduler.name);
  private running = false;

  constructor(private readonly repo: WaWalletRepository) {}

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async run(): Promise<number | null> {
    if (process.env.WHATSAPP_VERIFY_ENABLED !== 'true' || this.running)
      return null;
    this.running = true;
    try {
      const bad = await this.repo.rpc<number>('fn_wa_wallet_verify_all', {});
      if (bad > 0)
        this.logger.error(
          `CRITICAL: ${bad} WhatsApp wallet(s) differ from their ledger — integrity hold applied`,
        );
      return bad;
    } catch (e) {
      this.logger.error(`wallet verification failed: ${(e as Error).message}`);
      return null;
    } finally {
      this.running = false;
    }
  }
}
