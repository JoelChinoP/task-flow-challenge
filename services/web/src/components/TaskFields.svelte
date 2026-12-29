<script lang="ts">
  import { TIME_ZONE } from '../lib/format';

  /** The optional details, shared by the forms that create and edit a task. */
  interface Props {
    description: string;
    /** Local date and time, as the field writes it. */
    due: string;
    readonly?: boolean;
  }

  let { description = $bindable(), due = $bindable(), readonly = false }: Props = $props();

  const id = $props.id();
</script>

<div>
  <label class="mb-1 block font-semibold" for="{id}-description">Descripción</label>
  <textarea
    class="field"
    id="{id}-description"
    rows="3"
    maxlength="2000"
    {readonly}
    bind:value={description}
  ></textarea>
</div>
<div>
  <label class="mb-1 block font-semibold" for="{id}-due">Vence</label>
  <input
    class="field sm:w-64"
    id="{id}-due"
    type="datetime-local"
    min="1000-01-02T00:00"
    max="2999-12-30T23:59"
    {readonly}
    aria-describedby="{id}-zone"
    bind:value={due}
  />
  <p class="mt-1 text-sm text-muted" id="{id}-zone">Fecha y hora de tu zona: {TIME_ZONE}.</p>
</div>
