import type { ReportApi } from '../api/client';
import { toApiError, type ApiError } from '../api/errors';
import type { Report } from '../api/types';

// Events take a second or two to reach the metrics.
const FOLLOW_INTERVAL_MS = 1500;
const FOLLOW_ATTEMPTS = 4;

export class ReportState {
  /** Last report received. A later failure does not remove it. */
  current = $state.raw<Report | null>(null);
  loading = $state(false);
  error = $state.raw<ApiError | null>(null);

  readonly #api: ReportApi;
  #follows = 0;

  constructor(api: ReportApi) {
    this.#api = api;
  }

  async refresh(): Promise<void> {
    if (this.loading) return;
    this.loading = true;
    await this.#load();
    this.loading = false;
  }

  /** Once there is a report, keeps it up to date in the background after the tasks change. */
  async follow(pending: number, completed: number): Promise<void> {
    if (!this.current) return;
    const follow = ++this.#follows;
    for (let attempt = 0; attempt < FOLLOW_ATTEMPTS; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, FOLLOW_INTERVAL_MS));
      // A later change follows the report on its own.
      if (follow !== this.#follows) return;
      await this.#load();
      if (this.error) return;
      if (this.current.pendingTasks === pending && this.current.completedTasks === completed)
        return;
    }
  }

  async #load(): Promise<void> {
    try {
      this.current = await this.#api.summary();
      this.error = null;
    } catch (error) {
      this.error = toApiError(error);
    }
  }
}
