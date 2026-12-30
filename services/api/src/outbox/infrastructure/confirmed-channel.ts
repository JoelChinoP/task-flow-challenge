import type { ConfirmChannel, Message } from 'amqplib';
import type { PendingEvent } from '../application/ports.js';

const EXCHANGE = 'taskflow.events';

/** Publishes on a confirm channel, treating an unroutable message as a failure. */
export class ConfirmedChannel {
  private readonly returnedIds = new Set<string>();

  constructor(private readonly channel: ConfirmChannel) {
    channel.on('return', ({ properties }: Message) => {
      this.returnedIds.add(properties.messageId);
    });
  }

  publish({ id, routingKey, payload, traceId }: PendingEvent): Promise<void> {
    return new Promise((resolve, reject) => {
      this.channel.publish(
        EXCHANGE,
        routingKey,
        Buffer.from(payload),
        {
          persistent: true,
          mandatory: true,
          messageId: id,
          contentType: 'application/x-protobuf',
          type: routingKey,
          ...(traceId && { correlationId: traceId }),
        },
        (error: Error | null) => {
          // RabbitMQ also acks unroutable messages, but always returns them first.
          const returned = this.returnedIds.delete(id);
          if (error) reject(error);
          else if (returned) reject(new Error(`No queue is bound for ${routingKey}`));
          else resolve();
        },
      );
    });
  }

  close(): Promise<void> {
    return this.channel.close();
  }
}
