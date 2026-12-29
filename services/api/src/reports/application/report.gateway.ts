import { AppError } from '../../shared/app-error.js';

export interface Report {
  pendingTasks: number;
  completedTasks: number;
  /** Null when the user has no completed tasks. */
  averageResolutionSeconds: number | null;
  generatedAt: Date;
}

export abstract class ReportGateway {
  /** Throws ReportUnavailableError on any failure or timeout. */
  abstract getReport(userId: string): Promise<Report>;
}

export class ReportUnavailableError extends AppError {
  readonly code = 'REPORT_UNAVAILABLE';

  constructor() {
    super('The report is temporarily unavailable');
  }
}
