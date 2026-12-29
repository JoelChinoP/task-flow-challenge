import type { ReportApi } from '../api/client';
import { toApiError, type ApiError } from '../api/errors';
import type { Report } from '../api/types';

export class ReportState {
  /** Last report received. A later failure does not remove it. */
  current = $state.raw<Report | null>(null);
  loading = $state(false);
  error = $state.raw<ApiError | null>(null);

  readonly #api: ReportApi;

  constructor(api: ReportApi) {
    this.#api = api;
  }

  async refresh(): Promise<void> {
    if (this.loading) return;
    this.loading = true;
    this.error = null;
    try {
      this.current = await this.#api.summary();
    } catch (error) {
      this.error = toApiError(error);
    } finally {
      this.loading = false;
    }
  }
}
