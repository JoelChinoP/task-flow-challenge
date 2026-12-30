<script lang="ts">
  import TaskSort from './TaskSort.svelte';
  import CircleCheck from '@lucide/svelte/icons/circle-check';
  import X from '@lucide/svelte/icons/x';
  import { formatDate } from '../lib/format';
  import Plus from '@lucide/svelte/icons/plus';
  import Search from '@lucide/svelte/icons/search';
  import { onMount, tick } from 'svelte';
  import { flip } from 'svelte/animate';
  import { prefersReducedMotion } from 'svelte/motion';
  import { slide } from 'svelte/transition';
  import { describeError } from '../lib/messages';
  import type { Task, TaskCounts, TaskFilter } from '../api/types';
  import type { TasksState } from '../state/tasks.svelte';
  import DeleteDialog from './DeleteDialog.svelte';
  import Pagination from './Pagination.svelte';
  import TaskDialog from './TaskDialog.svelte';
  import TaskItem from './TaskItem.svelte';

  let { tasks }: { tasks: TasksState } = $props();

  const FILTERS: { value: TaskFilter; label: string; count: keyof TaskCounts; empty: string }[] = [
    {
      value: 'ALL',
      label: 'Todas',
      count: 'all',
      empty: 'Aún no tienes tareas. Crea la primera.',
    },
    {
      value: 'PENDING',
      label: 'Pendientes',
      count: 'pending',
      empty: 'No te queda ninguna tarea pendiente.',
    },
    { value: 'OVERDUE', label: 'Vencidas', count: 'overdue', empty: 'No tienes tareas vencidas.' },
    {
      value: 'COMPLETED',
      label: 'Completadas',
      count: 'completed',
      empty: 'Todavía no has completado ninguna tarea.',
    },
  ];

  const SEARCH_DELAY_MS = 300;

  const summary = $derived.by(() => {
    const { all, pending } = tasks.counts;
    if (tasks.status !== 'ready' || all === 0) return 'Organiza lo que tienes por hacer.';
    if (pending === 0) return 'Todo al día. No te queda nada pendiente.';
    return `Te ${pending === 1 ? 'queda' : 'quedan'} ${pending} de ${all} por resolver.`;
  });
  const empty = $derived(
    tasks.query.search
      ? `Ninguna tarea contiene «${tasks.query.search}» con este filtro.`
      : FILTERS.find(({ value }) => value === tasks.query.filter)?.empty,
  );
  const motion = $derived({ duration: tasks.animated && !prefersReducedMotion.current ? 220 : 0 });

  // A task becomes overdue while the page is open.
  let now = $state(new Date());
  $effect(() => {
    const timer = setInterval(() => (now = new Date()), 30_000);
    return () => clearInterval(timer);
  });

  let toolbar: HTMLDivElement;
  let viewport: HTMLDivElement;
  let searchTimer: ReturnType<typeof setTimeout> | undefined;

  function search(event: Event & { currentTarget: HTMLInputElement }) {
    const text = event.currentTarget.value.trim();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => tasks.show({ search: text }), SEARCH_DELAY_MS);
  }

  async function goTo(page: number) {
    await tasks.show({ page });
    toolbar.scrollIntoView({
      behavior: prefersReducedMotion.current ? 'instant' : 'smooth',
      block: 'start',
    });
  }

  let heading: HTMLHeadingElement | null = null;
  let deleteDialog: DeleteDialog;
  let taskDialog: TaskDialog;
  let details: HTMLDialogElement;
  let selected = $state.raw<Task | null>(null);

  $effect(() => {
    if (!tasks.announcement) return;
    const timeout = setTimeout(() => (tasks.announcement = ''), 3200);
    return () => clearTimeout(timeout);
  });

  /** Height of a row in the layout without scroll: `h-16` in the list below. */
  const ROW_REM = 4;

  function fitRows() {
    // Only that layout hides the overflow; elsewhere the page scrolls and its size is fixed.
    if (getComputedStyle(viewport).overflowY !== 'hidden') return tasks.fit(10);
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    tasks.fit(Math.max(1, Math.floor(viewport.clientHeight / (ROW_REM * rem))));
  }

  onMount(() => {
    heading?.focus();
    fitRows();
    void tasks.load();
    const observer = new ResizeObserver(fitRows);
    observer.observe(viewport);
    return () => observer.disconnect();
  });

  /** The control that started an action may be gone once it ends; do not leave focus nowhere. */
  async function keepFocus(action?: Promise<void>) {
    await tick();
    recoverFocus();
    await action;
    await tick();
    recoverFocus();
  }

  function recoverFocus() {
    if (document.activeElement === document.body) heading?.focus();
  }
</script>

<section class="desk:flex desk:h-full desk:flex-col" aria-labelledby="tasks-heading">
  <div class="grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-3">
    <div class="desk:flex desk:flex-wrap desk:items-baseline desk:gap-x-4">
      <h2
        class="text-2xl font-bold tracking-tight sm:text-4xl"
        id="tasks-heading"
        tabindex="-1"
        bind:this={heading}
      >
        Tus tareas
      </h2>
      <p class="mt-1 text-sm text-muted desk:mt-0">{summary}</p>
    </div>
    <button
      class="btn btn-primary max-sm:px-3"
      type="button"
      aria-disabled={!tasks.canCreate}
      onclick={() => tasks.canCreate && taskDialog.open(null)}
    >
      <Plus size={18} aria-hidden="true" />
      Nueva tarea
    </button>
    <div class="col-span-2 flex scroll-mt-24 flex-col gap-2 sm:flex-row" bind:this={toolbar}>
      <div class="relative flex-1">
        <Search class="absolute top-3 left-4 text-muted" size={20} aria-hidden="true" />
        <input
          class="field rounded-xl border-line pl-11 shadow-xs hover:border-control"
          type="search"
          placeholder="Buscar en tus tareas"
          aria-label="Buscar en tus tareas"
          maxlength="100"
          disabled={tasks.status === 'loading'}
          value={tasks.query.search}
          oninput={search}
        />
      </div>
      <TaskSort {tasks} />
    </div>
  </div>

  <fieldset
    class="my-3 grid min-w-0 grid-cols-2 gap-1 rounded-xl bg-pine/7 p-1 sm:grid-cols-[auto_auto_auto_auto]"
    disabled={tasks.status === 'loading'}
  >
    <legend class="sr-only">Filtrar tareas</legend>
    {#each FILTERS as { value, label, count } (value)}
      <label
        class="group flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-lg text-sm font-semibold text-muted hover:bg-white/50 hover:text-ink has-checked:bg-surface has-checked:text-action has-checked:shadow-sm has-focus-visible:outline-2 has-focus-visible:outline-action motion-safe:transition"
      >
        <input
          class="sr-only"
          type="radio"
          name="filter"
          {value}
          checked={tasks.query.filter === value}
          onchange={() => tasks.show({ filter: value })}
        />
        {label}
        {#if tasks.status === 'ready'}
          <span
            class="min-w-5 rounded-full bg-pine/7 px-1.5 text-xs leading-5 tabular-nums group-has-checked:bg-action group-has-checked:text-white motion-safe:transition-colors"
          >
            {tasks.counts[count]}
          </span>
        {/if}
      </label>
    {/each}
  </fieldset>

  <div class="pointer-events-none fixed inset-x-4 bottom-4 z-30 mx-auto max-w-md">
    <div role="status">
      {#if tasks.announcement && !tasks.notice}
        <p class="toast flex items-center gap-3 rounded-xl bg-pine px-4 py-3 text-white shadow-lg">
          <CircleCheck class="shrink-0 text-amber" size={20} aria-hidden="true" />
          <span class="truncate">{tasks.announcement}</span>
        </p>
      {/if}
    </div>
    <div role="alert">
      {#if tasks.notice}
        {const notice = $derived(tasks.notice)}
        <div
          class={[
            'toast message pointer-events-auto flex flex-wrap items-center gap-3 shadow-lg',
            notice.kind === 'failed' ? 'message-error' : 'message-info',
          ]}
        >
          {#if notice.kind === 'failed'}
            <p class="min-w-0 wrap-anywhere">
              No se pudo cambiar «{notice.title}». {describeError(notice.error)}
            </p>
            <button class="btn btn-quiet" type="button" onclick={() => keepFocus(notice.retry())}>
              Reintentar
            </button>
          {:else}
            <p class="min-w-0 wrap-anywhere">
              «{notice.title}» ya no existe y se ha quitado de la lista.
            </p>
          {/if}
          <button
            type="button"
            aria-label="Cerrar aviso"
            class="ml-auto grid size-11 cursor-pointer place-items-center rounded-full hover:bg-pine/10"
            onclick={() => {
              tasks.notice = null;
              heading?.focus();
            }}
          >
            <X size={18} />
          </button>
        </div>
      {/if}
    </div>
  </div>

  <div class="desk:min-h-0 desk:flex-1 desk:overflow-hidden" bind:this={viewport}>
    {#if tasks.status === 'failed' && tasks.loadError}
      <div class="message message-error" role="alert">
        <p class="mb-3">No se pudieron cargar las tareas. {describeError(tasks.loadError)}</p>
        <button class="btn btn-quiet" type="button" onclick={() => keepFocus(tasks.load())}>
          Reintentar
        </button>
      </div>
    {:else if tasks.status !== 'ready'}
      <p class="sr-only" role="status">Cargando tareas…</p>
      <div aria-hidden="true" class="rounded-2xl bg-surface px-4 motion-safe:animate-pulse">
        {#each Array(tasks.pageSize) as _, index (index)}
          <div class="flex h-16 items-center gap-4 border-line not-last:border-b">
            <span class="size-7 rounded-full bg-canvas"></span>
            <div class="flex-1 space-y-2">
              <div class="h-3 w-3/5 rounded bg-canvas"></div>
              <div class="h-2 w-1/3 rounded bg-canvas"></div>
            </div>
          </div>
        {/each}
      </div>
    {:else if tasks.items.length === 0 && tasks.total === 0}
      <p class="rounded-2xl border-2 border-dashed border-line px-6 py-12 text-center text-muted">
        {empty}
      </p>
    {:else}
      <!-- The delay keeps quick answers from flickering. -->
      <ul
        class={[
          'rounded-2xl bg-surface px-2 shadow-xs motion-safe:transition-opacity sm:px-3',
          tasks.switching && 'opacity-50 delay-150',
        ]}
        aria-busy={tasks.switching}
      >
        {#each tasks.items as task (task.id)}
          <li
            class="border-line not-last:border-b desk:flex desk:h-16 desk:flex-col desk:justify-center"
            aria-busy={tasks.busy.has(task.id)}
            animate:flip={motion}
            transition:slide={motion}
            onoutroend={() => keepFocus()}
          >
            <TaskItem
              {task}
              busy={tasks.busy.has(task.id)}
              {now}
              onview={async () => {
                selected = task;
                await tick();
                details.showModal();
              }}
              ontoggle={() =>
                keepFocus(
                  tasks.change(task, {
                    status: task.status === 'PENDING' ? 'COMPLETED' : 'PENDING',
                  }),
                )
              }
              onedit={() => taskDialog.open(task)}
              ondelete={() => deleteDialog.open(task)}
            />
          </li>
        {/each}
      </ul>
    {/if}
  </div>
  <!-- Always there in the layout without scroll, so that the room for rows does not change. -->
  <div class={tasks.pages === 1 ? 'hidden desk:block' : ''}>
    <Pagination page={tasks.query.page} pages={tasks.pages} onchange={goTo} />
  </div>

  <dialog
    class="m-auto w-[calc(100%-2rem)] max-w-lg rounded-2xl bg-surface p-6 text-ink backdrop:bg-pine/60"
    bind:this={details}
    aria-labelledby="detail-title"
    onclose={() => (selected = null)}
  >
    {#if selected}
      <div class="flex items-center justify-between gap-3">
        <span
          class={[
            'chip text-sm',
            selected.completedAt ? 'bg-action-soft text-action-dark' : 'bg-amber-soft text-ink',
          ]}
        >
          {selected.completedAt ? 'Completada' : 'Pendiente'}
        </span>
        <button
          type="button"
          aria-label="Cerrar detalles"
          class="grid size-11 cursor-pointer place-items-center rounded-full hover:bg-canvas"
          onclick={() => details.close()}
        >
          <X size={20} />
        </button>
      </div>
      <h2 id="detail-title" class="mt-3 text-2xl font-bold wrap-anywhere">{selected.title}</h2>
      <p class="my-5 wrap-anywhere whitespace-pre-wrap">
        {selected.description || 'Sin descripción'}
      </p>
      <dl class="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 border-t border-line pt-4 text-sm">
        <dt class="text-muted">Creación</dt>
        <dd>{formatDate(selected.createdAt)}</dd>
        <dt class="text-muted">Vencimiento</dt>
        <dd>{selected.dueAt ? formatDate(selected.dueAt) : 'Sin fecha'}</dd>
        {#if selected.completedAt}
          <dt class="text-muted">Completada</dt>
          <dd>{formatDate(selected.completedAt)}</dd>
        {/if}
      </dl>
    {/if}
  </dialog>
  <TaskDialog
    bind:this={taskDialog}
    {tasks}
    onedit={(task, details) => keepFocus(tasks.change(task, details))}
  />
  <DeleteDialog bind:this={deleteDialog} onconfirm={(task) => keepFocus(tasks.remove(task))} />
</section>
