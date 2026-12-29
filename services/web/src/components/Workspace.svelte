<script lang="ts">
  import type { Workspace } from '../state/session.svelte';
  import ReportPanel from './ReportPanel.svelte';
  import TasksPanel from './TasksPanel.svelte';

  let { workspace, onlogout }: { workspace: Workspace; onlogout: () => void } = $props();
</script>

<div class="split">
  <div class="mx-auto w-full max-w-3xl px-4 pb-12 sm:px-8">
    <header class="flex items-center justify-between gap-4 py-5">
      <div class="min-w-0">
        <h1 class="text-xl font-bold">TaskFlow</h1>
        <p class="truncate text-sm text-muted" title={workspace.email}>{workspace.email}</p>
      </div>
      <button class="btn btn-quiet shrink-0" type="button" onclick={onlogout}>Cerrar sesión</button>
    </header>
    <main class="pt-6 lg:pt-10"><TasksPanel tasks={workspace.tasks} /></main>
  </div>
  <aside class="bg-pine text-white"><ReportPanel report={workspace.report} /></aside>
</div>
