import { SvelteSet } from 'svelte/reactivity';
import type { TasksApi } from '../api/client';
import { toApiError, type ApiError } from '../api/errors';
import type { Task, TaskChanges, TaskDetails, TaskStatus } from '../api/types';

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
  readonly canCreate = $derived(this.status === 'ready' && !this.creating);

  readonly counts = $derived.by(() => {
    const completed = this.items.filter((task) => task.status === 'COMPLETED').length;
    return { ALL: this.items.length, PENDING: this.items.length - completed, COMPLETED: completed };
  });

  readonly #api: TasksApi;
  readonly #onsync: () => void;
  /** Grows when a change starts and when it ends, to spot lists that may not include it. */
  #changes = 0;

  constructor(api: TasksApi, onsync: () => void) {
    this.#api = api;
    this.#onsync = onsync;
  }

  async load(): Promise<void> {
    if (this.status === 'loading') return;
    this.status = 'loading';
    this.loadError = null;
    try {
      this.items = await this.#api.list();
      this.status = 'ready';
    } catch (error) {
      this.loadError = toApiError(error);
      this.status = 'failed';
    }
  }

  /**
   * Brings the list up to date without a loading state. Rows are keyed by id, so only what
   * differs from the server changes on screen.
   */
  async sync(): Promise<void> {
    if (this.status !== 'ready') return;
    const changes = this.#changes;
    try {
      const items = await this.#api.list();
      const outdated = changes !== this.#changes || this.creating || this.busy.size > 0;
      if (!outdated) this.items = items;
    } catch {
      // The current list is still valid; the next sync will try again.
    }
    this.#onsync();
  }

  /** Resolves to whether the task was created, so the form knows if it can be cleared. */
  async create(details: TaskDetails): Promise<boolean> {
    if (!this.canCreate) return false;
    this.creating = true;
    this.#changes++;
    this.createError = null;
    try {
      const task = await this.#api.create(details);
      this.items = [task, ...this.items.filter((item) => item.id !== task.id)];
      if (this.filter === 'COMPLETED') this.filter = 'ALL';
      this.announcement = `Tarea creada: ${task.title}`;
      return true;
    } catch (error) {
      this.createError = toApiError(error);
      return false;
    } finally {
      this.creating = false;
      this.#changes++;
      void this.sync();
    }
  }

  change(task: Task, changes: TaskChanges): Promise<void> {
    return this.#run(
      task,
      async () => {
        const updated = await this.#api.change(task.id, changes);
        this.items = this.items.map((item) => (item.id === updated.id ? updated : item));
        this.announcement = `Tarea ${describeChange(changes)}: ${updated.title}`;
      },
      () => this.change(task, changes),
    );
  }

  remove(task: Task): Promise<void> {
    return this.#run(
      task,
      async () => {
        await this.#api.remove(task.id);
        this.#drop(task);
        this.announcement = `Tarea eliminada: ${task.title}`;
      },
      () => this.remove(task),
    );
  }

  async #run(task: Task, apply: () => Promise<void>, retry: () => Promise<void>): Promise<void> {
    if (this.status !== 'ready' || this.busy.has(task.id)) return;
    this.busy.add(task.id);
    this.#changes++;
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
      this.#changes++;
      void this.sync();
    }
  }

  #drop(task: Task): void {
    this.items = this.items.filter((item) => item.id !== task.id);
  }
}

function describeChange({ status }: TaskChanges): string {
  if (!status) return 'actualizada';
  return status === 'COMPLETED' ? 'completada' : 'reabierta';
}
