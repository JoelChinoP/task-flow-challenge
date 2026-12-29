<script lang="ts">
  import { onDestroy } from 'svelte';
  import AuthForm from './components/AuthForm.svelte';
  import Workspace from './components/Workspace.svelte';
  import { SessionState } from './state/session.svelte';

  const session = new SessionState();
  onDestroy(() => session.dispose());
</script>

{#if session.workspace}
  {#key session.workspace}
    <Workspace workspace={session.workspace} onlogout={() => session.logout()} />
  {/key}
{:else}
  <AuthForm {session} />
{/if}
