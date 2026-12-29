import { Injectable, Logger } from '@nestjs/common';
import { EventPublisher, OutboxStore } from './ports.js';

export const BATCH_SIZE = 100;

/**
 * Moves events from the outbox to the broker, at least once: a crash between
 * publishing and marking repeats the event, and consumers deduplicate by id.
 */
@Injectable()
export class OutboxRelay {
  private readonly logger = new Logger(OutboxRelay.name);

  constructor(
    private readonly outbox: OutboxStore,
    private readonly publisher: EventPublisher,
  ) {}

  /**
   * Publishes one batch. Failed events stay pending for the next one.
   * Returns true when there may be more events ready to publish.
   */
  // shortcut: several API replicas would publish the same batch (harmless but wasteful),
  // claim rows with FOR UPDATE SKIP LOCKED when scaling out.
  async publishBatch(): Promise<boolean> {
    const events = await this.outbox.findPending(BATCH_SIZE);
    if (events.length === 0) return false;

    const results = await Promise.allSettled(events.map((event) => this.publisher.publish(event)));
    const published = events.filter((_, index) => results[index]?.status === 'fulfilled');
    if (published.length > 0) {
      await this.outbox.markPublished(published.map((event) => event.id));
    }

    const failure = results.find((result) => result.status === 'rejected');
    if (failure) {
      const failed = events.length - published.length;
      this.logger.warn(`${failed} events stay pending. First failure: ${failure.reason}`);
      return false;
    }
    return events.length === BATCH_SIZE;
  }
}
