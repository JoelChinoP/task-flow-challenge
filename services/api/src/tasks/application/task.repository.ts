import type { NewTask, Task, TaskChange, TaskStatus } from '../domain/task.js';

export interface TaskQuery {
  status?: TaskStatus | undefined;
  /** Only pending tasks whose due date has passed. */
  overdue: boolean;
  /** Text in the title or the description, ignoring case. */
  search?: string | undefined;
  /** `due`: closest due date first and tasks without one last. */
  sort: 'recent' | 'due';
  page: number;
  pageSize: number;
}

export interface TaskPage {
  items: Task[];
  /** The last page when the requested one does not exist. */
  page: number;
  /** Tasks that match the query, in all its pages. */
  total: number;
  /** Every task of the owner, whatever the query. */
  counts: { all: number; pending: number; overdue: number; completed: number };
}

/**
 * Every write stores the task and its event, if it has one, atomically: both or neither.
 * Every lookup is scoped to the owner and skips deleted tasks: a foreign or deleted
 * task looks like a missing one.
 */
export abstract class TaskRepository {
  abstract list(ownerId: string, query: TaskQuery, now: Date): Promise<TaskPage>;

  abstract insert(task: NewTask): Promise<Task>;

  /**
   * Runs `transition` on the current task while no one else can change it, and
   * stores the result. Returns the resulting task, or null if it was not found.
   */
  abstract update(
    id: string,
    ownerId: string,
    transition: (task: Task) => TaskChange | null,
  ): Promise<Task | null>;
}
