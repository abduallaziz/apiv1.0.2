import { Module } from '@nestjs/common';
import { WashQueueController } from './wash-queue.controller';
import { WashQueueService } from './wash-queue.service';
import { WashQueueRepository } from './wash-queue.repository';
import { PermissionsModule } from '../../core/permissions/permissions.module';
import { BranchReferenceValidator } from '../invoices/branch-reference.validator';
import { CAR_READY_NOTIFIER } from './car-ready-notifier';
import { WebPushCarReadyNotifier } from './web-push-car-ready.notifier';
import { TrackingService } from './tracking.service';
import { TrackingController } from './tracking.controller';

@Module({
  imports: [PermissionsModule],
  controllers: [WashQueueController, TrackingController],
  providers: [
    WashQueueService,
    WashQueueRepository,
    TrackingService,
    BranchReferenceValidator,
    // Pluggable "car ready" channel (G9). Swap useClass for a real provider
    // (SMS/WhatsApp/push) once chosen; see the WASH-QUEUE section in STATUS.md.
    { provide: CAR_READY_NOTIFIER, useClass: WebPushCarReadyNotifier },
  ],
})
export class WashQueueModule {}
