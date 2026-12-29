<script lang="ts">
  import type { Workspace } from '../state/session.svelte';
  import ReportPanel from './ReportPanel.svelte';
  import TasksPanel from './TasksPanel.svelte';

  let { workspace, onlogout }: { workspace: Workspace; onlogout: () => void } = $props();
</script>

<div class="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
  <header class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-5">
    <h1 class="text-xl font-bold">TaskFlow</h1>
    <div class="flex w-full min-w-0 items-center justify-between gap-4 sm:w-auto">
      <span class="min-w-0 truncate text-muted" title={workspace.email}>{workspace.email}</span>
      <button class="btn btn-quiet shrink-0" type="button" onclick={onlogout}>Cerrar sesión</button>
    </div>
  </header>

  <main class="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-12">
    <TasksPanel tasks={workspace.tasks} />
    <ReportPanel report={workspace.report} />
  </main>
</div>
