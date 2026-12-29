<script lang="ts">
  import { flushSync } from 'svelte';
  import type { Task } from '../api/types';

  let { onconfirm }: { onconfirm: (task: Task) => void } = $props();

  let dialog: HTMLDialogElement;
  let cancelButton: HTMLButtonElement;
  let task = $state.raw<Task | null>(null);

  export function open(target: Task) {
    // The dialog must hold the title before it opens, or it is announced empty.
    flushSync(() => (task = target));
    dialog.showModal();
    cancelButton.focus();
  }

  function confirm() {
    const target = task;
    dialog.close();
    if (target) onconfirm(target);
  }
</script>

<dialog
  class="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-surface p-6 text-ink backdrop:bg-pine/60"
  aria-labelledby="delete-heading"
  aria-describedby="delete-description"
  bind:this={dialog}
>
  <h2 class="mb-2 text-xl font-bold" id="delete-heading">¿Eliminar esta tarea?</h2>
  <p class="mb-6 wrap-anywhere" id="delete-description">
    «{task?.title}» desaparecerá de tu lista y de tus métricas. No podrás recuperarla.
  </p>
  <div class="flex flex-wrap justify-end gap-3">
    <button
      class="btn btn-quiet"
      type="button"
      bind:this={cancelButton}
      onclick={() => dialog.close()}
    >
      Cancelar
    </button>
    <button class="btn btn-danger" type="button" onclick={confirm}>Eliminar tarea</button>
  </div>
</dialog>
