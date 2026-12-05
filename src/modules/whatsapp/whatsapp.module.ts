import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { PermissionsModule } from '../../core/permissions/permissions.module';
import { CoreAuthModule } from '../../core/auth/auth.module';
import { WhatsAppController } from './whatsapp.controller';
import { WhatsAppAdminController } from './whatsapp-admin.controller';
import { WhatsAppBillingService } from './whatsapp-billing.service';
import { WaWalletRepository } from './wa-wallet.repository';
import { MockPaymentProvider } from './mock-payment.provider';
import { WaIntegrityScheduler } from './wa-integrity.scheduler';
import { MessagingRepository } from './messaging/messaging.repository';
import { MessagingService } from './messaging/messaging.service';
import {
  MessagingAdminController,
  MessagingController,
  WaWebhookController,
} from './messaging/messaging.controller';
import { SendWorkerService } from './messaging/send-worker.service';
import {
  WaDispatchScheduler,
  WaSendProcessor,
  WA_SEND_QUEUE,
} from './messaging/send.processor';
import { WhatsAppEventsService } from './messaging/whatsapp-events.service';
import { WhatsAppCarReadyNotifier } from './messaging/whatsapp-car-ready.notifier';
import {
  FakeWhatsAppProvider,
  WHATSAPP_PROVIDER,
  WhatsAppProvider,
} from './messaging/whatsapp-provider';

/** Outside dev/test there is NO provider in phase C: every send is refused (never a real message). */
const disabledProvider: WhatsAppProvider = {
  name: 'meta',
  sendTemplate: () =>
    Promise.resolve({
      outcome: 'permanent',
      error: 'whatsapp_provider_disabled',
    }),
};

/** WhatsApp: phase B (financial engine) + phase C (messaging engine, fake provider only). */
@Module({
  imports: [
    PermissionsModule,
    CoreAuthModule,
    BullModule.registerQueue({ name: WA_SEND_QUEUE }),
  ],
  controllers: [
    WhatsAppController,
    WhatsAppAdminController,
    MessagingController,
    MessagingAdminController,
    WaWebhookController,
  ],
  providers: [
    WhatsAppBillingService,
    WaWalletRepository,
    MockPaymentProvider,
    WaIntegrityScheduler,
    MessagingRepository,
    MessagingService,
    SendWorkerService,
    WaSendProcessor,
    WaDispatchScheduler,
    WhatsAppEventsService,
    WhatsAppCarReadyNotifier,
    {
      provide: WHATSAPP_PROVIDER,
      useFactory: (): WhatsAppProvider => {
        try {
          FakeWhatsAppProvider.assertAllowed();
          return new FakeWhatsAppProvider();
        } catch {
          return disabledProvider;
        }
      },
    },
  ],
  exports: [
    WhatsAppBillingService,
    WhatsAppEventsService,
    WhatsAppCarReadyNotifier,
  ],
})
export class WhatsAppModule {}
