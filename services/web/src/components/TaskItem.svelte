<script lang="ts">
  import Check from '@lucide/svelte/icons/check';
  import LoaderCircle from '@lucide/svelte/icons/loader-circle';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import type { Task } from '../api/types';
  import { formatDate, formatDuration } from '../lib/format';

  interface Props {
    task: Task;
    busy: boolean;
    ontoggle: () => void;
    ondelete: () => void;
  }

  let { task, busy, ontoggle, ondelete }: Props = $props();

  const completed = $derived(task.status === 'COMPLETED');
  const action = $derived(completed ? 'Reabrir' : 'Completar');
  const date = $derived(task.completedAt ?? task.createdAt);
  /** Seconds from creation to completion: what the report averages. */
  const resolution = $derived(
    task.completedAt === null
      ? null
      : (Date.parse(task.completedAt) - Date.parse(task.createdAt)) / 1000,
  );
</script>

<li class="flex items-center gap-2 py-2" aria-busy={busy}>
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

  <div class="min-w-0 flex-1 py-1">
    <p class={['font-semibold wrap-anywhere', completed && 'text-muted line-through']}>
      {task.title}
    </p>
    <p class="text-sm text-muted">
      {#if resolution !== null}
        Resuelta en
        <strong class="font-semibold text-action">
          {formatDuration(resolution).toLowerCase()}
        </strong>,
      {:else}
        Creada
      {/if}
      <time datetime={date}>{formatDate(date)}</time>
    </p>
  </div>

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
</li>
