<script lang="ts">
  import { onMount } from 'svelte';
  import { toApiError } from '../api/errors';
  import { describeError } from '../lib/messages';
  import type { SessionState } from '../state/session.svelte';

  let { session }: { session: SessionState } = $props();

  let mode = $state<'login' | 'register'>('login');
  let email = $state('');
  let password = $state('');
  let pending = $state(false);
  let error = $state<string | null>(null);
  let emailInput: HTMLInputElement;

  const registering = $derived(mode === 'register');

  onMount(() => emailInput.focus());

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (pending) return;
    pending = true;
    error = null;
    try {
      await session[mode]({ email: email.trim(), password });
    } catch (cause) {
      error = describeError(toApiError(cause), {
        VALIDATION_ERROR: 'Revisa el correo y que la contraseña tenga entre 8 y 128 caracteres.',
      });
    } finally {
      pending = false;
    }
  }

  function switchMode() {
    if (pending) return;
    mode = registering ? 'login' : 'register';
    error = null;
  }
</script>

<div class="split">
  <aside
    class="relative overflow-hidden bg-pine px-4 py-8 text-white sm:px-10 lg:order-last lg:flex lg:flex-col lg:justify-between lg:py-12"
  >
    <svg
      class="absolute -right-16 -bottom-20 w-72 text-pine-line lg:-right-24 lg:bottom-1/4 lg:w-120"
      viewBox="0 0 32 32"
      aria-hidden="true"
    >
      <path
        d="M8 17l5 5 11-12"
        fill="none"
        stroke="currentColor"
        stroke-width="4"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
    <p class="relative text-xl font-bold">TaskFlow</p>
    <p
      class="relative mt-4 max-w-xs text-2xl leading-snug font-semibold lg:text-4xl lg:leading-tight"
    >
      Apunta tus tareas y descubre cuánto tardas en resolverlas.
    </p>
  </aside>
  <main class="mx-auto flex w-full max-w-md flex-col justify-center px-4 py-10">
    <h1 class="mb-6 text-4xl font-bold tracking-tight">
      {registering ? 'Crea tu cuenta' : 'Inicia sesión'}
    </h1>

    {#if session.expired}
      <p class="message message-info mb-6" role="alert">
        Tu sesión ha caducado. Inicia sesión de nuevo para continuar.
      </p>
    {/if}

    <form class="flex flex-col gap-5" onsubmit={submit} aria-busy={pending}>
      <div>
        <label class="mb-1 block font-semibold" for="email">Correo electrónico</label>
        <input
          class="field"
          id="email"
          type="email"
          autocomplete="username"
          maxlength="254"
          required
          readonly={pending}
          bind:value={email}
          bind:this={emailInput}
        />
      </div>
      <div>
        <label class="mb-1 block font-semibold" for="password">Contraseña</label>
        <input
          class="field"
          id="password"
          type="password"
          autocomplete={registering ? 'new-password' : 'current-password'}
          minlength="8"
          maxlength="128"
          required
          readonly={pending}
          aria-describedby={registering ? 'password-hint' : undefined}
          bind:value={password}
        />
        {#if registering}
          <p class="mt-1 text-sm text-muted" id="password-hint">Entre 8 y 128 caracteres.</p>
        {/if}
      </div>

      <div role="alert">
        {#if error}<p class="message message-error">{error}</p>{/if}
      </div>

      <button class="btn btn-primary" type="submit" aria-disabled={pending}>
        {#if registering}
          {pending ? 'Creando cuenta…' : 'Crear cuenta'}
        {:else}
          {pending ? 'Iniciando sesión…' : 'Iniciar sesión'}
        {/if}
      </button>
    </form>

    <p class="mt-6 text-muted">
      {registering ? '¿Ya tienes cuenta?' : '¿Aún no tienes cuenta?'}
      <button
        class="min-h-11 cursor-pointer px-1 font-semibold text-action underline underline-offset-4"
        type="button"
        onclick={switchMode}
      >
        {registering ? 'Inicia sesión' : 'Regístrate'}
      </button>
    </p>
  </main>
</div>
