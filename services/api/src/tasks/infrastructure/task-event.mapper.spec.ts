import { join } from 'node:path';
import protobuf from 'protobufjs';
import { PROTO_DIR } from '../../contracts.js';
import { Task } from '../domain/task.js';
import { toOutboxRow } from './task-event.mapper.js';

const TaskEventMessage = protobuf
  .loadSync(join(PROTO_DIR, 'events/v1/task_event.proto'))
  .lookupType('events.v1.TaskEvent');

const decode = (payload: Uint8Array) =>
  TaskEventMessage.toObject(TaskEventMessage.decode(payload), { enums: String, longs: Number });

const NOW = new Date('2026-12-29T10:00:00.250Z');

const task = Task.restore({
  id: 'task',
  ...Task.create('owner', { title: 'Demo', description: null, dueDate: null }, NOW),
});

describe('toOutboxRow', () => {
  it('encodes a pending task without completed_at', () => {
    const row = toOutboxRow('event', task.createdEvent());

    expect(row).toMatchObject({ id: 'event', routingKey: 'task.created' });
    expect(decode(row.payload)).toEqual({
      eventId: 'event',
      type: 'TASK_EVENT_TYPE_CREATED',
      taskId: 'task',
      ownerId: 'owner',
      taskVersion: 1,
      status: 'TASK_STATUS_PENDING',
      occurredAt: { seconds: NOW.getTime() / 1000 - 0.25, nanos: 250_000_000 },
      createdAt: { seconds: NOW.getTime() / 1000 - 0.25, nanos: 250_000_000 },
    });
  });

  it('includes completed_at when the task is completed', () => {
    const { event } = task.change({ status: 'COMPLETED' }, NOW)!;
    const row = toOutboxRow('event', event!);

    expect(row.routingKey).toBe('task.completed');
    expect(decode(row.payload)).toMatchObject({
      type: 'TASK_EVENT_TYPE_COMPLETED',
      status: 'TASK_STATUS_COMPLETED',
      completedAt: { nanos: 250_000_000 },
    });
  });
});
