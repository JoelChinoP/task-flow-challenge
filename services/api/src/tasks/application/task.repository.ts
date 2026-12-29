import type { NewTask, Task, TaskChange, TaskStatus } from '../domain/task.js';

/**
 * Every write stores the task and its event, if it has one, atomically: both or neither.
 * Every lookup is scoped to the owner and skips deleted tasks: a foreign or deleted
 * task looks like a missing one.
 */
export abstract class TaskRepository {
  /** Most recent first. */
  abstract list(ownerId: string, status?: TaskStatus): Promise<Task[]>;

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
