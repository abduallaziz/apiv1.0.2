import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { BookingEngineRepository } from './booking-engine.repository';

/**
 * Booking engine clock (design §8): every 30s, for each ACTIVATED tenant, one fn_booking_tick RPC =
 * one transaction per tenant. A tenant that fails is logged and skipped; the others still run.
 * Off unless BOOKING_TICK_ENABLED=true, so shipping the code (stage B) does nothing on its own.
 */
@Injectable()
export class BookingTickScheduler {
  private readonly logger = new Logger(BookingTickScheduler.name);
  private running = false;

  constructor(private readonly repo: BookingEngineRepository) {}

  @Cron('*/30 * * * * *')
  async handle(): Promise<void> {
    if (process.env.BOOKING_TICK_ENABLED !== 'true' || this.running) return;
    this.running = true;
    try {
      await this.runOnce();
    } finally {
      this.running = false;
    }
  }

  async runOnce(): Promise<{ ok: number; failed: number }> {
    let ok = 0;
    let failed = 0;
    const tenants = await this.repo.activatedTenantIds();
    for (const tenantId of tenants) {
      try {
        await this.repo.rpc('fn_booking_tick', { p_tenant: tenantId });
        ok++;
      } catch (e) {
        failed++;
        this.logger.error(
          `booking tick failed for tenant ${tenantId}: ${e instanceof Error ? e.message : String(e)}`,
        );
      }
    }
    return { ok, failed };
  }
}
