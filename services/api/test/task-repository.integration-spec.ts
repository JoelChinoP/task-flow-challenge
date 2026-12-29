import type { AppConfig } from '../src/config/app-config.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { Task } from '../src/tasks/domain/task.js';
import { PrismaTaskRepository } from '../src/tasks/infrastructure/prisma-task.repository.js';

const details = (title: string) => ({ title, description: null, dueDate: null });
const databaseUrl = process.env['TEST_DATABASE_URL'];

/** Needs a migrated database: DATABASE_URL=$TEST_DATABASE_URL prisma migrate deploy */
(databaseUrl ? describe : describe.skip)('PrismaTaskRepository', () => {
  const now = new Date();
  let prisma: PrismaService;
  let repository: PrismaTaskRepository;
  let ownerId: string;

  beforeAll(async () => {
    prisma = new PrismaService({ databaseUrl } as AppConfig);
    repository = new PrismaTaskRepository(prisma);
    const owner = await prisma.user.create({
      data: { email: `${now.getTime()}@test.local`, passwordHash: '-', createdAt: now },
    });
    ownerId = owner.id;
  });

  afterAll(async () => {
    await prisma.user.delete({ where: { id: ownerId } });
    await prisma.$disconnect();
  });

  it('rolls back the task change when its event cannot be stored', async () => {
    const { id } = (await repository.insert(Task.create(ownerId, details('Atomic'), now))).props;

    // NOT VALID skips the stored rows, so only new events are rejected.
    await prisma.$executeRaw`
      ALTER TABLE outbox_events ADD CONSTRAINT reject_new CHECK (false) NOT VALID`;
    try {
      await expect(
        repository.insert(Task.create(ownerId, details('Never stored'), now)),
      ).rejects.toThrow('reject_new');
      await expect(
        repository.update(id, ownerId, (task) => task.change({ status: 'COMPLETED' }, now)),
      ).rejects.toThrow('reject_new');
    } finally {
      await prisma.$executeRaw`ALTER TABLE outbox_events DROP CONSTRAINT reject_new`;
    }

    const tasks = await repository.list(ownerId);
    expect(tasks.map(({ props }) => props)).toMatchObject([{ id, status: 'PENDING', version: 1 }]);
  });

  it('stores the due date as the same calendar day, and edits without an event', async () => {
    const { id } = (
      await repository.insert(
        Task.create(ownerId, { ...details('Due'), dueDate: '2027-01-31' }, now),
      )
    ).props;
    const eventsBefore = await prisma.outboxEvent.count();
    await repository.update(id, ownerId, (task) => task.change({ description: 'Notes' }, now));

    const [day] = await prisma.$queryRaw<[object]>`
      SELECT due_date::text AS due, version FROM tasks WHERE id = ${id}::uuid`;
    expect(day).toEqual({ due: '2027-01-31', version: 2 });
    const stored = (await repository.list(ownerId)).find(({ props }) => props.id === id);
    expect(stored?.props).toMatchObject({ dueDate: '2027-01-31', description: 'Notes' });
    await expect(prisma.outboxEvent.count()).resolves.toBe(eventsBefore);
  });

  it('hides a deleted task but keeps its row', async () => {
    const { id } = (await repository.insert(Task.create(ownerId, details('Deleted'), now))).props;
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
    const { id } = (await repository.insert(Task.create(ownerId, details('Contended'), now))).props;
    const eventsBefore = await prisma.outboxEvent.count();

    await Promise.all(
      Array.from({ length: 20 }, () =>
        repository.update(id, ownerId, (current) =>
          current.change(
            { status: current.props.status === 'PENDING' ? 'COMPLETED' : 'PENDING' },
            now,
          ),
        ),
      ),
    );

    const stored = await prisma.task.findUniqueOrThrow({ where: { id } });
    expect(stored.version).toBe(21);
    await expect(prisma.outboxEvent.count()).resolves.toBe(eventsBefore + 20);
  });

  it('gets every id from the database as a UUID v7', async () => {
    await repository.insert(Task.create(ownerId, details('Identified'), now));

    const versions = await prisma.$queryRaw`
      SELECT DISTINCT uuid_extract_version(id)::int AS version
      FROM (SELECT id FROM users UNION ALL SELECT id FROM tasks UNION ALL SELECT id FROM outbox_events)`;
    expect(versions).toEqual([{ version: 7 }]);
  });
});
