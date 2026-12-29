import { AppError } from '../../shared/app-error.js';

export const TASK_STATUSES = ['PENDING', 'COMPLETED'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const MAX_TITLE_LENGTH = 200;
export const MAX_DESCRIPTION_LENGTH = 2000;

/** What the user writes about a task. */
export interface TaskDetails {
  title: string;
  description: string | null;
  dueAt: Date | null;
}

/** A missing or undefined field keeps its value; null clears it. */
export type TaskChanges = {
  [Field in keyof TaskDetails]?: TaskDetails[Field] | undefined;
} & { status?: TaskStatus | undefined };

export interface TaskProps extends TaskDetails {
  id: string;
  ownerId: string;
  status: TaskStatus;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  completedAt: Date | null;
  deletedAt: Date | null;
}

/** The database assigns the id. */
export type NewTask = Omit<TaskProps, 'id'>;

export type TaskEventType = 'created' | 'completed' | 'reopened' | 'deleted';

/** A fact about a task, with a snapshot of the task right after it happened. */
export interface TaskEvent {
  type: TaskEventType;
  occurredAt: Date;
  task: TaskProps;
}

export interface TaskChange {
  task: Task;
  /** Null when only the details changed: no consumer depends on them. */
  event: TaskEvent | null;
}

/** Immutable. Each transition returns the new state and the event that describes it, if any. */
export class Task {
  private constructor(readonly props: Readonly<TaskProps>) {}

  static create(ownerId: string, details: TaskDetails, now: Date): NewTask {
    return {
      ownerId,
      title: parseTitle(details.title),
      description: parseDescription(details.description),
      dueAt: parseDueAt(details.dueAt),
      status: 'PENDING',
      version: 1,
      createdAt: now,
      updatedAt: now,
      completedAt: null,
      deletedAt: null,
    };
  }

  /** Rebuilds a task that was already validated when it was created. */
  static restore(props: TaskProps): Task {
    return new Task(props);
  }

  /** The event of a task that has just been stored for the first time. */
  createdEvent(): TaskEvent {
    return this.event('created', this.props.createdAt);
  }

  /** Returns null when the task already is as requested: nothing happened. */
  change(changes: TaskChanges, now: Date): TaskChange | null {
    const { props } = this;
    const title = changes.title === undefined ? props.title : parseTitle(changes.title);
    const description =
      changes.description === undefined ? props.description : parseDescription(changes.description);
    const dueAt = changes.dueAt === undefined ? props.dueAt : parseDueAt(changes.dueAt);
    const status = changes.status ?? props.status;

    const statusChanged = status !== props.status;
    const detailsChanged =
      title !== props.title ||
      description !== props.description ||
      dueAt?.getTime() !== props.dueAt?.getTime();
    if (!statusChanged && !detailsChanged) return null;

    const at = this.notBeforeLastChange(now);
    const next = {
      ...props,
      title,
      description,
      dueAt,
      version: props.version + 1,
      updatedAt: at,
    };
    if (!statusChanged) return { task: new Task(next), event: null };

    const completed = status === 'COMPLETED';
    const task = new Task({ ...next, status, completedAt: completed ? at : null });
    return { task, event: task.event(completed ? 'completed' : 'reopened', at) };
  }

  /** Deletion also takes a version, so that consumers can order it. */
  delete(now: Date): TaskChange {
    const at = this.notBeforeLastChange(now);
    const task = new Task({
      ...this.props,
      version: this.props.version + 1,
      updatedAt: at,
      deletedAt: at,
    });
    return { task, event: task.event('deleted', at) };
  }

  /** The system clock can go back; a task completed before its creation would be invalid. */
  private notBeforeLastChange(now: Date): Date {
    return now < this.props.updatedAt ? this.props.updatedAt : now;
  }

  private event(type: TaskEventType, occurredAt: Date): TaskEvent {
    return { type, occurredAt, task: this.props };
  }
}

function parseTitle(value: string): string {
  const title = value.trim();
  if (title === '' || !isStorable(title, MAX_TITLE_LENGTH)) {
    throw new InvalidTaskError(
      `title must have between 1 and ${MAX_TITLE_LENGTH} valid characters`,
    );
  }
  return title;
}

function parseDescription(value: string | null): string | null {
  const description = value?.trim() || null;
  if (description && !isStorable(description, MAX_DESCRIPTION_LENGTH)) {
    throw new InvalidTaskError(
      `description must have at most ${MAX_DESCRIPTION_LENGTH} valid characters`,
    );
  }
  return description;
}

function parseDueAt(value: Date | null): Date | null {
  if (value && Number.isNaN(value.getTime())) {
    throw new InvalidTaskError('dueAt must be a valid date and time');
  }
  return value;
}

/** Counts code points, like PostgreSQL, which also cannot store NUL. */
function isStorable(text: string, maxLength: number): boolean {
  return [...text].length <= maxLength && !text.includes('\0');
}

export class InvalidTaskError extends AppError {
  readonly code = 'VALIDATION_ERROR';
}

export class TaskNotFoundError extends AppError {
  readonly code = 'TASK_NOT_FOUND';

  constructor() {
    super('Task not found');
  }
}
