<script lang="ts">
  import Check from '@lucide/svelte/icons/check';
  import type { Task } from '../api/types';
  import { formatDate } from '../lib/format';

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
</script>

<li class="flex flex-wrap items-center gap-x-4 gap-y-2 py-4" aria-busy={busy}>
  <span
    class={[
      'grid size-6 shrink-0 place-items-center self-start rounded-full border-2',
      completed ? 'border-action bg-action text-white' : 'border-control',
    ]}
    aria-hidden="true"
  >
    {#if completed}<Check size={16} strokeWidth={3} />{/if}
  </span>

  <div class="min-w-0 flex-1 basis-48">
    <p class={['font-semibold wrap-anywhere', completed && 'text-muted']}>{task.title}</p>
    <p class="text-sm text-muted">
      {completed ? 'Completada' : 'Pendiente, creada'}
      <time datetime={date}>{formatDate(date)}</time>
    </p>
  </div>

  <div class="ml-auto flex gap-2">
    <button
      class="btn btn-quiet"
      type="button"
      aria-disabled={busy}
      aria-label={`${action} «${task.title}»`}
      onclick={() => !busy && ontoggle()}
    >
      {busy ? 'Guardando…' : action}
    </button>
    <button
      class="btn text-danger underline-offset-4 not-aria-disabled:hover:underline"
      type="button"
      aria-disabled={busy}
      aria-label={`Eliminar «${task.title}»`}
      onclick={() => !busy && ondelete()}
    >
      Eliminar
    </button>
  </div>
</li>
