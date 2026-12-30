import { SvelteSet } from 'svelte/reactivity';
import type { TasksApi } from '../api/client';
import { toApiError, type ApiError } from '../api/errors';
import type { Task, TaskChanges, TaskCounts, TaskDetails, TaskQuery } from '../api/types';

/** The newest tasks, where one that has just been created comes first. */
const DEFAULT_QUERY: TaskQuery = { filter: 'ALL', search: '', sort: 'recent', page: 1 };

export type TaskNotice =
  | { kind: 'missing'; title: string }
  | { kind: 'failed'; title: string; error: ApiError; retry: () => Promise<void> };

/** One page of the tasks on the server. Filters, order and pages are resolved there. */
export class TasksState {
  items = $state.raw<Task[]>([]);
  query = $state.raw(DEFAULT_QUERY);
  pageSize = $state(10);
  /** Tasks that match the query, in all its pages. */
  total = $state(0);
  /** Every task of the user, whatever the query. */
  counts = $state.raw<TaskCounts>({ all: 0, pending: 0, overdue: 0, completed: 0 });

  status = $state<'idle' | 'loading' | 'ready' | 'failed'>('idle');
  loadError = $state.raw<ApiError | null>(null);
  /** Another view was requested; the previous one stays on screen until it arrives. */
  switching = $state(false);
  /** Rows move one by one after a change, but not when the whole view is replaced. */
  animated = $state(false);
  creating = $state(false);
  createError = $state.raw<ApiError | null>(null);
  notice = $state.raw<TaskNotice | null>(null);
  /** Last successful change, announced by the status toast. */
  announcement = $state('');
  readonly busy = new SvelteSet<string>();

  readonly pages = $derived(Math.max(1, Math.ceil(this.total / this.pageSize)));
  readonly canCreate = $derived(this.status === 'ready' && !this.creating);

  readonly #api: TasksApi;
  readonly #onsync: () => void;
  #requests = 0;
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
      await this.#fetch();
      this.status = 'ready';
    } catch (error) {
      this.#fail(error);
    }
  }

  /** Changes the filter, search or order, which go back to the first page, or the page. */
  async show(changes: Partial<TaskQuery>): Promise<void> {
    this.query = { ...this.query, page: 1, ...changes };
    if (this.status !== 'ready') return;
    this.switching = true;
    this.animated = false;
    try {
      await this.#fetch();
    } catch (error) {
      this.#fail(error);
    }
  }

  /** Adapts the page to the rows that fit, staying around the same tasks. */
  fit(pageSize: number): void {
    if (pageSize === this.pageSize) return;
    const firstRow = (this.query.page - 1) * this.pageSize;
    this.pageSize = pageSize;
    this.query = { ...this.query, page: Math.floor(firstRow / pageSize) + 1 };
    if (this.switching) void this.show(this.query);
    else void this.sync();
  }

  /**
   * Brings the current page up to date without a loading state. Rows are keyed by id, so only
   * what differs from the server changes on screen.
   */
  async sync(): Promise<void> {
    if (this.status !== 'ready' || this.switching) return;
    this.animated = true;
    try {
      await this.#fetch();
      this.#onsync();
    } catch {
      // The current list is still valid; the next sync will try again.
    }
  }

  /** Resolves to whether the task was created, so the form knows if it can be cleared. */
  async create(details: TaskDetails): Promise<boolean> {
    if (!this.canCreate) return false;
    this.creating = true;
    this.notice = null;
    this.announcement = '';
    this.#changes++;
    this.createError = null;
    try {
      const task = await this.#api.create(details);
      this.query = DEFAULT_QUERY;
      this.animated = true;
      this.items = [task, ...this.items.filter((item) => item.id !== task.id)];
      this.announcement = `Tarea creada: ${task.title}`;
      return true;
    } catch (error) {
      this.createError = toApiError(error);
      return false;
    } finally {
      this.creating = false;
      this.#afterChange();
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
    this.announcement = '';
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
      this.#afterChange();
    }
  }

  #afterChange(): void {
    this.#changes++;
    // A view requested during the change may not include it, so it is requested again.
    if (this.switching) void this.show(this.query).then(this.#onsync);
    else void this.sync();
  }

  /** Only the last request counts, and only if no change happened meanwhile. */
  async #fetch(): Promise<void> {
    const request = ++this.#requests;
    const changes = this.#changes;
    const isCurrent = () => request === this.#requests;
    try {
      const { items, page, total, counts } = await this.#api.list(this.query, this.pageSize);
      // The change that made it outdated asks for the list again when it ends.
      if (!isCurrent() || changes !== this.#changes) return;
      this.items = items;
      this.total = total;
      this.counts = counts;
      this.query = { ...this.query, page };
      this.switching = false;
    } catch (error) {
      if (isCurrent()) throw error;
    }
  }

  #fail(error: unknown): void {
    this.loadError = toApiError(error);
    this.status = 'failed';
    this.switching = false;
  }

  #drop(task: Task): void {
    this.items = this.items.filter((item) => item.id !== task.id);
  }
}

function describeChange({ status }: TaskChanges): string {
  if (!status) return 'actualizada';
  return status === 'COMPLETED' ? 'completada' : 'reabierta';
}
