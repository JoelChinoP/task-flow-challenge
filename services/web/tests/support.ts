import { vi } from 'vitest';
import type { Report, Task } from '../src/api/types';

type Reply = Response | Promise<Response>;
type Handler = (request: { body: unknown; headers: Headers }) => Reply;

/** Routes keyed by "METHOD /path" under /api/v1. An unexpected request fails the test. */
export function stubApi(routes: Record<string, Handler>) {
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn<(url: string, init: RequestInit) => Promise<Response>>((url, init) => {
      const key = `${init.method} ${url.replace('/api/v1', '')}`;
      calls.push(key);
      const handler = routes[key];
      if (!handler) throw new Error(`Unexpected request: ${key}`);
      const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
      return Promise.resolve(handler({ body, headers: new Headers(init.headers) }));
    }),
  );
  return { routes, count: (key: string) => calls.filter((call) => call === key).length };
}

export const json = (body: unknown, status = 200) => Response.json(body, { status });
export const failure = (status: number, code: string) =>
  json({ statusCode: status, code, message: code }, status);
export const html = (status: number) => new Response('<html>Bad gateway</html>', { status });

export function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

export const sessionFor = (email: string, expiresIn = 3600) => ({
  accessToken: `token-${email}`,
  tokenType: 'Bearer',
  expiresIn,
  user: { id: `id-${email}`, email },
});

export function task(id: string, title: string, overrides: Partial<Task> = {}): Task {
  const createdAt = '2026-12-29T10:00:00.000Z';
  return {
    id,
    title,
    description: null,
    dueDate: null,
    status: 'PENDING',
    version: 1,
    createdAt,
    updatedAt: createdAt,
    completedAt: null,
    ...overrides,
  };
}

export const completed = (source: Task): Task => ({
  ...source,
  status: 'COMPLETED',
  version: source.version + 1,
  completedAt: '2026-12-29T10:10:00.000Z',
});

export const report = (overrides: Partial<Report> = {}): Report => ({
  pendingTasks: 1,
  completedTasks: 2,
  averageResolutionSeconds: 900,
  generatedAt: '2026-12-29T11:00:00.000Z',
  ...overrides,
});
