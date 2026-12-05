import { Injectable } from '@nestjs/common';
import type {
  CarReadyNotifier,
  CarReadyPayload,
} from '../../wash-queue/car-ready-notifier';
import { MessagingRepository } from './messaging.repository';
import { WhatsAppEventsService } from './whatsapp-events.service';

/**
 * WhatsApp implementation of the wash-queue CarReadyNotifier contract (G9). NOT bound yet: binding means
 * changing CAR_READY_NOTIFIER in WashQueueModule (another session's file) — awaiting the owner's approval.
 * Returns false: the message is only QUEUED here (not delivered), so ready_notified_at must not be stamped.
 */
@Injectable()
export class WhatsAppCarReadyNotifier implements CarReadyNotifier {
  constructor(
    private readonly events: WhatsAppEventsService,
    private readonly repo: MessagingRepository,
  ) {}

  async notify(p: CarReadyPayload): Promise<boolean> {
    if (!p.customerId) return false;
    const none = (): null => null;
    const c: { phone: string | null } | null = await this.repo
      .customerPhone(p.tenantId, p.customerId)
      .catch(none);
    const t: { name: string } | null = await this.repo
      .tenantName(p.tenantId)
      .catch(none);
    if (!c?.phone) return false;
    await this.events.emit({
      tenantId: p.tenantId,
      branchId: p.branchId,
      activity: 'car_wash',
      eventKey: 'car_ready',
      entity: 'wash_job',
      entityId: p.jobId,
      occurrenceRef: 'ready', // one "car ready" per wash job
      phone: c.phone,
      vars: { business: t?.name ?? '', plate: p.plate },
    });
    return false;
  }
}
