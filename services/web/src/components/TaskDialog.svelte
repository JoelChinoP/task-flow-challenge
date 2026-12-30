<script lang="ts">
  import { flushSync } from 'svelte';
  import CalendarDays from '@lucide/svelte/icons/calendar-days';
  import DueCalendar from './DueCalendar.svelte';
  import type { Task, TaskDetails } from '../api/types';
  import { fromLocalInput, TIME_ZONE, toLocalInput } from '../lib/format';
  import { describeError, isOutcomeUnknown } from '../lib/messages';
  import type { TasksState } from '../state/tasks.svelte';

  interface Props {
    tasks: TasksState;
    onedit: (task: Task, details: TaskDetails) => void;
  }

  let { tasks, onedit }: Props = $props();

  let dialog: HTMLDialogElement;
  let titleInput: HTMLInputElement;
  /** The task being edited, or null to create one. */
  let task = $state.raw<Task | null>(null);
  let title = $state('');
  let description = $state('');
  let calendar: DueCalendar;
  let day = $state('');
  let time = $state('');
  let invalidTime = $state(false);

  const error = $derived.by(() => {
    if (!tasks.createError) return null;
    const reason = describeError(tasks.createError, {
      VALIDATION_ERROR: 'Revisa el título, la descripción y la fecha.',
    });
    return isOutcomeUnknown(tasks.createError)
      ? `${reason} La tarea podría haberse guardado: compruébalo en la lista antes de repetir.`
      : `No se creó la tarea. ${reason}`;
  });

  export function open(target: Task | null) {
    // The dialog must be filled before it opens, or it is announced with the previous content.
    flushSync(() => {
      task = target;
      title = target?.title ?? '';
      description = target?.description ?? '';
      const due = target?.dueAt ? toLocalInput(target.dueAt) : '';
      day = due.slice(0, 10);
      time = due.slice(11);
      invalidTime = false;
      tasks.createError = null;
    });
    dialog.showModal();
    titleInput.focus();
  }

  async function save(event: SubmitEvent) {
    event.preventDefault();
    const local = day ? `${day}T${time}` : '';
    const dueAt = fromLocalInput(local);
    invalidTime = dueAt !== null && toLocalInput(dueAt) !== local;
    if (invalidTime) return;
    const details = {
      title: title.trim(),
      description: description.trim() || null,
      dueAt,
    };
    if (task) {
      dialog.close();
      onedit(task, details);
    } else if (await tasks.create(details)) {
      dialog.close();
    }
  }
</script>

<!-- While a task is being created it stays open: closing it would hide a failure. -->
<dialog
  class="m-auto w-[calc(100%-2rem)] max-w-lg rounded-2xl bg-surface p-6 text-ink backdrop:bg-pine/60"
  aria-labelledby="task-heading"
  oncancel={(event) => tasks.creating && event.preventDefault()}
  bind:this={dialog}
>
  <h2 class="mb-5 text-xl font-bold" id="task-heading">{task ? 'Editar tarea' : 'Nueva tarea'}</h2>
  <form class="flex flex-col gap-4" onsubmit={save} aria-busy={tasks.creating}>
    <div>
      <label class="mb-1 block font-semibold" for="task-title">Título</label>
      <!-- The pattern asks for something other than spaces. -->
      <input
        class="field"
        id="task-title"
        type="text"
        autocomplete="off"
        maxlength="200"
        pattern=".*\S.*"
        title="Escribe un título"
        required
        readonly={tasks.creating}
        bind:value={title}
        bind:this={titleInput}
      />
    </div>
    <div>
      <label class="mb-1 block font-semibold" for="task-description">Descripción (opcional)</label>
      <textarea
        class="field"
        id="task-description"
        rows="3"
        maxlength="2000"
        readonly={tasks.creating}
        bind:value={description}
      ></textarea>
    </div>
    <div>
      <label class="mb-1 block font-semibold" for="task-due">Vencimiento (opcional)</label>
      <div class="flex flex-wrap gap-2">
        <div class="relative min-w-40 flex-1">
          <input
            class="field pr-12 [&::-webkit-calendar-picker-indicator]:hidden"
            id="task-due"
            type="date"
            min="1000-01-02"
            max="2999-12-30"
            readonly={tasks.creating}
            required={!!time}
            aria-describedby="task-zone"
            bind:value={day}
          />
          <button
            type="button"
            aria-label="Abrir calendario"
            disabled={tasks.creating}
            onclick={() => calendar.open()}
            class="absolute inset-y-0 right-0 grid w-11 cursor-pointer place-items-center rounded-lg text-action hover:bg-action-soft"
          >
            <CalendarDays size={19} />
          </button>
        </div>
        <input
          class="field w-32"
          type="time"
          aria-label="Hora de vencimiento"
          required={!!day}
          readonly={tasks.creating}
          bind:value={time}
        />
      </div>
      {#if day || time}
        <button
          type="button"
          class="mt-1 cursor-pointer text-sm font-semibold text-action hover:underline"
          disabled={tasks.creating}
          onclick={() => {
            day = '';
            time = '';
            invalidTime = false;
          }}
        >
          Quitar vencimiento
        </button>
      {/if}
      {#if invalidTime}
        <p role="alert" class="text-danger">Esa hora no existe en tu zona. Elige otra.</p>
      {/if}
      <p class="mt-1 text-sm text-muted" id="task-zone">Fecha y hora de tu zona: {TIME_ZONE}.</p>
    </div>
    <div role="alert">
      {#if error}<p class="message message-error">{error}</p>{/if}
    </div>
    <div class="flex flex-wrap justify-end gap-3">
      <button
        class="btn btn-quiet"
        type="button"
        aria-disabled={tasks.creating}
        onclick={() => !tasks.creating && dialog.close()}
      >
        Cancelar
      </button>
      <button class="btn btn-primary" type="submit" aria-disabled={tasks.creating}>
        {#if task}Guardar cambios{:else}{tasks.creating ? 'Creando…' : 'Crear tarea'}{/if}
      </button>
    </div>
  </form>
</dialog>

<DueCalendar
  bind:this={calendar}
  day={day >= '1000-01-02' && day <= '2999-12-30' && day.length === 10 ? day : ''}
  onpick={(date) => {
    day = date;
    time ||= '18:00';
  }}
/>
