import { Inject, Injectable } from '@nestjs/common';
import { ChannelRegistry } from '../channel-registry.service';
import { CAR_READY_PUSH, WebPushSender } from '../channels/web-push.sender';
import {
  ChannelAdapter,
  ChannelResult,
  DispatchRow,
  NOTIFY_DB,
  type NotifyDb,
  RECIPIENT_AUTHORIZER,
  type RecipientAuthorizer,
} from './notify.types';

/** WhatsApp: hand the dispatch to the phase B/C engine (consent, money, retries, unknown stay there). */
@Injectable()
export class WhatsAppChannelAdapter implements ChannelAdapter {
  readonly channel = 'whatsapp';
  constructor(@Inject(NOTIFY_DB) private readonly db: NotifyDb) {}

  async dispatch(d: DispatchRow): Promise<ChannelResult> {
    const r = await this.db.waHandoff(d.id);
    if (r.status === 'handed_off') return { status: 'handed_off', ref: r.ref };
    return { status: 'handed_off' }; // skipped / expired / duplicate are recorded by the hand-off itself
  }
}

/** Web Push to the customer's tracking-page subscribers (never staff). One delivery row per subscription. */
@Injectable()
export class WebPushChannelAdapter implements ChannelAdapter {
  readonly channel = 'web_push';
  constructor(
    @Inject(NOTIFY_DB) private readonly db: NotifyDb,
    private readonly sender: WebPushSender,
  ) {}

  static message(eventType: string): { payload: object; ttl: number } | null {
    if (eventType === 'notify.wash.car_ready') return CAR_READY_PUSH;
    return null;
  }

  async dispatch(d: DispatchRow): Promise<ChannelResult> {
    if (!this.sender.enabled)
      return { status: 'skipped', reason: 'web_push_not_configured' };
    const msg = WebPushChannelAdapter.message(d.event_type);
    if (!msg) return { status: 'skipped', reason: 'no_push_message' };
    if (d.payload.entity !== 'wash_job')
      return { status: 'skipped', reason: 'no_push_target' };
    const jobId = d.payload.entity_id;
    if (typeof jobId !== 'string')
      return { status: 'skipped', reason: 'no_push_target' };
    const subs = await this.db.pushTargets(d.tenant_id, jobId);
    let failed = 0;
    for (const s of subs) {
      if (!(await this.db.pushBegin(d.id, s.id))) continue; // already sent / gone / unknown: never again
      const r = await this.sender.send(s, msg.payload, msg.ttl);
      await this.db.pushFinish(
        d.id,
        s.id,
        r.status,
        r.status === 'failed' ? r.error : null,
      );
      if (r.status === 'failed') failed += 1;
    }
    return failed
      ? { status: 'retry', error: `${failed} subscription(s) failed` }
      : { status: 'sent' };
  }
}

const IN_APP_TEXT: Record<
  string,
  { ar: [string, string]; en: [string, string] }
> = {
  'notify.booking.reservation_created': {
    ar: ['حجز جديد', 'تم إنشاء حجز جديد بتاريخ {time}'],
    en: ['New booking', 'A new booking was created for {time}'],
  },
};

/**
 * The in-app notification of a dispatch (same row for the single path and the batch path), or null when the
 * event has no in-app text.
 */
export function inAppMessage(
  d: DispatchRow,
  userId: string,
): {
  to: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
} | null {
  const text = IN_APP_TEXT[d.event_type];
  if (!text) return null;
  const vars = (d.payload.vars ?? {}) as Record<string, string>;
  const fill = (s: string) =>
    s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));
  return {
    to: userId,
    title: fill(text.ar[0]),
    body: fill(text.ar[1]),
    data: {
      tenantId: d.tenant_id,
      type: d.event_type,
      dispatch_key: d.dispatch_key,
      branch_id: d.branch_id,
      entity: d.payload.entity,
      entity_id: d.payload.entity_id,
      en: { title: fill(text.en[0]), body: fill(text.en[1]) },
    },
  };
}

/** In-App for staff: reuses the existing core InAppChannel (notifications table / GET /notifications). */
@Injectable()
export class InAppChannelAdapter implements ChannelAdapter {
  readonly channel = 'in_app';
  constructor(
    @Inject(NOTIFY_DB) private readonly db: NotifyDb,
    private readonly registry: ChannelRegistry,
    @Inject(RECIPIENT_AUTHORIZER)
    private readonly authorizer: RecipientAuthorizer,
  ) {}

  async dispatch(d: DispatchRow): Promise<ChannelResult> {
    if (d.audience !== 'staff' || !d.recipient_key.startsWith('user:'))
      return { status: 'skipped', reason: 'in_app_is_staff_only' };
    const userId = d.recipient_key.slice(5);
    // fast path; the UNIQUE index on notifications is the real guarantee
    if (await this.db.inappExists(d.tenant_id, d.dispatch_key))
      return { status: 'sent' };
    // recipient re-checked NOW (membership, status, branch, effective permission) — not only at fan-out
    const m = await this.db.memberState(d.tenant_id, userId, d.branch_id);
    if (!m.member || !m.active)
      return { status: 'skipped', reason: 'not_an_active_member' };
    if (!m.in_branch)
      return { status: 'skipped', reason: 'outside_branch_scope' };
    const permission = d.payload.required_permission;
    if (typeof permission !== 'string')
      return { status: 'skipped', reason: 'no_permission_rule' };
    const allowed = await this.authorizer.can(
      {
        id: userId,
        role: m.role ?? '',
        roles: m.roles ?? [],
        tenantId: d.tenant_id,
      },
      permission,
    );
    if (!allowed) return { status: 'skipped', reason: 'no_permission' };
    const msg = inAppMessage(d, userId);
    if (!msg) return { status: 'skipped', reason: 'no_in_app_text' };
    try {
      await this.registry.get('in_app').send(msg);
    } catch (e) {
      // the row already exists (concurrent worker / crash after insert): the unique index decided — sent once
      if ((e as { code?: string }).code === '23505') return { status: 'sent' };
      throw e;
    }
    return { status: 'sent' };
  }
}
