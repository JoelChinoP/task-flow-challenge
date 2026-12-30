import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AppError, type AppErrorCode } from '../shared/app-error.js';
import type { ErrorResponse } from './error.response.js';

const STATUS_BY_CODE: Record<AppErrorCode, number> = {
  VALIDATION_ERROR: 400,
  UNAUTHENTICATED: 401,
  INVALID_CREDENTIALS: 401,
  EMAIL_TAKEN: 409,
  TASK_NOT_FOUND: 404,
  REPORT_UNAVAILABLE: 503,
  SERVICE_UNAVAILABLE: 503,
};

/** Turns every failure, Fastify's own included, into the error shape of the contract. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const body = toErrorResponse(exception);
    if (body.statusCode === 500) {
      this.logger.error(exception instanceof Error ? exception.stack : exception);
    }
    const http = host.switchToHttp();
    const traceId = http.getRequest<FastifyRequest>().id;
    void http
      .getResponse<FastifyReply>()
      .status(body.statusCode)
      .send({ ...body, traceId });
  }
}

/** The trace id is added when the response is sent. */
type ErrorBody = Omit<ErrorResponse, 'traceId'>;

export function toErrorResponse(exception: unknown): ErrorBody {
  if (exception instanceof AppError) {
    const { code, message } = exception;
    if (code === 'VALIDATION_ERROR') return validationError([message]);
    return { statusCode: STATUS_BY_CODE[code], code, message };
  }

  const status = exception instanceof HttpException ? exception.getStatus() : 500;
  if (status === 404) {
    return { statusCode: 404, code: 'NOT_FOUND', message: 'Route not found' };
  }
  if (status >= 400 && status < 500) {
    // The contract has a single code for a bad request, so an oversized body
    // or an unsupported media type is reported as 400 too.
    return validationError(messagesOf(exception as HttpException));
  }
  return { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Internal server error' };
}

export function validationError(details: string[]): ErrorBody {
  return {
    statusCode: 400,
    code: 'VALIDATION_ERROR',
    message: 'Request validation failed',
    details,
  };
}

/** ValidationPipe puts the list of messages in the response body, not in `message`. */
function messagesOf(exception: HttpException): string[] {
  const response = exception.getResponse();
  const messages = typeof response === 'object' && 'message' in response ? response.message : null;
  return Array.isArray(messages) ? messages.map(String) : [exception.message];
}
