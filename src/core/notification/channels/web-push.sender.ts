import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import * as webpush from 'web-push';

/**
 * Core Web Push sender (moved, behaviour unchanged, from the wash "car ready" notifier so every activity can use
 * it). Self-hosted VAPID: needs VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY (+ VAPID_SUBJECT); without them it is
 * disabled and sends nothing. It only TALKS to the push service — recipients, dedupe and the sent stamp are
 * handled by the caller (notification dispatch + notification_push_deliveries).
 */
export interface PushSubscriptionTarget {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}
export type PushSendResult =
  | { status: 'sent' }
  | { status: 'gone' }
  | { status: 'failed'; error: string };
export type WebPushTransport = (
  sub: { endpoint: string; keys: { p256dh: string; auth: string } },
  payload: string,
  options: { TTL: number },
) => Promise<unknown>;
export const WEB_PUSH_TRANSPORT = Symbol('WEB_PUSH_TRANSPORT');

/** the exact "car ready" message of the current wash notifier (title, body, 7 long vibrations, TTL 600 s) */
export const CAR_READY_PUSH = {
  payload: {
    title: 'سيارتك جاهزة / Your car is ready',
    body: 'تفضّل لاستلامها / Come and pick it up',
    vibrate: Array.from({ length: 7 }, () => [600, 200]).flat(),
  },
  ttl: 600,
} as const;

@Injectable()
export class WebPushSender {
  private readonly logger = new Logger(WebPushSender.name);
  readonly enabled: boolean;
  private readonly transport: WebPushTransport;

  constructor(
    @Optional() @Inject(WEB_PUSH_TRANSPORT) transport?: WebPushTransport,
  ) {
    if (transport) {
      this.transport = transport; // tests / alternative transports
      this.enabled = true;
      return;
    }
    const pub = process.env.VAPID_PUBLIC_KEY;
    const priv = process.env.VAPID_PRIVATE_KEY;
    this.enabled = !!pub && !!priv;
    if (pub && priv)
      webpush.setVapidDetails(
        process.env.VAPID_SUBJECT ?? 'mailto:admin@localhost',
        pub,
        priv,
      );
    this.transport = (sub, payload, options) =>
      webpush.sendNotification(sub, payload, options);
  }

  async send(
    target: PushSubscriptionTarget,
    payload: object,
    ttl: number,
  ): Promise<PushSendResult> {
    try {
      await this.transport(
        {
          endpoint: target.endpoint,
          keys: { p256dh: target.p256dh, auth: target.auth },
        },
        JSON.stringify(payload),
        { TTL: ttl },
      );
      return { status: 'sent' };
    } catch (err) {
      // 404 / 410: the browser dropped the subscription, do not retry it (same rule as before)
      const code = (err as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) return { status: 'gone' };
      this.logger.warn(
        `Web Push failed for subscription ${target.id}: ${(err as Error).message}`,
      );
      return { status: 'failed', error: (err as Error).message };
    }
  }
}
