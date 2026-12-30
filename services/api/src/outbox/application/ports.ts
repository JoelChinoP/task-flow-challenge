export interface PendingEvent {
  id: string;
  routingKey: string;
  payload: Uint8Array;
  /** Request that caused the event. */
  traceId: string | null;
}

export abstract class OutboxStore {
  /** Oldest first. */
  abstract findPending(limit: number): Promise<PendingEvent[]>;
  abstract markPublished(ids: string[]): Promise<void>;
  abstract deletePublishedBefore(date: Date): Promise<void>;
}

export abstract class EventPublisher {
  /** Resolves only once the broker has routed the event and taken responsibility for it. */
  abstract publish(event: PendingEvent): Promise<void>;
}
