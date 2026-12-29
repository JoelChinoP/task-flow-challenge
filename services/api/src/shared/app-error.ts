export type AppErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHENTICATED'
  | 'INVALID_CREDENTIALS'
  | 'EMAIL_TAKEN'
  | 'TASK_NOT_FOUND'
  | 'REPORT_UNAVAILABLE'
  | 'SERVICE_UNAVAILABLE';

/** An expected failure whose code and message are safe to show to the client. */
export abstract class AppError extends Error {
  abstract readonly code: AppErrorCode;
}
