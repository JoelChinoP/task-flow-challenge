import { InvalidTitleError, Task } from './task.js';

const CREATED_AT = new Date('2026-12-29T10:00:00.000Z');
const LATER = new Date('2026-12-29T10:10:00.000Z');

/** A task as it comes back from the database, which assigns the id. */
const stored = (title: string, now: Date) =>
  Task.restore({ id: 'task', ...Task.create('owner', title, now) });

describe('Task', () => {
  it('starts pending at version 1, with a trimmed title and a created event', () => {
    const task = stored('  Prepare demo  ', CREATED_AT);

    expect(task.props).toMatchObject({
      ownerId: 'owner',
      title: 'Prepare demo',
      status: 'PENDING',
      version: 1,
      completedAt: null,
    });
    expect(task.createdEvent()).toEqual({
      type: 'created',
      occurredAt: CREATED_AT,
      task: task.props,
    });
  });

  it.each(['', '   ', 'x'.repeat(201), 'nul\0byte'])('rejects the invalid title %j', (title) => {
    expect(() => Task.create('owner', title, CREATED_AT)).toThrow(InvalidTitleError);
  });

  it('counts characters, not UTF-16 units, in the title limit', () => {
    expect(() => Task.create('owner', '🚀'.repeat(200), CREATED_AT)).not.toThrow();
  });

  it('completes and reopens, taking a new version each time', () => {
    const task = stored('Demo', CREATED_AT);

    const completed = task.changeStatus('COMPLETED', LATER)!;
    expect(completed.task.props).toMatchObject({
      status: 'COMPLETED',
      version: 2,
      updatedAt: LATER,
      completedAt: LATER,
    });
    expect(completed.event.type).toBe('completed');

    const reopened = completed.task.changeStatus('PENDING', LATER)!;
    expect(reopened.task.props).toMatchObject({
      status: 'PENDING',
      version: 3,
      completedAt: null,
    });
    expect(reopened.event.type).toBe('reopened');
  });

  it('never completes a task before its creation, even if the clock goes back', () => {
    const task = stored('Demo', LATER);
    expect(task.changeStatus('COMPLETED', CREATED_AT)!.task.props.completedAt).toEqual(LATER);
  });

  it('does nothing when the status is the current one', () => {
    const task = stored('Demo', CREATED_AT);
    expect(task.changeStatus('PENDING', LATER)).toBeNull();
  });

  it('keeps the last status in the deleted event, with a new version', () => {
    const { task } = stored('Demo', CREATED_AT).changeStatus('COMPLETED', LATER)!;
    expect(task.delete(LATER).event).toMatchObject({
      type: 'deleted',
      task: { status: 'COMPLETED', version: 3, completedAt: LATER, deletedAt: LATER },
    });
  });
});
