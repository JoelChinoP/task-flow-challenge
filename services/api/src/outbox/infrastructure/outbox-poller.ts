import { setTimeout as sleep } from 'node:timers/promises';
import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { OutboxRelay } from '../application/outbox-relay.js';
import { OutboxStore } from '../application/ports.js';

const POLL_INTERVAL_MS = 1_000;
const PURGE_INTERVAL_MS = 60 * 60 * 1_000;
const RETENTION_MS = 7 * 24 * 60 * 60 * 1_000;

/** Drives the relay. A single loop, so batches can never overlap. */
@Injectable()
export class OutboxPoller implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(OutboxPoller.name);
  private readonly stopping = new AbortController();
  private loop: Promise<void> = Promise.resolve();
  private nextPurgeAt = 0;

  constructor(
    private readonly relay: OutboxRelay,
    private readonly outbox: OutboxStore,
  ) {}

  onApplicationBootstrap(): void {
    this.loop = this.run(this.stopping.signal);
  }

  /** Lets the current batch finish while the broker and the database are still open. */
  async onModuleDestroy(): Promise<void> {
    this.stopping.abort();
    await this.loop;
  }

  private async run(signal: AbortSignal): Promise<void> {
    while (!signal.aborted) {
      let hasMore = false;
      try {
        hasMore = await this.relay.publishBatch();
        await this.purgeWhenDue();
      } catch (error) {
        this.logger.error(`Outbox run failed: ${error instanceof Error ? error.message : error}`);
      }
      // The only possible rejection is the abort, which ends the loop.
      if (!hasMore) await sleep(POLL_INTERVAL_MS, undefined, { signal }).catch(() => {});
    }
  }

  private async purgeWhenDue(): Promise<void> {
    const now = Date.now();
    if (now < this.nextPurgeAt) return;
    await this.outbox.deletePublishedBefore(new Date(now - RETENTION_MS));
    this.nextPurgeAt = now + PURGE_INTERVAL_MS;
  }
}
