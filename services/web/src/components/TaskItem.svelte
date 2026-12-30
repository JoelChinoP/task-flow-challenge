<script lang="ts">
  import Check from '@lucide/svelte/icons/check';
  import CalendarDays from '@lucide/svelte/icons/calendar-days';
  import LoaderCircle from '@lucide/svelte/icons/loader-circle';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Timer from '@lucide/svelte/icons/timer';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import type { Task } from '../api/types';
  import { describeDueDate, formatDate, formatDuration } from '../lib/format';

  interface Props {
    task: Task;
    busy: boolean;
    now: Date;
    ontoggle: () => void;
    onview: () => void;
    onedit: () => void;
    ondelete: () => void;
  }

  let { task, busy, now, ontoggle, onview, onedit, ondelete }: Props = $props();

  const completed = $derived(task.status === 'COMPLETED');
  const action = $derived(completed ? 'Reabrir' : 'Completar');
  const date = $derived(task.completedAt ?? task.createdAt);
  const due = $derived(task.dueAt === null || completed ? null : describeDueDate(task.dueAt, now));
  /** Seconds from creation to completion: what the report averages. */
  const resolution = $derived(
    task.completedAt === null
      ? null
      : (Date.parse(task.completedAt) - Date.parse(task.createdAt)) / 1000,
  );
</script>

<div class="flex items-center gap-2 py-3 desk:py-0">
  <button
    class="group grid size-11 shrink-0 cursor-pointer place-items-center rounded-full aria-disabled:cursor-default"
    type="button"
    title={action}
    aria-disabled={busy}
    aria-label={`${action} «${task.title}»`}
    onclick={() => !busy && ontoggle()}
  >
    <span
      class={[
        'grid size-7 place-items-center rounded-full border-2 motion-safe:transition-colors',
        completed
          ? 'border-action bg-action text-white'
          : 'border-control text-transparent group-hover:border-action group-hover:text-action',
      ]}
    >
      {#if busy}
        <LoaderCircle
          class={['motion-safe:animate-spin', !completed && 'text-action']}
          size={16}
          strokeWidth={3}
        />
      {:else}
        <Check size={16} strokeWidth={3} />
      {/if}
    </span>
  </button>

  <div class="min-w-0 flex-1 py-1 desk:py-0">
    <!-- The title opens the full text without entering edit mode. -->
    <div class="desk:flex desk:items-baseline desk:gap-3">
      <button
        type="button"
        onclick={onview}
        aria-label={`Ver detalles de «${task.title}»`}
        class={[
          'cursor-pointer text-left text-lg leading-snug font-semibold wrap-anywhere underline-offset-4 hover:text-action hover:underline desk:line-clamp-1 desk:max-w-3/5 desk:shrink-0 desk:only:max-w-full',
          completed && 'text-muted',
        ]}
        title={task.title}
      >
        {task.title}
      </button>
      {#if task.description}
        <p
          class="mt-1 line-clamp-3 wrap-anywhere whitespace-pre-line text-muted desk:line-clamp-1 desk:leading-snug desk:whitespace-normal"
        >
          {task.description}
        </p>
      {/if}
    </div>
    <p class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted desk:mt-1">
      {#if resolution === null}
        {#if due}
          <span
            class={['chip', due.overdue ? 'bg-danger-soft text-danger' : 'bg-amber-soft text-ink']}
          >
            <CalendarDays size={14} aria-hidden="true" />
            {due.text}
          </span>
        {:else}
          <span class="chip bg-amber-soft text-ink">Pendiente</span>
        {/if}
        <span>Creada el <time datetime={date}>{formatDate(date)}</time></span>
      {:else}
        <span class="chip bg-action-soft text-action-dark">
          <Timer size={14} aria-hidden="true" />
          Resuelta en {formatDuration(resolution).toLowerCase()}
        </span>
        <time datetime={date}>{formatDate(date)}</time>
      {/if}
    </p>
  </div>

  <div class="flex shrink-0 max-sm:flex-col">
    <button
      class="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-muted not-aria-disabled:hover:bg-action-soft not-aria-disabled:hover:text-action-dark aria-disabled:cursor-default aria-disabled:opacity-60"
      type="button"
      title="Editar"
      aria-disabled={busy}
      aria-label={`Editar «${task.title}»`}
      onclick={() => !busy && onedit()}
    >
      <Pencil size={18} aria-hidden="true" />
    </button>
    <button
      class="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-muted not-aria-disabled:hover:bg-danger-soft not-aria-disabled:hover:text-danger aria-disabled:cursor-default aria-disabled:opacity-60"
      type="button"
      title="Eliminar"
      aria-disabled={busy}
      aria-label={`Eliminar «${task.title}»`}
      onclick={() => !busy && ondelete()}
    >
      <Trash2 size={18} aria-hidden="true" />
    </button>
  </div>
</div>
