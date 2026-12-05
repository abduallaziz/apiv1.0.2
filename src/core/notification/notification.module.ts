import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { NotificationService } from './notification.service';
import { NotificationProcessor } from './processors/notification.processor';
import { EmailChannel } from './channels/email.channel';
import { InAppChannel } from './channels/inapp.channel';
import { ChannelRegistry } from './channel-registry.service';
import { NotificationsRepository } from './repositories/notifications.repository';
import { NOTIFICATION_QUEUE } from './notification.constants';
import { WebPushSender } from './channels/web-push.sender';
import { NotifyRepository } from './orchestrator/notify.repository';
import {
  NOTIFY_DB,
  NOTIFY_BATCH_DB,
  CHANNEL_ADAPTERS,
  RECIPIENT_AUTHORIZER,
} from './orchestrator/notify.types';
import { PermissionEngineAuthorizer } from './orchestrator/recipient-authorizer';
import {
  InAppChannelAdapter,
  WebPushChannelAdapter,
  WhatsAppChannelAdapter,
} from './orchestrator/channel-adapters';
import { NotificationOrchestrator } from './orchestrator/notification-orchestrator.service';
import { NotifyingCarReadyNotifier } from './orchestrator/notifying-car-ready.notifier';
import { NotificationBatchDispatcher } from './orchestrator/notification-batch-dispatcher.service';

@Module({
  imports: [
    BullModule.registerQueue({
      name: NOTIFICATION_QUEUE,
    }),
  ],
  providers: [
    ChannelRegistry,
    NotificationService,
    NotificationProcessor,
    EmailChannel,
    InAppChannel,
    NotificationsRepository,
    // unified multi-channel notifications (OFF unless NOTIFY_ORCHESTRATOR_ENABLED=true)
    WebPushSender,
    NotifyRepository,
    { provide: NOTIFY_DB, useExisting: NotifyRepository },
    // P2 batch in-app path (OFF unless NOTIFY_BATCH_DISPATCH_ENABLED=true)
    { provide: NOTIFY_BATCH_DB, useExisting: NotifyRepository },
    NotificationBatchDispatcher,
    { provide: RECIPIENT_AUTHORIZER, useClass: PermissionEngineAuthorizer },
    WhatsAppChannelAdapter,
    WebPushChannelAdapter,
    InAppChannelAdapter,
    {
      provide: CHANNEL_ADAPTERS,
      useFactory: (
        wa: WhatsAppChannelAdapter,
        push: WebPushChannelAdapter,
        inApp: InAppChannelAdapter,
      ) => [wa, push, inApp],
      inject: [
        WhatsAppChannelAdapter,
        WebPushChannelAdapter,
        InAppChannelAdapter,
      ],
    },
    NotificationOrchestrator,
    NotifyingCarReadyNotifier,
  ],
  exports: [
    NotificationService,
    NotificationsRepository,
    WebPushSender,
    NotificationOrchestrator,
    NotifyingCarReadyNotifier,
  ],
})
export class NotificationModule {}
