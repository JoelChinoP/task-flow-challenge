<script lang="ts">
  import { parseDate } from '@internationalized/date';
  import ChevronLeft from '@lucide/svelte/icons/chevron-left';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import { Calendar } from 'bits-ui';

  let { day, onpick }: { day: string; onpick: (date: string) => void } = $props();
  let dialog: HTMLDialogElement;
  let active = $state(false);

  export function open() {
    active = true;
    dialog.showModal();
  }
</script>

<dialog
  bind:this={dialog}
  onclose={() => (active = false)}
  aria-label="Calendario de vencimiento"
  class="m-auto w-[calc(100%-1rem)] max-w-sm rounded-2xl bg-surface p-4 text-ink backdrop:bg-pine/50"
>
  {#if active}
    <Calendar.Root
      type="single"
      locale="es"
      weekStartsOn={1}
      fixedWeeks
      minValue={parseDate('1000-01-02')}
      maxValue={parseDate('2999-12-30')}
      value={day ? parseDate(day) : undefined}
      onValueChange={(value) => {
        if (value) onpick(value.toString());
        dialog.close();
      }}
    >
      {#snippet children({ months, weekdays })}
        <Calendar.Header class="flex items-center justify-between font-bold">
          <Calendar.PrevButton
            aria-label="Mes anterior"
            class="grid size-11 cursor-pointer place-items-center rounded-full hover:bg-canvas"
          >
            <ChevronLeft size={18} />
          </Calendar.PrevButton>
          <Calendar.Heading class="first-letter:uppercase" />
          <Calendar.NextButton
            aria-label="Mes siguiente"
            class="grid size-11 cursor-pointer place-items-center rounded-full hover:bg-canvas"
          >
            <ChevronRight size={18} />
          </Calendar.NextButton>
        </Calendar.Header>
        {#each months as month (month.value.toString())}
          <Calendar.Grid class="w-full table-fixed text-center text-sm">
            <Calendar.GridHead>
              <Calendar.GridRow>
                {#each weekdays as name, index (index)}
                  <Calendar.HeadCell class="h-9 text-xs text-muted">
                    {name.slice(0, 2)}
                  </Calendar.HeadCell>
                {/each}
              </Calendar.GridRow>
            </Calendar.GridHead>
            <Calendar.GridBody>
              {#each month.weeks as week, index (index)}
                <Calendar.GridRow>
                  {#each week as date (date.toString())}
                    <Calendar.Cell {date} month={month.value}>
                      <Calendar.Day
                        class="grid h-11 cursor-pointer place-items-center rounded-lg hover:bg-canvas data-outside-month:text-muted data-selected:bg-action data-selected:text-white data-today:ring-1 data-today:ring-action motion-safe:transition-colors"
                      >
                        {date.day}
                      </Calendar.Day>
                    </Calendar.Cell>
                  {/each}
                </Calendar.GridRow>
              {/each}
            </Calendar.GridBody>
          </Calendar.Grid>
        {/each}
      {/snippet}
    </Calendar.Root>
  {/if}
  <div class="mt-3 flex justify-end">
    <button class="btn btn-quiet" type="button" onclick={() => dialog.close()}>Cancelar</button>
  </div>
</dialog>
