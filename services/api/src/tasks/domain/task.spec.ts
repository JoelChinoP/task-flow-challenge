import { InvalidTaskError, Task } from './task.js';

const CREATED_AT = new Date('2026-12-29T10:00:00.000Z');
const DUE_AT = new Date('2027-01-31T17:30:00.000Z');
const LATER = new Date('2026-12-29T10:10:00.000Z');

/** A task as it comes back from the database, which assigns the id. */
const details = (title: string) => ({ title, description: null, dueAt: null });
const stored = (title: string, now: Date) =>
  Task.restore({ id: 'task', ...Task.create('owner', details(title), now) });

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
    expect(() => Task.create('owner', details(title), CREATED_AT)).toThrow(InvalidTaskError);
  });

  it('counts characters, not UTF-16 units, in the title limit', () => {
    expect(() => Task.create('owner', details('🚀'.repeat(200)), CREATED_AT)).not.toThrow();
  });

  it('completes and reopens, taking a new version each time', () => {
    const task = stored('Demo', CREATED_AT);

    const completed = task.change({ status: 'COMPLETED' }, LATER)!;
    expect(completed.task.props).toMatchObject({
      status: 'COMPLETED',
      version: 2,
      updatedAt: LATER,
      completedAt: LATER,
    });
    expect(completed.event?.type).toBe('completed');

    const reopened = completed.task.change({ status: 'PENDING' }, LATER)!;
    expect(reopened.task.props).toMatchObject({
      status: 'PENDING',
      version: 3,
      completedAt: null,
    });
    expect(reopened.event?.type).toBe('reopened');
  });

  it('never completes a task before its creation, even if the clock goes back', () => {
    const task = stored('Demo', LATER);
    expect(task.change({ status: 'COMPLETED' }, CREATED_AT)!.task.props.completedAt).toEqual(LATER);
  });

  it('edits the details in a new version, without an event or touching the completion', () => {
    const { task } = stored('Demo', CREATED_AT).change({ status: 'COMPLETED' }, CREATED_AT)!;
    const edited = task.change(
      { title: ' Demo 2 ', description: '  Bring slides ', dueAt: DUE_AT },
      LATER,
    )!;

    expect(edited.event).toBeNull();
    expect(edited.task.props).toMatchObject({
      title: 'Demo 2',
      description: 'Bring slides',
      dueAt: DUE_AT,
      status: 'COMPLETED',
      version: 3,
      updatedAt: LATER,
      completedAt: CREATED_AT,
    });
    // Null clears a field; a missing one stays.
    expect(edited.task.change({ description: null }, LATER)!.task.props).toMatchObject({
      description: null,
      dueAt: DUE_AT,
    });
  });

  it('does nothing when the due date is the same instant', () => {
    const task = Task.restore({ ...stored('Demo', CREATED_AT).props, dueAt: DUE_AT });
    expect(task.change({ dueAt: new Date(DUE_AT) }, LATER)).toBeNull();
    expect(() => task.change({ dueAt: new Date('no') }, LATER)).toThrow(InvalidTaskError);
  });

  it('rejects a description that is too long', () => {
    const description = 'x'.repeat(2001);
    expect(() => stored('Demo', CREATED_AT).change({ description }, LATER)).toThrow(
      InvalidTaskError,
    );
  });

  it('does nothing when the status is the current one', () => {
    const task = stored('Demo', CREATED_AT);
    expect(task.change({ status: 'PENDING' }, LATER)).toBeNull();
  });

  it('keeps the last status in the deleted event, with a new version', () => {
    const { task } = stored('Demo', CREATED_AT).change({ status: 'COMPLETED' }, LATER)!;
    expect(task.delete(LATER).event).toMatchObject({
      type: 'deleted',
      task: { status: 'COMPLETED', version: 3, completedAt: LATER, deletedAt: LATER },
    });
  });
});
