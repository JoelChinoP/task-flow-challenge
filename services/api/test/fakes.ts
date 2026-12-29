import {
  type AccessToken,
  PasswordHasher,
  TokenService,
  UserRepository,
} from '../src/auth/application/ports.js';
import { EmailTakenError, type User } from '../src/auth/domain/user.js';
import { TaskRepository } from '../src/tasks/application/task.repository.js';
import type { Task, TaskChange, TaskEvent, TaskStatus } from '../src/tasks/domain/task.js';

export class InMemoryUserRepository extends UserRepository {
  readonly users: User[] = [];

  async insert(user: User): Promise<void> {
    if (await this.findByEmail(user.email)) throw new EmailTakenError();
    this.users.push(user);
  }
  async findByEmail(email: string): Promise<User | null> {
    return this.users.find((user) => user.email === email) ?? null;
  }
  async findById(id: string): Promise<User | null> {
    return this.users.find((user) => user.id === id) ?? null;
  }
}

export class FakePasswordHasher extends PasswordHasher {
  verifications = 0;

  async hash(password: string): Promise<string> {
    return `hashed:${password}`;
  }
  async verify(password: string, hash: string | null): Promise<boolean> {
    this.verifications++;
    return hash === `hashed:${password}`;
  }
}

export class FakeTokenService extends TokenService {
  async issue(userId: string): Promise<AccessToken> {
    return { value: `token:${userId}`, expiresInSeconds: 3600 };
  }
  async verify(token: string): Promise<string | null> {
    return token.startsWith('token:') ? token.slice('token:'.length) : null;
  }
}

export class InMemoryTaskRepository extends TaskRepository {
  readonly tasks: Task[] = [];
  readonly events: TaskEvent[] = [];

  async list(ownerId: string, status?: TaskStatus): Promise<Task[]> {
    return this.tasks
      .filter(({ props }) => props.ownerId === ownerId && (!status || props.status === status))
      .toReversed();
  }
  async insert({ task, event }: TaskChange): Promise<void> {
    this.tasks.push(task);
    this.events.push(event);
  }
  async update(
    id: string,
    ownerId: string,
    transition: (task: Task) => TaskChange | null,
  ): Promise<Task | null> {
    const index = this.indexOf(id, ownerId);
    const current = this.tasks[index];
    if (!current) return null;
    const change = transition(current);
    if (!change) return current;
    this.tasks[index] = change.task;
    this.events.push(change.event);
    return change.task;
  }
  async delete(
    id: string,
    ownerId: string,
    transition: (task: Task) => TaskEvent,
  ): Promise<boolean> {
    const [task] = this.tasks.splice(this.indexOf(id, ownerId) >>> 0, 1);
    if (task) this.events.push(transition(task));
    return task !== undefined;
  }

  private indexOf(id: string, ownerId: string): number {
    return this.tasks.findIndex(({ props }) => props.id === id && props.ownerId === ownerId);
  }
}
