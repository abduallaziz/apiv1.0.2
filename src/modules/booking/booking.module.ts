import { Module } from '@nestjs/common';
import { PermissionsModule } from '../../core/permissions/permissions.module';
import { CoreAuthModule } from '../../core/auth/auth.module';
import { BookingController } from './booking.controller';
import { BookingService } from './booking.service';
import { BookingEngineRepository } from './booking-engine.repository';
import { BookingTickScheduler } from './booking-tick.scheduler';

@Module({
  imports: [PermissionsModule, CoreAuthModule],
  controllers: [BookingController],
  providers: [BookingService, BookingEngineRepository, BookingTickScheduler],
  exports: [BookingEngineRepository],
})
export class BookingModule {}
