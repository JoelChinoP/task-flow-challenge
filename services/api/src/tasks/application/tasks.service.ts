import { Injectable } from '@nestjs/common';
import { Task, TaskNotFoundError, type TaskStatus } from '../domain/task.js';
import { TaskRepository } from './task.repository.js';

@Injectable()
export class TasksService {
  constructor(private readonly tasks: TaskRepository) {}

  list(ownerId: string, status?: TaskStatus): Promise<Task[]> {
    return this.tasks.list(ownerId, status);
  }

  async create(ownerId: string, title: string): Promise<Task> {
    const change = Task.create(ownerId, title, new Date());
    await this.tasks.insert(change);
    return change.task;
  }

  async changeStatus(ownerId: string, id: string, status: TaskStatus): Promise<Task> {
    const task = await this.tasks.update(id, ownerId, (current) =>
      current.changeStatus(status, new Date()),
    );
    if (!task) throw new TaskNotFoundError();
    return task;
  }

  async delete(ownerId: string, id: string): Promise<void> {
    const deleted = await this.tasks.delete(id, ownerId, (current) => current.delete(new Date()));
    if (!deleted) throw new TaskNotFoundError();
  }
}
