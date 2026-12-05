import type { DomainEventOutboxRow } from './outbox.repository';

export type OutboxConsumer = (event: DomainEventOutboxRow) => Promise<void>;

/**
 * Consumers of outbox events by event-type prefix (the extension point OutboxProcessor.relay() was left for).
 * Module-level registry so core modules can register without a module-import cycle.
 */
export class OutboxConsumerRegistry {
  private readonly consumers = new Map<string, OutboxConsumer>();

  register(prefix: string, consumer: OutboxConsumer): void {
    this.consumers.set(prefix, consumer);
  }

  find(eventType: string): OutboxConsumer | undefined {
    for (const [prefix, c] of this.consumers)
      if (eventType.startsWith(prefix)) return c;
    return undefined;
  }
}

export const outboxConsumers = new OutboxConsumerRegistry();
