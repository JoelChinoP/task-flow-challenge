import { AppError } from '../../shared/app-error.js';

export const TASK_STATUSES = ['PENDING', 'COMPLETED'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const MAX_TITLE_LENGTH = 200;

export interface TaskProps {
  id: string;
  ownerId: string;
  title: string;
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
  event: TaskEvent;
}

/** Immutable. Each transition returns the new state and the event that describes it. */
export class Task {
  private constructor(readonly props: Readonly<TaskProps>) {}

  static create(ownerId: string, title: string, now: Date): NewTask {
    return {
      ownerId,
      title: parseTitle(title),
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
    return this.withEvent('created', this.props.createdAt).event;
  }

  /** Returns null when the task already has that status: nothing happened. */
  changeStatus(status: TaskStatus, now: Date): TaskChange | null {
    if (status === this.props.status) return null;
    const completed = status === 'COMPLETED';
    const at = this.notBeforeLastChange(now);
    return new Task({
      ...this.props,
      status,
      version: this.props.version + 1,
      updatedAt: at,
      completedAt: completed ? at : null,
    }).withEvent(completed ? 'completed' : 'reopened', at);
  }

  /** Deletion also takes a version, so that consumers can order it. */
  delete(now: Date): TaskChange {
    const at = this.notBeforeLastChange(now);
    return new Task({
      ...this.props,
      version: this.props.version + 1,
      updatedAt: at,
      deletedAt: at,
    }).withEvent('deleted', at);
  }

  /** The system clock can go back; a task completed before its creation would be invalid. */
  private notBeforeLastChange(now: Date): Date {
    return now < this.props.updatedAt ? this.props.updatedAt : now;
  }

  private withEvent(type: TaskEventType, occurredAt: Date): TaskChange {
    return { task: this, event: { type, occurredAt, task: this.props } };
  }
}

function parseTitle(value: string): string {
  const title = value.trim();
  // Counted in code points, like PostgreSQL, which also cannot store NUL.
  const length = [...title].length;
  if (length < 1 || length > MAX_TITLE_LENGTH || title.includes('\0')) {
    throw new InvalidTitleError();
  }
  return title;
}

export class InvalidTitleError extends AppError {
  readonly code = 'VALIDATION_ERROR';

  constructor() {
    super(`title must have between 1 and ${MAX_TITLE_LENGTH} valid characters`);
  }
}

export class TaskNotFoundError extends AppError {
  readonly code = 'TASK_NOT_FOUND';

  constructor() {
    super('Task not found');
  }
}
