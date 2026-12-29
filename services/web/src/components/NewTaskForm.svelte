<script lang="ts">
  import { describeError, isOutcomeUnknown } from '../lib/messages';
  import type { TasksState } from '../state/tasks.svelte';

  let { tasks }: { tasks: TasksState } = $props();

  let title = $state('');
  let blank = $state(false);
  let input: HTMLInputElement;
  let form: HTMLFormElement | null = null;

  const error = $derived.by(() => {
    if (blank) return 'Escribe un título para la tarea.';
    if (!tasks.createError) return null;
    const reason = describeError(tasks.createError, {
      VALIDATION_ERROR: 'El título debe tener entre 1 y 200 caracteres.',
    });
    return isOutcomeUnknown(tasks.createError)
      ? `${reason} La tarea podría haberse guardado: compruébalo en la lista antes de repetir.`
      : `No se creó la tarea. ${reason}`;
  });

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!tasks.canCreate) return;
    const trimmed = title.trim();
    blank = trimmed === '';
    if (!blank && (await tasks.create(trimmed))) title = '';
    // Ready for the next one, unless the user has already moved elsewhere.
    if (form?.contains(document.activeElement)) input.focus();
  }
</script>

<form bind:this={form} onsubmit={submit} aria-busy={tasks.creating}>
  <label class="mb-2 block font-semibold" for="title">Nueva tarea</label>
  <div class="flex flex-col gap-3 sm:flex-row">
    <input
      class="field"
      id="title"
      type="text"
      autocomplete="off"
      maxlength="200"
      readonly={tasks.creating}
      aria-invalid={error !== null}
      aria-describedby="title-error"
      bind:value={title}
      bind:this={input}
      oninput={() => (blank = false)}
    />
    <button class="btn btn-primary shrink-0" type="submit" aria-disabled={!tasks.canCreate}>
      {tasks.creating ? 'Creando…' : 'Crear tarea'}
    </button>
  </div>
  <div id="title-error" role="alert">
    {#if error}<p class="message message-error mt-3">{error}</p>{/if}
  </div>
</form>
