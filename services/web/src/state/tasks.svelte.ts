import { SvelteSet } from 'svelte/reactivity';
import type { TasksApi } from '../api/client';
import { toApiError, type ApiError } from '../api/errors';
import type { Task, TaskStatus } from '../api/types';

export type TaskFilter = 'ALL' | TaskStatus;

export type TaskNotice =
  | { kind: 'missing'; title: string }
  | { kind: 'failed'; title: string; error: ApiError; retry: () => Promise<void> };

export class TasksState {
  items = $state.raw<Task[]>([]);
  filter = $state<TaskFilter>('ALL');
  status = $state<'idle' | 'loading' | 'ready' | 'failed'>('idle');
  loadError = $state.raw<ApiError | null>(null);
  creating = $state(false);
  createError = $state.raw<ApiError | null>(null);
  notice = $state.raw<TaskNotice | null>(null);
  /** Last successful change, for screen readers. */
  announcement = $state('');
  readonly busy = new SvelteSet<string>();

  readonly visible = $derived(
    this.filter === 'ALL' ? this.items : this.items.filter((task) => task.status === this.filter),
  );
  /** A list requested during a change could arrive without it, so the two never overlap. */
  readonly canLoad = $derived(this.status !== 'loading' && !this.creating && this.busy.size === 0);
  readonly canCreate = $derived(this.status === 'ready' && !this.creating);

  readonly #api: TasksApi;

  constructor(api: TasksApi) {
    this.#api = api;
  }

  async load(): Promise<void> {
    if (!this.canLoad) return;
    this.status = 'loading';
    this.loadError = null;
    this.createError = null;
    this.notice = null;
    try {
      this.items = await this.#api.list();
      this.status = 'ready';
    } catch (error) {
      this.loadError = toApiError(error);
      this.status = 'failed';
    }
  }

  /** Resolves to whether the task was created, so the form knows if it can clear the title. */
  async create(title: string): Promise<boolean> {
    if (!this.canCreate) return false;
    this.creating = true;
    this.createError = null;
    try {
      const task = await this.#api.create(title);
      this.items = [task, ...this.items];
      if (this.filter === 'COMPLETED') this.filter = 'ALL';
      this.announcement = `Tarea creada: ${task.title}`;
      return true;
    } catch (error) {
      this.createError = toApiError(error);
      return false;
    } finally {
      this.creating = false;
    }
  }

  setStatus(task: Task, status: TaskStatus): Promise<void> {
    return this.#change(
      task,
      async () => {
        const updated = await this.#api.setStatus(task.id, status);
        this.items = this.items.map((item) => (item.id === updated.id ? updated : item));
        this.announcement = `Tarea ${status === 'COMPLETED' ? 'completada' : 'reabierta'}: ${task.title}`;
      },
      () => this.setStatus(task, status),
    );
  }

  remove(task: Task): Promise<void> {
    return this.#change(
      task,
      async () => {
        await this.#api.remove(task.id);
        this.#drop(task);
        this.announcement = `Tarea eliminada: ${task.title}`;
      },
      () => this.remove(task),
    );
  }

  async #change(task: Task, apply: () => Promise<void>, retry: () => Promise<void>): Promise<void> {
    if (this.status !== 'ready' || this.busy.has(task.id)) return;
    this.busy.add(task.id);
    this.notice = null;
    try {
      await apply();
    } catch (cause) {
      const error = toApiError(cause);
      if (error.code === 'TASK_NOT_FOUND') {
        this.#drop(task);
        this.notice = { kind: 'missing', title: task.title };
      } else {
        this.notice = { kind: 'failed', title: task.title, error, retry };
      }
    } finally {
      this.busy.delete(task.id);
    }
  }

  #drop(task: Task): void {
    this.items = this.items.filter((item) => item.id !== task.id);
  }
}
