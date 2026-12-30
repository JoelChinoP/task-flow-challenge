import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { OutboxStore, type PendingEvent } from '../application/ports.js';

@Injectable()
export class PrismaOutboxStore extends OutboxStore {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  findPending(limit: number): Promise<PendingEvent[]> {
    return this.prisma.outboxEvent.findMany({
      where: { publishedAt: null },
      orderBy: { sequence: 'asc' },
      take: limit,
      select: { id: true, routingKey: true, payload: true, traceId: true },
    });
  }

  async markPublished(ids: string[]): Promise<void> {
    await this.prisma.outboxEvent.updateMany({
      where: { id: { in: ids } },
      data: { publishedAt: new Date() },
    });
  }

  async deletePublishedBefore(date: Date): Promise<void> {
    await this.prisma.outboxEvent.deleteMany({ where: { publishedAt: { lt: date } } });
  }
}
