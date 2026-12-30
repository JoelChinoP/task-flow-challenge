<script lang="ts">
  import LogOut from '@lucide/svelte/icons/log-out';
  import type { Workspace } from '../state/session.svelte';
  import ReportPanel from './ReportPanel.svelte';
  import TasksPanel from './TasksPanel.svelte';

  let { workspace, onlogout }: { workspace: Workspace; onlogout: () => void } = $props();
</script>

<!-- Picks up changes made in another tab or device. -->
<svelte:window onfocus={() => workspace.tasks.sync()} />

<div class="split">
  <div class="min-w-0 desk:flex desk:h-dvh desk:flex-col">
    <header class="sticky top-0 z-10 border-b border-line bg-surface">
      <div class="mx-auto flex max-w-[54rem] items-center gap-3 px-4 py-3 sm:px-8 desk:py-2">
        <img src="/favicon.svg" alt="" width="40" height="40" />
        <div class="min-w-0 flex-1">
          <h1 class="leading-tight font-bold">TaskFlow</h1>
          <p class="truncate text-sm text-muted" title={workspace.email}>{workspace.email}</p>
        </div>
        <button class="btn btn-quiet shrink-0" type="button" onclick={onlogout}>
          <LogOut size={18} aria-hidden="true" />
          Cerrar sesión
        </button>
      </div>
    </header>
    <main
      class="mx-auto w-full max-w-[54rem] px-4 pt-8 pb-12 sm:px-8 desk:min-h-0 desk:flex-1 desk:py-4"
    >
      <TasksPanel tasks={workspace.tasks} />
    </main>
  </div>
  <aside class="bg-pine text-white desk:overflow-y-auto">
    <ReportPanel report={workspace.report} />
  </aside>
</div>
