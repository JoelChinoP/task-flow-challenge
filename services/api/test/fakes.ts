import { randomUUID } from 'node:crypto';
import {
  type AccessToken,
  PasswordHasher,
  TokenService,
  UserRepository,
} from '../src/auth/application/ports.js';
import { EmailTakenError, type NewUser, type User } from '../src/auth/domain/user.js';
import {
  type TaskPage,
  type TaskQuery,
  TaskRepository,
} from '../src/tasks/application/task.repository.js';
import { type NewTask, Task, type TaskChange, type TaskEvent } from '../src/tasks/domain/task.js';

export class InMemoryUserRepository extends UserRepository {
  readonly users: User[] = [];

  async insert(newUser: NewUser): Promise<User> {
    if (await this.findByEmail(newUser.email)) throw new EmailTakenError();
    const user = { id: randomUUID(), ...newUser };
    this.users.push(user);
    return user;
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

  /** Only the status filter: the rest is SQL, covered by the integration tests. */
  async list(ownerId: string, { status, page }: TaskQuery): Promise<TaskPage> {
    const own = this.tasks.filter(({ props }) => props.ownerId === ownerId && !props.deletedAt);
    const items = own.filter(({ props }) => !status || props.status === status).toReversed();
    const completed = own.filter(({ props }) => props.status === 'COMPLETED').length;
    const counts = { all: own.length, pending: own.length - completed, overdue: 0, completed };
    return { items, page, total: items.length, counts };
  }
  async insert(newTask: NewTask): Promise<Task> {
    const task = Task.restore({ id: randomUUID(), ...newTask });
    this.tasks.push(task);
    this.events.push(task.createdEvent());
    return task;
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
    if (change.event) this.events.push(change.event);
    return change.task;
  }

  private indexOf(id: string, ownerId: string): number {
    return this.tasks.findIndex(
      ({ props }) => props.id === id && props.ownerId === ownerId && !props.deletedAt,
    );
  }
}
