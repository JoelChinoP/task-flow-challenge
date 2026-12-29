import type { SessionResponse } from '../api/types';

const KEY = 'taskflow.session';

export interface StoredSession {
  accessToken: string;
  email: string;
  /** Epoch in milliseconds on this device's clock. */
  expiresAt: number;
}

export function toStoredSession({ accessToken, expiresIn, user }: SessionResponse): StoredSession {
  return { accessToken, email: user.email, expiresAt: Date.now() + expiresIn * 1000 };
}

// Storage can be blocked by the browser; the session then lasts until the page reloads.
export function readSession(): StoredSession | null {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
    return isStoredSession(value) ? value : null;
  } catch {
    return null;
  }
}

export function writeSession(session: StoredSession): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(session));
  } catch {}
}

export function clearSession(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {}
}

function isStoredSession(value: unknown): value is StoredSession {
  const session = value as Partial<StoredSession> | null;
  return (
    typeof session?.accessToken === 'string' &&
    typeof session.email === 'string' &&
    typeof session.expiresAt === 'number'
  );
}
