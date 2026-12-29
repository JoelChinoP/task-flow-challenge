<script lang="ts">
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import Plus from '@lucide/svelte/icons/plus';
  import Search from '@lucide/svelte/icons/search';
  import { onMount, tick } from 'svelte';
  import { flip } from 'svelte/animate';
  import { prefersReducedMotion } from 'svelte/motion';
  import { slide } from 'svelte/transition';
  import { describeError } from '../lib/messages';
  import type { TaskCounts, TaskFilter, TaskQuery } from '../api/types';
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
  <!-- Title, search and button share a line when there is room, which leaves more for the rows. -->
  <div class="grid grid-cols-[1fr_auto] items-center gap-4 xl:grid-cols-[auto_minmax(0,1fr)_auto]">
    <h2
      class="text-2xl font-bold tracking-tight sm:text-4xl"
      id="tasks-heading"
      tabindex="-1"
      bind:this={heading}
    >
      Tus tareas
    </h2>
    <button
      class="btn btn-primary xl:order-last"
      type="button"
      aria-disabled={!tasks.canCreate}
      onclick={() => tasks.canCreate && taskDialog.open(null)}
    >
      <Plus size={18} aria-hidden="true" />
      Nueva tarea
    </button>
    <div
      class="col-span-2 flex scroll-mt-24 flex-col gap-3 sm:flex-row xl:col-span-1"
      bind:this={toolbar}
    >
      <div class="relative flex-1">
        <Search class="absolute top-3 left-4 text-muted" size={20} aria-hidden="true" />
        <input
          class="field rounded-full pl-11"
          type="search"
          placeholder="Buscar en tus tareas"
          aria-label="Buscar en tus tareas"
          maxlength="100"
          disabled={tasks.status === 'loading'}
          value={tasks.query.search}
          oninput={search}
        />
      </div>
      <div class="relative">
        <select
          class="field cursor-pointer appearance-none rounded-full pr-11"
          aria-label="Ordenar"
          disabled={tasks.status === 'loading'}
          value={tasks.query.sort}
          onchange={(event) => tasks.show({ sort: event.currentTarget.value as TaskQuery['sort'] })}
        >
          <option value="recent">Más recientes primero</option>
          <option value="due">Próximas a vencer primero</option>
        </select>
        <ChevronDown
          class="pointer-events-none absolute top-3 right-4 text-muted"
          size={20}
          aria-hidden="true"
        />
      </div>
    </div>
  </div>

  <!-- Reversed so that the summary goes above the filters when both do not fit. -->
  <div class="my-3 flex flex-wrap-reverse items-center justify-between gap-x-4 gap-y-2">
    <fieldset class="flex flex-wrap gap-1" disabled={tasks.status === 'loading'}>
      <legend class="sr-only">Filtrar tareas</legend>
      {#each FILTERS as { value, label, count } (value)}
        <label
          class="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full px-2.5 font-semibold text-muted hover:text-ink has-checked:bg-ink has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-action max-sm:text-sm sm:px-4"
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
            <span class="text-sm font-normal tabular-nums">{tasks.counts[count]}</span>
          {/if}
        </label>
      {/each}
    </fieldset>
    <p class="text-muted">{summary}</p>
  </div>

  <p class="sr-only" role="status">{tasks.announcement}</p>

  <div role="alert">
    {#if tasks.notice}
      {const notice = $derived(tasks.notice)}
      <div
        class={[
          'message mb-4 flex flex-wrap items-center justify-between gap-3',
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
      </div>
    {/if}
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
      <p class="py-8 text-muted" role="status">Cargando tareas…</p>
    {:else if tasks.items.length === 0 && tasks.total === 0}
      <p class="rounded-2xl border-2 border-dashed border-line px-6 py-12 text-center text-muted">
        {empty}
      </p>
    {:else}
      <!-- The delay keeps quick answers from flickering. -->
      <ul
        class={[
          'rounded-2xl bg-surface px-2 transition-opacity sm:px-3',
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

  <TaskDialog
    bind:this={taskDialog}
    {tasks}
    onedit={(task, details) => keepFocus(tasks.change(task, details))}
  />
  <DeleteDialog bind:this={deleteDialog} onconfirm={(task) => keepFocus(tasks.remove(task))} />
</section>
