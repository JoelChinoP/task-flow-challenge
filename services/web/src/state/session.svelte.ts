import { authApi, createApi } from '../api/client';
import type { Credentials } from '../api/types';
import { ReportState } from './report.svelte';
import {
  clearSession,
  readSession,
  toStoredSession,
  writeSession,
  type StoredSession,
} from './session-storage';
import { TasksState } from './tasks.svelte';

/**
 * Everything that belongs to one signed-in user. It is discarded as a whole when the session
 * ends, so a late response can only write to an object that is no longer on screen.
 */
export interface Workspace {
  email: string;
  tasks: TasksState;
  report: ReportState;
}

export class SessionState {
  workspace = $state.raw<Workspace | null>(null);
  expired = $state(false);

  #abort: AbortController | null = null;
  #expiryTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    const stored = readSession();
    if (stored) this.#open(stored);
  }

  async login(credentials: Credentials): Promise<void> {
    this.#start(toStoredSession(await authApi.login(credentials)));
  }

  async register(credentials: Credentials): Promise<void> {
    this.#start(toStoredSession(await authApi.register(credentials)));
  }

  logout(): void {
    clearSession();
    this.dispose();
  }

  /** Cancels pending work but keeps the stored session. */
  dispose(): void {
    clearTimeout(this.#expiryTimer);
    this.#abort?.abort();
    this.#abort = null;
    this.workspace = null;
  }

  #start(session: StoredSession): void {
    writeSession(session);
    this.#open(session);
  }

  #open(session: StoredSession): void {
    this.dispose();

    const remaining = session.expiresAt - Date.now();
    if (remaining <= 0) {
      this.#expire();
      return;
    }

    const abort = new AbortController();
    const api = createApi({
      token: session.accessToken,
      signal: abort.signal,
      // A 401 that belongs to an earlier session must not close the current one.
      onUnauthenticated: () => {
        if (this.#abort === abort) this.#expire();
      },
    });

    this.#abort = abort;
    this.#expiryTimer = setTimeout(() => this.#expire(), remaining);
    this.expired = false;
    const report = new ReportState(api.report);
    const tasks = new TasksState(api.tasks, () => {
      void report.follow(tasks.counts.PENDING, tasks.counts.COMPLETED);
    });
    this.workspace = { email: session.email, tasks, report };
    void tasks.load();
  }

  #expire(): void {
    this.logout();
    this.expired = true;
  }
}
