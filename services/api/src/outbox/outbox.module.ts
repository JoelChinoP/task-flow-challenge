import { Module } from '@nestjs/common';
import { OutboxRelay } from './application/outbox-relay.js';
import { EventPublisher, OutboxStore } from './application/ports.js';
import { AmqpEventPublisher } from './infrastructure/amqp-event.publisher.js';
import { OutboxPoller } from './infrastructure/outbox-poller.js';
import { PrismaOutboxStore } from './infrastructure/prisma-outbox.store.js';

@Module({
  providers: [
    OutboxRelay,
    OutboxPoller,
    { provide: OutboxStore, useClass: PrismaOutboxStore },
    { provide: EventPublisher, useClass: AmqpEventPublisher },
  ],
})
export class OutboxModule {}
