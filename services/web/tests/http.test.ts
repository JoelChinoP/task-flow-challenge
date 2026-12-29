import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRequest, type AuthContext } from '../src/api/http';
import { failure, html, json } from './support';

const stubFetch = (implementation: typeof fetch) => {
  const mock = vi.fn<typeof fetch>(implementation);
  vi.stubGlobal('fetch', mock);
  return mock;
};

const authContext = (overrides: Partial<AuthContext> = {}): AuthContext => ({
  token: 'abc',
  signal: new AbortController().signal,
  onUnauthenticated: () => {},
  ...overrides,
});

/** Behaves like fetch: stays pending until its signal aborts. */
const neverAnswers: typeof fetch = (_url, init) =>
  new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new DOMException('', 'AbortError')));
  });

afterEach(() => {
  vi.restoreAllMocks();
});

describe('request', () => {
  it('sends the token and the JSON body to the versioned path', async () => {
    const fetchMock = stubFetch(async () => json({ ok: true }));

    await expect(createRequest(authContext())('POST', '/tasks', { title: 'A' })).resolves.toEqual({
      ok: true,
    });

    const [url, init] = fetchMock.mock.calls[0]!;
    const headers = new Headers(init?.headers);
    expect(url).toBe('/api/v1/tasks');
    expect(init?.body).toBe('{"title":"A"}');
    expect(headers.get('Authorization')).toBe('Bearer abc');
    expect(headers.get('Content-Type')).toBe('application/json');
  });

  it('resolves a 204 without a body', async () => {
    stubFetch(async () => new Response(null, { status: 204 }));
    await expect(createRequest()('DELETE', '/tasks/1')).resolves.toBeUndefined();
  });

  it.each([
    ['contract error', () => failure(409, 'EMAIL_TAKEN'), 'EMAIL_TAKEN', 409],
    ['report failure', () => failure(503, 'REPORT_UNAVAILABLE'), 'REPORT_UNAVAILABLE', 503],
    ['HTML 502', () => html(502), 'UNAVAILABLE', 502],
    ['empty 504', () => new Response(null, { status: 504 }), 'UNAVAILABLE', 504],
    ['429 without JSON', () => html(429), 'TOO_MANY_REQUESTS', 429],
    ['unknown code', () => failure(500, 'SOMETHING_NEW'), 'INTERNAL_ERROR', 500],
    ['successful answer that is not JSON', () => html(200), 'UNEXPECTED', 200],
  ])('normalizes: %s', async (_name, reply, code, status) => {
    stubFetch(async () => reply());
    await expect(createRequest()('GET', '/x')).rejects.toMatchObject({
      name: 'ApiError',
      code,
      status,
    });
  });

  it('normalizes a network failure', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')));
    await expect(createRequest()('GET', '/x')).rejects.toMatchObject({ code: 'NETWORK' });
  });

  it('distinguishes a timeout from a closed session', async () => {
    stubFetch(neverAnswers);
    const timeout = new AbortController();
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal);
    const timedOut = createRequest()('GET', '/x');
    timeout.abort();
    await expect(timedOut).rejects.toMatchObject({ code: 'TIMEOUT' });

    vi.restoreAllMocks();
    const session = new AbortController();
    const cancelled = createRequest(authContext({ signal: session.signal }))('GET', '/x');
    session.abort();
    await expect(cancelled).rejects.toMatchObject({ code: 'ABORTED' });
  });

  it('reports an invalid session only for authenticated requests', async () => {
    const onUnauthenticated = vi.fn<() => void>();

    stubFetch(async () => failure(401, 'INVALID_CREDENTIALS'));
    await expect(createRequest()('POST', '/auth/login', {})).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
    });
    expect(onUnauthenticated).not.toHaveBeenCalled();

    stubFetch(async () => failure(401, 'UNAUTHENTICATED'));
    await expect(
      createRequest(authContext({ onUnauthenticated }))('GET', '/tasks'),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(onUnauthenticated).toHaveBeenCalledOnce();
  });
});
