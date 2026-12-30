import { BATCH_SIZE, OutboxRelay } from './outbox-relay.js';
import { EventPublisher, OutboxStore, type PendingEvent } from './ports.js';

class InMemoryOutbox extends OutboxStore {
  constructor(public pending: PendingEvent[]) {
    super();
  }
  async findPending(limit: number): Promise<PendingEvent[]> {
    return this.pending.slice(0, limit);
  }
  async markPublished(ids: string[]): Promise<void> {
    this.pending = this.pending.filter(({ id }) => !ids.includes(id));
  }
  async deletePublishedBefore(): Promise<void> {}
}

class FakePublisher extends EventPublisher {
  readonly sent: string[] = [];
  readonly failing = new Set<string>();

  async publish({ id }: PendingEvent): Promise<void> {
    if (this.failing.has(id)) throw new Error('broker failure');
    this.sent.push(id);
  }
}

const events = (count: number): PendingEvent[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `event-${index}`,
    routingKey: 'task.created',
    payload: new Uint8Array(),
    traceId: null,
  }));

describe('OutboxRelay', () => {
  it('publishes in order and marks what was published', async () => {
    const outbox = new InMemoryOutbox(events(3));
    const publisher = new FakePublisher();

    await expect(new OutboxRelay(outbox, publisher).publishBatch()).resolves.toBe(false);

    expect(publisher.sent).toEqual(['event-0', 'event-1', 'event-2']);
    expect(outbox.pending).toEqual([]);
  });

  it('keeps a failed event pending and retries it in the next batch', async () => {
    const outbox = new InMemoryOutbox(events(3));
    const publisher = new FakePublisher();
    const relay = new OutboxRelay(outbox, publisher);

    publisher.failing.add('event-1');
    await relay.publishBatch();
    expect(outbox.pending.map(({ id }) => id)).toEqual(['event-1']);

    publisher.failing.clear();
    await relay.publishBatch();
    expect(outbox.pending).toEqual([]);
  });

  it('asks to continue only after a full batch without failures', async () => {
    const outbox = new InMemoryOutbox(events(BATCH_SIZE + 1));
    const relay = new OutboxRelay(outbox, new FakePublisher());

    await expect(relay.publishBatch()).resolves.toBe(true);
    await expect(relay.publishBatch()).resolves.toBe(false);
    expect(outbox.pending).toEqual([]);
  });
});
