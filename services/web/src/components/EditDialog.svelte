<script lang="ts">
  import { flushSync } from 'svelte';
  import type { Task, TaskDetails } from '../api/types';
  import { fromLocalInput, toLocalInput } from '../lib/format';
  import TaskFields from './TaskFields.svelte';

  let { onsave }: { onsave: (task: Task, details: TaskDetails) => void } = $props();

  let dialog: HTMLDialogElement;
  let titleInput: HTMLInputElement;
  let task = $state.raw<Task | null>(null);
  let title = $state('');
  let description = $state('');
  let due = $state('');

  export function open(target: Task) {
    flushSync(() => {
      task = target;
      title = target.title;
      description = target.description ?? '';
      due = target.dueAt ? toLocalInput(target.dueAt) : '';
    });
    dialog.showModal();
    titleInput.focus();
  }

  function save(event: SubmitEvent) {
    event.preventDefault();
    const target = task;
    dialog.close();
    if (target) {
      onsave(target, {
        title,
        description: description.trim() || null,
        dueAt: fromLocalInput(due),
      });
    }
  }
</script>

<dialog
  class="m-auto w-[calc(100%-2rem)] max-w-lg rounded-2xl bg-surface p-6 text-ink backdrop:bg-pine/60"
  aria-labelledby="edit-heading"
  bind:this={dialog}
>
  <h2 class="mb-5 text-xl font-bold" id="edit-heading">Editar tarea</h2>
  <form class="flex flex-col gap-4" onsubmit={save}>
    <div>
      <label class="mb-1 block font-semibold" for="edit-title">Título</label>
      <!-- The pattern asks for something other than spaces. -->
      <input
        class="field"
        id="edit-title"
        type="text"
        autocomplete="off"
        maxlength="200"
        pattern=".*\S.*"
        title="Escribe un título"
        required
        bind:value={title}
        bind:this={titleInput}
      />
    </div>
    <TaskFields bind:description bind:due />
    <div class="mt-2 flex flex-wrap justify-end gap-3">
      <button class="btn btn-quiet" type="button" onclick={() => dialog.close()}>Cancelar</button>
      <button class="btn btn-primary" type="submit">Guardar cambios</button>
    </div>
  </form>
</dialog>
