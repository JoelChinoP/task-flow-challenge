<script lang="ts">
  /** The optional details, shared by the forms that create and edit a task. */
  interface Props {
    description: string;
    dueDate: string;
    readonly?: boolean;
  }

  let { description = $bindable(), dueDate = $bindable(), readonly = false }: Props = $props();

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
  <label class="mb-1 block font-semibold" for="{id}-due">Vence el</label>
  <input
    class="field sm:w-56"
    id="{id}-due"
    type="date"
    min="1000-01-01"
    max="9999-12-31"
    {readonly}
    bind:value={dueDate}
  />
</div>
