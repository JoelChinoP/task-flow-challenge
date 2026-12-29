import { Injectable } from '@nestjs/common';
import {
  InvalidTaskError,
  Task,
  TaskNotFoundError,
  type TaskChanges,
  type TaskDetails,
} from '../domain/task.js';
import { type TaskPage, type TaskQuery, TaskRepository } from './task.repository.js';

@Injectable()
export class TasksService {
  constructor(private readonly tasks: TaskRepository) {}

  list(ownerId: string, query: TaskQuery): Promise<TaskPage> {
    return this.tasks.list(ownerId, query, new Date());
  }

  create(ownerId: string, details: TaskDetails): Promise<Task> {
    return this.tasks.insert(Task.create(ownerId, details, new Date()));
  }

  async change(ownerId: string, id: string, changes: TaskChanges): Promise<Task> {
    if (Object.values(changes).every((value) => value === undefined)) {
      throw new InvalidTaskError('at least one property to change is required');
    }
    const task = await this.tasks.update(id, ownerId, (current) =>
      current.change(changes, new Date()),
    );
    if (!task) throw new TaskNotFoundError();
    return task;
  }

  async delete(ownerId: string, id: string): Promise<void> {
    const deleted = await this.tasks.update(id, ownerId, (current) => current.delete(new Date()));
    if (!deleted) throw new TaskNotFoundError();
  }
}
