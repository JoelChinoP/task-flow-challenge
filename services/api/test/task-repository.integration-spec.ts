import { randomUUID } from 'node:crypto';
import type { AppConfig } from '../src/config/app-config.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { Task } from '../src/tasks/domain/task.js';
import { PrismaTaskRepository } from '../src/tasks/infrastructure/prisma-task.repository.js';

const databaseUrl = process.env['TEST_DATABASE_URL'];

/** Needs a migrated database: DATABASE_URL=$TEST_DATABASE_URL prisma migrate deploy */
(databaseUrl ? describe : describe.skip)('PrismaTaskRepository', () => {
  const ownerId = randomUUID();
  const now = new Date();
  let prisma: PrismaService;
  let repository: PrismaTaskRepository;

  beforeAll(async () => {
    prisma = new PrismaService({ databaseUrl } as AppConfig);
    repository = new PrismaTaskRepository(prisma);
    await prisma.user.create({
      data: { id: ownerId, email: `${ownerId}@test.local`, passwordHash: '-', createdAt: now },
    });
  });

  afterAll(async () => {
    await prisma.user.delete({ where: { id: ownerId } });
    await prisma.$disconnect();
  });

  it('rolls back the task change when its event cannot be stored', async () => {
    const created = Task.create(ownerId, 'Atomic', now);
    await repository.insert(created);
    const { id } = created.task.props;
    // Reusing the id of a stored event breaks the unique index of the outbox.
    const duplicated = created.event.id;

    const other = Task.create(ownerId, 'Never stored', now);
    await expect(
      repository.insert({ ...other, event: { ...other.event, id: duplicated } }),
    ).rejects.toThrow();
    await expect(
      repository.update(id, ownerId, (task) => {
        const change = task.changeStatus('COMPLETED', now)!;
        return { ...change, event: { ...change.event, id: duplicated } };
      }),
    ).rejects.toThrow();

    const tasks = await repository.list(ownerId);
    expect(tasks.map(({ props }) => props)).toMatchObject([{ id, status: 'PENDING', version: 1 }]);
  });

  it('hides a deleted task but keeps its row', async () => {
    const { task, event } = Task.create(ownerId, 'Deleted', now);
    await repository.insert({ task, event });
    const { id } = task.props;
    await repository.update(id, ownerId, (current) => current.delete(now));

    const listed = await repository.list(ownerId);
    expect(listed.map(({ props }) => props.id)).not.toContain(id);
    await expect(repository.update(id, ownerId, (current) => current.delete(now))).resolves.toBe(
      null,
    );
    await expect(prisma.task.findUniqueOrThrow({ where: { id } })).resolves.toMatchObject({
      version: 2,
      deletedAt: now,
    });
  });

  it('gives every concurrent change its own version and event', async () => {
    const { task, event } = Task.create(ownerId, 'Contended', now);
    await repository.insert({ task, event });
    const { id } = task.props;

    const eventIds: string[] = [];
    await Promise.all(
      Array.from({ length: 20 }, () =>
        repository.update(id, ownerId, (current) => {
          const next = current.props.status === 'PENDING' ? 'COMPLETED' : 'PENDING';
          const change = current.changeStatus(next, now)!;
          eventIds.push(change.event.id);
          return change;
        }),
      ),
    );

    const stored = await prisma.task.findUniqueOrThrow({ where: { id } });
    expect(stored.version).toBe(21);
    await expect(prisma.outboxEvent.count({ where: { id: { in: eventIds } } })).resolves.toBe(20);
  });
});
