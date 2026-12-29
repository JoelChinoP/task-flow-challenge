<script lang="ts">
  import RefreshCw from '@lucide/svelte/icons/refresh-cw';
  import { onMount, tick } from 'svelte';
  import { describeError } from '../lib/messages';
  import type { TaskFilter, TasksState } from '../state/tasks.svelte';
  import DeleteDialog from './DeleteDialog.svelte';
  import NewTaskForm from './NewTaskForm.svelte';
  import TaskItem from './TaskItem.svelte';

  let { tasks }: { tasks: TasksState } = $props();

  const FILTERS: { value: TaskFilter; label: string }[] = [
    { value: 'ALL', label: 'Todas' },
    { value: 'PENDING', label: 'Pendientes' },
    { value: 'COMPLETED', label: 'Completadas' },
  ];

  const EMPTY: Record<TaskFilter, string> = {
    ALL: 'Aún no tienes tareas. Escribe la primera arriba.',
    PENDING: 'No te queda ninguna tarea pendiente.',
    COMPLETED: 'Todavía no has completado ninguna tarea.',
  };

  const counts = $derived.by(() => {
    const completed = tasks.items.filter((task) => task.status === 'COMPLETED').length;
    const all = tasks.items.length;
    return { ALL: all, PENDING: all - completed, COMPLETED: completed };
  });

  let heading: HTMLHeadingElement | null = null;
  let dialog: DeleteDialog;

  onMount(() => heading?.focus());

  /** The control that started an action may be gone once it ends; do not leave focus nowhere. */
  async function keepFocus(action: Promise<void>) {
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

<section aria-labelledby="tasks-heading">
  <div class="mb-8 flex items-center justify-between gap-4">
    <h2
      class="text-4xl font-bold tracking-tight"
      id="tasks-heading"
      tabindex="-1"
      bind:this={heading}
    >
      Tus tareas
    </h2>
    <button
      class="btn btn-quiet max-sm:px-3"
      type="button"
      title="Recargar"
      aria-disabled={!tasks.canLoad}
      onclick={() => tasks.load()}
    >
      <RefreshCw size={18} aria-hidden="true" />
      <span class="max-sm:sr-only">Recargar</span>
    </button>
  </div>

  <NewTaskForm {tasks} />

  <fieldset class="mt-8 mb-3 flex flex-wrap gap-1">
    <legend class="sr-only">Filtrar tareas</legend>
    {#each FILTERS as { value, label } (value)}
      <label
        class="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full px-2.5 font-semibold text-muted hover:text-ink has-checked:bg-ink has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-action max-sm:text-sm sm:px-4"
      >
        <input class="sr-only" type="radio" name="filter" {value} bind:group={tasks.filter} />
        {label}
        {#if tasks.status === 'ready'}
          <span class="text-sm font-normal tabular-nums">{counts[value]}</span>
        {/if}
      </label>
    {/each}
  </fieldset>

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

  {#if tasks.status === 'failed' && tasks.loadError}
    <div class="message message-error" role="alert">
      <p class="mb-3">No se pudieron cargar las tareas. {describeError(tasks.loadError)}</p>
      <button class="btn btn-quiet" type="button" onclick={() => keepFocus(tasks.load())}>
        Reintentar
      </button>
    </div>
  {:else if tasks.status !== 'ready'}
    <p class="py-8 text-muted" role="status">Cargando tareas…</p>
  {:else if tasks.visible.length === 0}
    <p class="rounded-2xl border-2 border-dashed border-line px-6 py-12 text-center text-muted">
      {EMPTY[tasks.filter]}
    </p>
  {:else}
    <ul class="divide-y divide-line rounded-2xl bg-surface px-2 sm:px-3">
      {#each tasks.visible as task (task.id)}
        <TaskItem
          {task}
          busy={tasks.busy.has(task.id)}
          ontoggle={() =>
            keepFocus(tasks.setStatus(task, task.status === 'PENDING' ? 'COMPLETED' : 'PENDING'))
          }
          ondelete={() => dialog.open(task)}
        />
      {/each}
    </ul>
  {/if}

  <DeleteDialog bind:this={dialog} onconfirm={(task) => keepFocus(tasks.remove(task))} />
</section>
