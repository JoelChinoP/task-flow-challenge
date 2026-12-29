import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import type { Prisma, Task as TaskRow } from '../../generated/prisma/client.js';
import { TaskRepository } from '../application/task.repository.js';
import {
  type NewTask,
  Task,
  type TaskChange,
  type TaskEvent,
  type TaskStatus,
} from '../domain/task.js';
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
      where: { ownerId, status, deletedAt: null },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return rows.map(toTask);
  }

  insert(newTask: NewTask): Promise<Task> {
    return this.prisma.$transaction(async (tx) => {
      const task = toTask(
        await tx.task.create({ data: { ...newTask, dueDate: toDate(newTask.dueDate) } }),
      );
      await storeEvent(tx, task.createdEvent());
      return task;
    });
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

      const { id: _id, ownerId: _ownerId, createdAt: _createdAt, ...data } = change.task.props;
      await tx.task.update({
        where: { id, ownerId },
        data: { ...data, dueDate: toDate(data.dueDate) },
      });
      if (change.event) await storeEvent(tx, change.event);
      return change.task;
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
  const row = await tx.task.findUnique({ where: { id, ownerId, deletedAt: null } });
  return row && toTask(row);
}

/** Prisma represents a DATE as midnight UTC. */
function toTask(row: TaskRow): Task {
  return Task.restore({ ...row, dueDate: row.dueDate?.toISOString().slice(0, 10) ?? null });
}

function toDate(day: string | null): Date | null {
  return day === null ? null : new Date(day);
}

/** The id is requested first because it is also part of the encoded payload. */
async function storeEvent(tx: Prisma.TransactionClient, event: TaskEvent): Promise<void> {
  const [row] = await tx.$queryRaw<[{ id: string }]>`SELECT uuidv7() AS id`;
  await tx.outboxEvent.create({ data: toOutboxRow(row.id, event) });
}
