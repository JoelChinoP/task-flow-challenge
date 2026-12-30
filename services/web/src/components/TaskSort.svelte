<script lang="ts">
  import CalendarClock from '@lucide/svelte/icons/calendar-clock';
  import Check from '@lucide/svelte/icons/check';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import History from '@lucide/svelte/icons/history';
  import { Select } from 'bits-ui';
  import type { TasksState } from '../state/tasks.svelte';

  let { tasks }: { tasks: TasksState } = $props();
  const recent = { value: 'recent', label: 'Más recientes', icon: History };
  const due = { value: 'due', label: 'Próximas a vencer', icon: CalendarClock };
  const items = [recent, due];
  const current = $derived(tasks.query.sort === 'recent' ? recent : due);
</script>

<!-- shadcn-svelte Select, adapted locally to the two task orders. -->
<Select.Root
  type="single"
  {items}
  value={tasks.query.sort}
  disabled={tasks.status === 'loading'}
  allowDeselect={false}
  onValueChange={(sort) => {
    if (sort === 'recent' || sort === 'due') void tasks.show({ sort });
  }}
>
  <Select.Trigger
    aria-label="Ordenar"
    class="group flex h-11 cursor-pointer items-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm font-semibold shadow-xs hover:border-control aria-expanded:border-action sm:w-56"
  >
    <current.icon size={17} class="text-action" aria-hidden="true" />
    {current.label}
    <ChevronDown
      size={16}
      class="ml-auto text-muted group-aria-expanded:rotate-180 motion-safe:transition-transform"
      aria-hidden="true"
    />
  </Select.Trigger>
  <Select.Portal>
    <Select.Content
      align="end"
      sideOffset={6}
      class="sort-menu z-20 w-56 rounded-xl border border-line bg-surface p-1 shadow-lg shadow-pine/15"
    >
      <Select.Viewport>
        {#each items as { value, label, icon: Icon } (value)}
          <Select.Item
            {value}
            {label}
            class="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-2 text-sm data-highlighted:bg-canvas data-selected:font-semibold data-selected:text-action"
          >
            <Icon size={17} aria-hidden="true" />
            {label}
            {#if tasks.query.sort === value}
              <Check class="ml-auto" size={16} aria-hidden="true" />
            {/if}
          </Select.Item>
        {/each}
      </Select.Viewport>
    </Select.Content>
  </Select.Portal>
</Select.Root>
