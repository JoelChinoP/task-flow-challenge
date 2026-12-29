import { ApiError, errorFromResponse } from './errors';

const BASE_URL = '/api/v1';
const TIMEOUT_MS = 10_000;

export interface AuthContext {
  token: string;
  /** Aborted when the session closes, which cancels everything still in flight. */
  signal: AbortSignal;
  onUnauthenticated: () => void;
}

export type Request = <T>(method: string, path: string, body?: unknown) => Promise<T>;

export function createRequest(auth?: AuthContext): Request {
  return async <T>(method: string, path: string, body?: unknown) => {
    const headers = new Headers({ Accept: 'application/json' });
    if (body !== undefined) headers.set('Content-Type', 'application/json');
    if (auth) headers.set('Authorization', `Bearer ${auth.token}`);

    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    const signal = auth ? AbortSignal.any([auth.signal, timeout]) : timeout;

    let response: Response;
    let text: string;
    try {
      response = await fetch(BASE_URL + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal,
      });
      text = await response.text();
    } catch (cause) {
      if (auth?.signal.aborted) throw new ApiError('ABORTED', null, { cause });
      throw new ApiError(timeout.aborted ? 'TIMEOUT' : 'NETWORK', null, { cause });
    }

    if (!response.ok) {
      const error = errorFromResponse(response.status, parseJson(text));
      if (auth && error.code === 'UNAUTHENTICATED') auth.onUnauthenticated();
      throw error;
    }

    if (response.status === 204) return undefined as T;

    const data = parseJson(text);
    if (data === undefined) throw new ApiError('UNEXPECTED', response.status);
    return data as T;
  };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
