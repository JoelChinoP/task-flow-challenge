import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { type TaskPage, type TaskQuery, TaskRepository } from '../application/task.repository.js';
import { type NewTask, Task, type TaskChange, type TaskEvent } from '../domain/task.js';
import { currentTraceId } from '../../shared/trace.js';
import { toOutboxRow } from './task-event.mapper.js';

@Injectable()
export class PrismaTaskRepository extends TaskRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(ownerId: string, query: TaskQuery, now: Date): Promise<TaskPage> {
    const { sort, pageSize } = query;
    const where = matching(ownerId, query, now);
    const [total, [counts]] = await Promise.all([
      this.prisma.task.count({ where }),
      this.prisma.$queryRaw<[TaskPage['counts']]>`
        SELECT count(*)::int AS "all",
               count(*) FILTER (WHERE status = 'PENDING')::int AS pending,
               count(*) FILTER (WHERE status = 'PENDING' AND due_at < ${now})::int AS overdue,
               count(*) FILTER (WHERE status = 'COMPLETED')::int AS completed
        FROM tasks WHERE owner_id = ${ownerId}::uuid AND deleted_at IS NULL`,
    ]);
    const page = Math.min(query.page, Math.max(1, Math.ceil(total / pageSize)));
    const rows = await this.prisma.task.findMany({
      where,
      orderBy:
        sort === 'due'
          ? [{ dueAt: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }]
          : [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    });
    return { items: rows.map((row) => Task.restore(row)), page, total, counts };
  }

  insert(newTask: NewTask): Promise<Task> {
    return this.prisma.$transaction(async (tx) => {
      const task = Task.restore(await tx.task.create({ data: newTask }));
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
        data,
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
  return row && Task.restore(row);
}

function matching(
  ownerId: string,
  { status, overdue, search }: TaskQuery,
  now: Date,
): Prisma.TaskWhereInput {
  const filters: Prisma.TaskWhereInput[] = [{ ownerId, deletedAt: null }];
  if (status) filters.push({ status });
  if (overdue) filters.push({ status: 'PENDING', dueAt: { lt: now } });
  if (search) {
    // Prisma leaves the wildcards of LIKE as they are, and here they are plain text.
    const contains = search.replace(/[\\%_]/g, '\\$&');
    filters.push({
      OR: [
        { title: { contains, mode: 'insensitive' } },
        { description: { contains, mode: 'insensitive' } },
      ],
    });
  }
  return { AND: filters };
}

/** The id is requested first because it is also part of the encoded payload. */
async function storeEvent(tx: Prisma.TransactionClient, event: TaskEvent): Promise<void> {
  const [row] = await tx.$queryRaw<[{ id: string }]>`SELECT uuidv7() AS id`;
  await tx.outboxEvent.create({
    data: { ...toOutboxRow(row.id, event), traceId: currentTraceId() ?? null },
  });
}
