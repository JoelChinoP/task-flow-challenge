const SERVER_CODES = [
  'VALIDATION_ERROR',
  'UNAUTHENTICATED',
  'INVALID_CREDENTIALS',
  'EMAIL_TAKEN',
  'TASK_NOT_FOUND',
  'NOT_FOUND',
  'TOO_MANY_REQUESTS',
  'REPORT_UNAVAILABLE',
  'INTERNAL_ERROR',
] as const;

type ServerCode = (typeof SERVER_CODES)[number];

/** Failures the API never reports itself: no answer, or an answer outside the contract. */
type ClientCode = 'NETWORK' | 'TIMEOUT' | 'ABORTED' | 'UNAVAILABLE' | 'UNEXPECTED';

export type ApiErrorCode = ServerCode | ClientCode;

export class ApiError extends Error {
  override readonly name = 'ApiError';
  readonly code: ApiErrorCode;
  readonly status: number | null;

  constructor(code: ApiErrorCode, status: number | null = null, options?: ErrorOptions) {
    super(code, options);
    this.code = code;
    this.status = status;
  }
}

export function toApiError(error: unknown): ApiError {
  return error instanceof ApiError ? error : new ApiError('UNEXPECTED', null, { cause: error });
}

/** Nginx can answer without the JSON envelope, so the status is the fallback. */
export function errorFromResponse(status: number, body: unknown): ApiError {
  const code = (body as { code?: unknown } | null)?.code;
  return new ApiError(isServerCode(code) ? code : codeFromStatus(status), status);
}

function isServerCode(code: unknown): code is ServerCode {
  return (SERVER_CODES as readonly unknown[]).includes(code);
}

function codeFromStatus(status: number): ApiErrorCode {
  if (status === 401) return 'UNAUTHENTICATED';
  if (status === 429) return 'TOO_MANY_REQUESTS';
  if (status === 502 || status === 503 || status === 504) return 'UNAVAILABLE';
  if (status >= 500) return 'INTERNAL_ERROR';
  return 'UNEXPECTED';
}
