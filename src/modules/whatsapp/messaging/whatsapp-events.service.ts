import { Injectable, Logger } from '@nestjs/common';
import { MessagingRepository } from './messaging.repository';

export interface OperationalEvent {
  tenantId: string;
  branchId: string | null;
  activity: string | null;
  eventKey: string;
  entity: string;
  entityId: string | null;
  /** stable id of THIS occurrence in its source (event row id, state-transition id ...) — never a timestamp of "now" */
  occurrenceRef: string;
  phone: string | null;
  vars: Record<string, unknown>;
  language?: 'ar' | 'en';
}

/**
 * WhatsAppEvents — the only entry point for operational systems. Call it AFTER the operation committed.
 * It never throws: a WhatsApp problem can never fail a sale, a booking, a waitlist call or a status change.
 * (The booking engine reaches the same SQL function through its booking_events trigger.)
 */
@Injectable()
export class WhatsAppEventsService {
  private readonly logger = new Logger(WhatsAppEventsService.name);

  constructor(private readonly repo: MessagingRepository) {}

  async emit(e: OperationalEvent): Promise<{
    created: boolean;
    id?: string;
    duplicate?: boolean;
    skipped?: string;
  } | null> {
    try {
      return await this.repo.createMessage(e);
    } catch (err) {
      this.logger.warn(
        `whatsapp event ${e.eventKey} skipped: ${(err as Error).message}`,
      );
      return null;
    }
  }
}
