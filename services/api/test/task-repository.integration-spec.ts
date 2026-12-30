import type { AppConfig } from '../src/config/app-config.js';
import { PrismaService } from '../src/database/prisma.service.js';
import type { TaskQuery } from '../src/tasks/application/task.repository.js';
import { Task } from '../src/tasks/domain/task.js';
import { PrismaTaskRepository } from '../src/tasks/infrastructure/prisma-task.repository.js';
import { runWithTraceId } from '../src/shared/trace.js';

const details = (title: string) => ({ title, description: null, dueAt: null });
const minutesAfter = (date: Date, minutes: number) => new Date(date.getTime() + minutes * 60_000);
const FIRST_PAGE: TaskQuery = { overdue: false, sort: 'recent', page: 1, pageSize: 100 };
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

    const { items: tasks } = await repository.list(ownerId, FIRST_PAGE, now);
    expect(tasks.map(({ props }) => props)).toMatchObject([{ id, status: 'PENDING', version: 1 }]);
  });

  it('stores the due date as an instant, and edits without an event', async () => {
    const dueAt = new Date('2027-01-31T17:30:00-05:00');
    const { id } = (
      await repository.insert(Task.create(ownerId, { ...details('Due'), dueAt }, now))
    ).props;
    const eventsBefore = await prisma.outboxEvent.count();
    const edited = await repository.update(id, ownerId, (task) =>
      task.change({ description: 'Notes' }, now),
    );

    expect(edited?.props).toMatchObject({ dueAt, description: 'Notes', version: 2 });
    const [row] = await prisma.$queryRaw<[object]>`
      SELECT to_char(due_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI') AS due
      FROM tasks WHERE id = ${id}::uuid`;
    expect(row).toEqual({ due: '2027-01-31 22:30' });
    await expect(prisma.outboxEvent.count()).resolves.toBe(eventsBefore);
  });

  it('filters, sorts and pages the tasks of the owner', async () => {
    const [ana, bob] = await Promise.all(
      ['ana', 'bob'].map((name) =>
        prisma.user.create({
          data: { email: `${name}-${now.getTime()}@test.local`, passwordHash: '-', createdAt: now },
        }),
      ),
    );
    const add = async (owner: string, title: string, created: number, due: number | null) =>
      (
        await repository.insert(
          Task.create(
            owner,
            {
              title,
              description: `about ${title}`,
              dueAt: due === null ? null : minutesAfter(now, due),
            },
            minutesAfter(now, created),
          ),
        )
      ).props.id;
    await add(ana!.id, 'A 100% done', -5, null);
    await add(ana!.id, 'B late', -4, -1);
    const paid = await add(ana!.id, 'C late but completed', -3, -2);
    await add(ana!.id, 'D later', -2, 60);
    await add(bob!.id, 'E late, from bob', -1, -1);
    await repository.update(paid, ana!.id, (task) => task.change({ status: 'COMPLETED' }, now));

    const list = async (query: Partial<TaskQuery>) => {
      const page = await repository.list(ana!.id, { ...FIRST_PAGE, ...query }, now);
      return { ...page, items: page.items.map(({ props }) => props.title[0]).join('') };
    };
    expect(await list({})).toEqual({
      items: 'DCBA',
      page: 1,
      total: 4,
      counts: { all: 4, pending: 3, overdue: 1, completed: 1 },
    });
    expect((await list({ status: 'PENDING' })).items).toBe('DBA');
    expect((await list({ overdue: true })).items).toBe('B');
    expect((await list({ sort: 'due' })).items).toBe('CBDA');
    expect((await list({ search: 'ABOUT b' })).items).toBe('B');
    // The wildcards of LIKE are plain text.
    expect((await list({ search: '0%' })).items).toBe('A');
    expect((await list({ search: '_' })).items).toBe('');
    expect(await list({ pageSize: 3, page: 2 })).toMatchObject({ items: 'A', page: 2, total: 4 });
    expect(await list({ pageSize: 3, page: 9 })).toMatchObject({ items: 'A', page: 2, total: 4 });

    await prisma.user.deleteMany({ where: { id: { in: [ana!.id, bob!.id] } } });
  });

  it('stores the trace id of the request with the event', async () => {
    const traceId = 'cd'.repeat(16);
    const { id } = await runWithTraceId(traceId, async () => {
      return (await repository.insert(Task.create(ownerId, details('Traced'), now))).props;
    });
    const [event] = await prisma.$queryRaw<{ trace_id: string }[]>`
      SELECT trace_id FROM outbox_events ORDER BY sequence DESC LIMIT 1`;
    expect(event?.trace_id).toBe(traceId);
    await repository.update(id, ownerId, (current) => current.delete(now));
  });

  it('hides a deleted task but keeps its row', async () => {
    const { id } = (await repository.insert(Task.create(ownerId, details('Deleted'), now))).props;
    await repository.update(id, ownerId, (current) => current.delete(now));

    const { items: listed } = await repository.list(ownerId, FIRST_PAGE, now);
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
