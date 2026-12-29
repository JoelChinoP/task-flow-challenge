import type { ApiError, ApiErrorCode } from '../api/errors';

const MESSAGES: Record<ApiErrorCode, string> = {
  VALIDATION_ERROR: 'Hay datos no válidos. Revísalos y vuelve a intentarlo.',
  UNAUTHENTICATED: 'Tu sesión ha caducado. Inicia sesión de nuevo.',
  INVALID_CREDENTIALS: 'El correo o la contraseña no son correctos.',
  EMAIL_TAKEN: 'Ya existe una cuenta con ese correo. Inicia sesión o usa otro.',
  TASK_NOT_FOUND: 'La tarea ya no existe.',
  NOT_FOUND: 'El servidor no reconoce esta operación.',
  TOO_MANY_REQUESTS: 'Demasiados intentos seguidos. Espera un momento y vuelve a probar.',
  REPORT_UNAVAILABLE: 'El servicio de reportes no está disponible ahora.',
  INTERNAL_ERROR: 'El servidor ha fallado al procesar la petición.',
  NETWORK: 'No hay conexión con el servidor. Comprueba tu red.',
  TIMEOUT: 'El servidor ha tardado demasiado en responder.',
  ABORTED: 'La petición se ha cancelado.',
  UNAVAILABLE: 'El servicio no está disponible ahora.',
  UNEXPECTED: 'El servidor ha dado una respuesta inesperada.',
};

export function describeError(
  error: ApiError,
  overrides: Partial<Record<ApiErrorCode, string>> = {},
): string {
  return overrides[error.code] ?? MESSAGES[error.code];
}

/** Without an answer from the API, the change may have been applied anyway. */
export function isOutcomeUnknown(error: ApiError): boolean {
  return ['NETWORK', 'TIMEOUT', 'UNAVAILABLE', 'UNEXPECTED'].includes(error.code);
}
