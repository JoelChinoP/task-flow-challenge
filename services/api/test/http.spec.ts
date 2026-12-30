import { Logger } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { PasswordHasher, TokenService, UserRepository } from '../src/auth/application/ports.js';
import { AuthModule } from '../src/auth/auth.module.js';
import { AppConfig } from '../src/config/app-config.js';
import { ConfigModule } from '../src/config/config.module.js';
import { configureApp, createHttpAdapter } from '../src/configure-app.js';
import { currentTraceId } from '../src/shared/trace.js';
import { DatabaseModule } from '../src/database/database.module.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { HealthModule } from '../src/health/health.module.js';
import {
  ReportGateway,
  ReportUnavailableError,
} from '../src/reports/application/report.gateway.js';
import { ReportsModule } from '../src/reports/reports.module.js';
import { TaskRepository } from '../src/tasks/application/task.repository.js';
import { TasksModule } from '../src/tasks/tasks.module.js';
import {
  FakePasswordHasher,
  FakeTokenService,
  InMemoryTaskRepository,
  InMemoryUserRepository,
} from './fakes.js';

// ES modules do not get the `jest` global.
const { jest } = import.meta;

const MISSING_ID = '5b0c2f8e-5a59-4a51-a3a5-0c9d3c1b2e11';

describe('HTTP API', () => {
  let app: NestFastifyApplication;
  let users: InMemoryUserRepository;
  let tasks: InMemoryTaskRepository;
  const reports = { getReport: jest.fn<Promise<unknown>, [string]>() };
  const database = { $queryRaw: jest.fn<Promise<unknown>, []>() };

  beforeEach(async () => {
    users = new InMemoryUserRepository();
    tasks = new InMemoryTaskRepository();
    const module = await Test.createTestingModule({
      imports: [ConfigModule, DatabaseModule, HealthModule, AuthModule, TasksModule, ReportsModule],
    })
      .overrideProvider(AppConfig)
      .useValue({})
      .overrideProvider(PrismaService)
      .useValue(database)
      .overrideProvider(UserRepository)
      .useValue(users)
      .overrideProvider(PasswordHasher)
      .useClass(FakePasswordHasher)
      .overrideProvider(TokenService)
      .useClass(FakeTokenService)
      .overrideProvider(TaskRepository)
      .useValue(tasks)
      .overrideProvider(ReportGateway)
      .useValue(reports)
      .compile();
    app = module.createNestApplication<NestFastifyApplication>(createHttpAdapter(), {
      logger: false,
    });
    configureApp(app);
    await app.init();
  });

  afterEach(() => app.close());

  type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';

  async function request(method: Method, path: string, payload?: object, token?: string) {
    const response = await app.inject({
      method,
      url: `/api/v1${path}`,
      ...(payload && { payload }),
      ...(token && { headers: { authorization: `Bearer ${token}` } }),
    });
    const body = response.body ? response.json() : null;
    // Every error names its request. Checked here, so each test compares only its own fields.
    if (response.statusCode >= 400) {
      expect(body.traceId).toMatch(/^[0-9a-f]{32}$/);
      expect(body.traceId).toBe(response.headers['x-request-id']);
      delete body.traceId;
    }
    return { status: response.statusCode, body };
  }

  async function register(email: string): Promise<string> {
    const { body } = await request('POST', '/auth/register', { email, password: 'long enough' });
    return body.accessToken;
  }

  it('returns a session on register and login, without the password hash', async () => {
    const credentials = { email: ' Ana@Example.com ', password: 'long enough' };
    const registered = await request('POST', '/auth/register', credentials);
    expect(registered.status).toBe(201);
    expect(registered.body).toEqual({
      accessToken: expect.any(String),
      tokenType: 'Bearer',
      expiresIn: 3600,
      user: { id: expect.any(String), email: 'ana@example.com' },
    });

    expect((await request('POST', '/auth/login', credentials)).status).toBe(200);
    expect(await request('POST', '/auth/register', credentials)).toMatchObject({
      status: 409,
      body: { statusCode: 409, code: 'EMAIL_TAKEN' },
    });
    expect(
      await request('POST', '/auth/login', { ...credentials, password: 'not that one' }),
    ).toMatchObject({ status: 401, body: { code: 'INVALID_CREDENTIALS' } });
  });

  it('runs the life cycle of a task', async () => {
    const token = await register('ana@example.com');
    const created = await request('POST', '/tasks', { title: ' Demo ' }, token);
    expect(created).toMatchObject({
      status: 201,
      body: { title: 'Demo', status: 'PENDING', version: 1, completedAt: null },
    });
    expect(created.body).not.toHaveProperty('ownerId');

    const path = `/tasks/${created.body.id}`;
    const completed = await request('PATCH', path, { status: 'COMPLETED' }, token);
    expect(completed).toMatchObject({ status: 200, body: { status: 'COMPLETED', version: 2 } });
    expect((await request('GET', '/tasks?status=PENDING', undefined, token)).body.items).toEqual(
      [],
    );
    expect((await request('GET', '/tasks', undefined, token)).body.items).toEqual([completed.body]);

    expect(await request('DELETE', path, undefined, token)).toEqual({ status: 204, body: null });
    expect((await request('DELETE', path, undefined, token)).status).toBe(404);
    expect(tasks.events.map(({ type }) => type)).toEqual(['created', 'completed', 'deleted']);
  });

  it('creates and edits the optional details', async () => {
    const token = await register('ana@example.com');
    const { body: task } = await request(
      'POST',
      '/tasks',
      { title: 'Demo', description: ' Notes ', dueAt: '2027-01-31T12:30:00-05:00' },
      token,
    );
    expect(task).toMatchObject({
      description: 'Notes',
      dueAt: '2027-01-31T17:30:00.000Z',
    });

    const changes = { title: 'Demo 2', dueAt: null };
    expect(await request('PATCH', `/tasks/${task.id}`, changes, token)).toMatchObject({
      status: 200,
      body: { title: 'Demo 2', description: 'Notes', dueAt: null, version: 2 },
    });
    expect(tasks.events.map(({ type }) => type)).toEqual(['created']);
  });

  it('neither bumps the version nor emits an event for the current status', async () => {
    const token = await register('ana@example.com');
    const { body: task } = await request('POST', '/tasks', { title: 'Demo' }, token);
    const unchanged = await request('PATCH', `/tasks/${task.id}`, { status: 'PENDING' }, token);
    expect(unchanged).toEqual({ status: 200, body: task });
    expect(tasks.events).toHaveLength(1);
  });

  it('answers the same to a foreign task and to a missing one', async () => {
    const owner = await register('ana@example.com');
    const stranger = await register('bob@example.com');
    const { body: task } = await request('POST', '/tasks', { title: 'Private' }, owner);

    const missing = await request('DELETE', `/tasks/${MISSING_ID}`, undefined, stranger);
    expect(missing).toMatchObject({ status: 404, body: { code: 'TASK_NOT_FOUND' } });
    expect(await request('DELETE', `/tasks/${task.id}`, undefined, stranger)).toEqual(missing);
    expect(await request('PATCH', `/tasks/${task.id}`, { status: 'COMPLETED' }, stranger)).toEqual(
      missing,
    );
    expect((await request('GET', '/tasks', undefined, stranger)).body.items).toEqual([]);
    expect(tasks.tasks[0]?.props.version).toBe(1);
  });

  it('requires a token whose user still exists on every protected route', async () => {
    const token = await register('ana@example.com');
    users.users.length = 0;

    for (const credential of [undefined, 'garbage', token]) {
      for (const [method, path] of [
        ['GET', '/tasks'],
        ['POST', '/tasks'],
        ['PATCH', `/tasks/${MISSING_ID}`],
        ['DELETE', `/tasks/${MISSING_ID}`],
        ['GET', '/reports/summary'],
      ] as const) {
        expect(await request(method, path, undefined, credential)).toMatchObject({
          status: 401,
          body: { statusCode: 401, code: 'UNAUTHENTICATED' },
        });
      }
    }
  });

  it('counts an emoji as one character, like the database', async () => {
    const token = await register('ana@example.com');
    const title = '🚀'.repeat(200);
    expect(await request('POST', '/tasks', { title }, token)).toMatchObject({
      status: 201,
      body: { title },
    });
  });

  it.each<[string, Method, string, object | undefined]>([
    ['an empty title', 'POST', '/tasks', { title: '   ' }],
    ['a title that is too long', 'POST', '/tasks', { title: 'x'.repeat(201) }],
    ['a title with too many emojis', 'POST', '/tasks', { title: '🚀'.repeat(201) }],
    ['a title only the domain rejects', 'POST', '/tasks', { title: 'a\0b' }],
    ['an unknown property', 'POST', '/tasks', { title: 'Demo', ownerId: MISSING_ID }],
    ['an array as body', 'POST', '/tasks', []],
    ['an unknown status', 'PATCH', `/tasks/${MISSING_ID}`, { status: 'DONE' }],
    [
      'a day that does not exist',
      'POST',
      '/tasks',
      { title: 'Demo', dueAt: '2027-02-30T10:00:00Z' },
    ],
    ['a due date without zone', 'POST', '/tasks', { title: 'Demo', dueAt: '2027-01-31T10:00' }],
    ['an impossible zone', 'POST', '/tasks', { title: 'Demo', dueAt: '2027-01-31T10:00+99:99' }],
    ['a page that is not a number', 'GET', '/tasks?page=x', undefined],
    ['a page size over the limit', 'GET', '/tasks?pageSize=101', undefined],
    ['an unknown order', 'GET', '/tasks?sort=title', undefined],
    ['a search with NUL', 'GET', '/tasks?search=%00', undefined],
    ['a long description', 'POST', '/tasks', { title: 'Demo', description: 'x'.repeat(2001) }],
    ['a null title', 'PATCH', `/tasks/${MISSING_ID}`, { title: null }],
    ['a null status', 'PATCH', `/tasks/${MISSING_ID}`, { status: null }],
    ['nothing to change', 'PATCH', `/tasks/${MISSING_ID}`, {}],
    ['a missing body', 'PATCH', `/tasks/${MISSING_ID}`, undefined],
    ['an id that is not a UUID', 'DELETE', '/tasks/1', undefined],
    ['an unknown status filter', 'GET', '/tasks?status=DONE', undefined],
    ['a body that is too large', 'POST', '/tasks', { title: 'x'.repeat(20_000) }],
    ['a malformed URL', 'GET', '/%zz', undefined],
  ])('rejects %s', async (_case, method, path, payload) => {
    const token = await register('ana@example.com');
    const { status, body } = await request(method, path, payload, token);
    expect(status).toBe(400);
    expect(body).toEqual({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Request validation failed',
      details: expect.arrayContaining([expect.any(String)]),
    });
  });

  it('uses the contract error shape for malformed JSON and unknown routes', async () => {
    const malformed = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { 'content-type': 'application/json' },
      payload: '{"email":',
    });
    expect(malformed.statusCode).toBe(400);
    expect(malformed.json()).toMatchObject({ statusCode: 400, code: 'VALIDATION_ERROR' });
    expect(await request('GET', '/nope')).toEqual({
      status: 404,
      body: { statusCode: 404, code: 'NOT_FOUND', message: 'Route not found' },
    });
  });

  it('asks for the report of the token user, with a null average or a 503', async () => {
    const token = await register('ana@example.com');
    const generatedAt = new Date('2026-12-29T11:00:00.000Z');
    const counters = { pendingTasks: 1, completedTasks: 0, averageResolutionSeconds: null };
    reports.getReport.mockResolvedValueOnce({ ...counters, generatedAt });
    expect(await request('GET', '/reports/summary', undefined, token)).toEqual({
      status: 200,
      body: { ...counters, generatedAt: generatedAt.toISOString() },
    });
    expect(reports.getReport).toHaveBeenCalledWith(users.users[0]?.id);

    reports.getReport.mockRejectedValueOnce(new ReportUnavailableError());
    expect(await request('GET', '/reports/summary', undefined, token)).toMatchObject({
      status: 503,
      body: { statusCode: 503, code: 'REPORT_UNAVAILABLE' },
    });
  });

  it('follows a request by the id that the proxy gave it', async () => {
    const traceId = 'ab'.repeat(16);
    const headers = {
      authorization: `Bearer ${await register('ana@example.com')}`,
      'x-request-id': traceId,
    };
    let seenWhileStoring: string | undefined;
    const insert = tasks.insert.bind(tasks);
    jest.spyOn(tasks, 'insert').mockImplementation((task) => {
      seenWhileStoring = currentTraceId();
      return insert(task);
    });

    const url = '/api/v1/tasks';
    const created = await app.inject({
      method: 'POST',
      url,
      headers,
      payload: { title: 'Traced' },
    });
    expect(created.headers['x-request-id']).toBe(traceId);
    expect(seenWhileStoring).toBe(traceId);

    const rejected = await app.inject({ method: 'POST', url, headers, payload: { title: '' } });
    expect(rejected.json()).toMatchObject({ code: 'VALIDATION_ERROR', traceId });
  });

  it('replaces a trace id that is not well formed', async () => {
    const response = await app.inject({
      url: '/api/v1/tasks',
      headers: { 'x-request-id': 'not an id' },
    });
    expect(response.headers['x-request-id']).toMatch(/^[0-9a-f]{32}$/);
    expect(response.json().traceId).toBe(response.headers['x-request-id']);
  });

  it('logs an unexpected error without leaking it', async () => {
    const log = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    const token = await register('ana@example.com');
    reports.getReport.mockRejectedValueOnce(new Error('password=secret'));
    expect(await request('GET', '/reports/summary', undefined, token)).toEqual({
      status: 500,
      body: { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Internal server error' },
    });
    expect(log).toHaveBeenCalledWith(expect.stringContaining('password=secret'));
    log.mockRestore();
  });

  it('reports the health of the database', async () => {
    database.$queryRaw.mockResolvedValueOnce([]);
    expect(await request('GET', '/health')).toEqual({ status: 200, body: { status: 'ok' } });
    database.$queryRaw.mockRejectedValueOnce(new Error('down'));
    expect((await request('GET', '/health')).status).toBe(503);
  });
});
