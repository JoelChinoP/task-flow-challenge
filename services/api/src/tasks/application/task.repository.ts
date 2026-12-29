import type { Task, TaskChange, TaskEvent, TaskStatus } from '../domain/task.js';

/**
 * Every write stores the task and its event atomically: both or neither.
 * Every lookup is scoped to the owner; a foreign task looks like a missing one.
 */
export abstract class TaskRepository {
  /** Most recent first. */
  abstract list(ownerId: string, status?: TaskStatus): Promise<Task[]>;

  abstract insert(change: TaskChange): Promise<void>;

  /**
   * Runs `transition` on the current task while no one else can change it, and
   * stores the result. Returns the resulting task, or null if it was not found.
   */
  abstract update(
    id: string,
    ownerId: string,
    transition: (task: Task) => TaskChange | null,
  ): Promise<Task | null>;

  /** Like `update`, but removes the task. Returns false if it was not found. */
  abstract delete(
    id: string,
    ownerId: string,
    transition: (task: Task) => TaskEvent,
  ): Promise<boolean>;
}
