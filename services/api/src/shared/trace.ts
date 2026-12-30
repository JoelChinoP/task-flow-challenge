import { AsyncLocalStorage } from 'node:async_hooks';
import { randomBytes } from 'node:crypto';
import { ConsoleLogger } from '@nestjs/common';

/** Nginx names each request; the same id reaches the logs, the events and the worker. */
export const TRACE_HEADER = 'x-request-id';

const TRACE_ID = /^[0-9a-f]{32}$/;
const storage = new AsyncLocalStorage<string>();

/** Anything else is replaced, because the id is written to the logs as it comes. */
export function toTraceId(header: unknown): string {
  return typeof header === 'string' && TRACE_ID.test(header)
    ? header
    : randomBytes(16).toString('hex');
}

export function runWithTraceId<T>(traceId: string, next: () => T): T {
  return storage.run(traceId, next);
}

/** Undefined outside a request, as in the outbox loop. */
export function currentTraceId(): string | undefined {
  return storage.getStore();
}

export class TraceLogger extends ConsoleLogger {
  protected override getJsonLogObject(
    ...args: Parameters<ConsoleLogger['getJsonLogObject']>
  ): ReturnType<ConsoleLogger['getJsonLogObject']> {
    return { ...super.getJsonLogObject(...args), traceId: currentTraceId() };
  }
}
