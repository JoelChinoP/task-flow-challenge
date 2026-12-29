import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { TaskRepository } from '../application/task.repository.js';
import { Task, type TaskChange, type TaskEvent, type TaskStatus } from '../domain/task.js';
import { toOutboxRow } from './task-event.mapper.js';

@Injectable()
export class PrismaTaskRepository extends TaskRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  // shortcut: returns every task of the owner, add cursor pagination to the contract
  // when users keep more than a few hundred.
  async list(ownerId: string, status?: TaskStatus): Promise<Task[]> {
    const rows = await this.prisma.task.findMany({
      where: { ownerId, status },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return rows.map((row) => Task.restore(row));
  }

  async insert({ task, event }: TaskChange): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.task.create({ data: task.props }),
      this.prisma.outboxEvent.create({ data: toOutboxRow(event) }),
    ]);
  }

  update(
    id: string,
    ownerId: string,
    transition: (task: Task) => TaskChange | null,
  ): Promise<Task | null> {
    return this.prisma.$transaction(async (tx) => {
      const current = await lockTask(tx, id, ownerId);
      if (!current) return null;
      const change = transition(current);
      if (!change) return current;

      const { title, status, version, updatedAt, completedAt } = change.task.props;
      await tx.task.update({
        where: { id, ownerId },
        data: { title, status, version, updatedAt, completedAt },
      });
      await tx.outboxEvent.create({ data: toOutboxRow(change.event) });
      return change.task;
    });
  }

  delete(id: string, ownerId: string, transition: (task: Task) => TaskEvent): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const current = await lockTask(tx, id, ownerId);
      if (!current) return false;
      await tx.task.delete({ where: { id, ownerId } });
      await tx.outboxEvent.create({ data: toOutboxRow(transition(current)) });
      return true;
    });
  }
}

/**
 * The row lock makes concurrent changes wait and then see the latest version, so
 * none is lost or duplicated. Prisma has no FOR UPDATE, hence the raw query.
 */
async function lockTask(
  tx: Prisma.TransactionClient,
  id: string,
  ownerId: string,
): Promise<Task | null> {
  await tx.$queryRaw`
    SELECT 1 FROM tasks WHERE id = ${id}::uuid AND owner_id = ${ownerId}::uuid FOR UPDATE`;
  const row = await tx.task.findUnique({ where: { id, ownerId } });
  return row && Task.restore(row);
}
