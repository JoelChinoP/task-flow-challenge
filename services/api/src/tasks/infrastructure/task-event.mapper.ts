import { join } from 'node:path';
import protobuf from 'protobufjs';
import { PROTO_DIR } from '../../contracts.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { TaskEvent } from '../domain/task.js';

const TaskEventMessage = protobuf
  .loadSync(join(PROTO_DIR, 'events/v1/task_event.proto'))
  .lookupType('events.v1.TaskEvent');

/** Encodes the event when it happens, so that publishing only has to send the bytes. */
export function toOutboxRow(
  id: string,
  { type, occurredAt, task }: TaskEvent,
): Prisma.OutboxEventCreateInput {
  const message = TaskEventMessage.fromObject({
    eventId: id,
    type: `TASK_EVENT_TYPE_${type.toUpperCase()}`,
    taskId: task.id,
    ownerId: task.ownerId,
    taskVersion: task.version,
    status: `TASK_STATUS_${task.status}`,
    occurredAt: toTimestamp(occurredAt),
    createdAt: toTimestamp(task.createdAt),
    completedAt: task.completedAt && toTimestamp(task.completedAt),
  });
  return {
    id,
    routingKey: `task.${type}`,
    // Copied because protobufjs may return a view over a larger shared buffer.
    payload: Uint8Array.from(TaskEventMessage.encode(message).finish()),
    createdAt: occurredAt,
  };
}

function toTimestamp(date: Date): { seconds: number; nanos: number } {
  const milliseconds = date.getTime();
  return {
    seconds: Math.floor(milliseconds / 1000),
    nanos: (milliseconds % 1000) * 1_000_000,
  };
}
