<script lang="ts">
  import { formatDuration, formatPreciseDate } from '../lib/format';
  import { describeError } from '../lib/messages';
  import type { ReportState } from '../state/report.svelte';

  let { report }: { report: ReportState } = $props();

  const total = $derived(
    report.current ? report.current.pendingTasks + report.current.completedTasks : 0,
  );
  const completedShare = $derived(
    report.current && total > 0 ? (report.current.completedTasks / total) * 100 : 0,
  );
  const action = $derived.by(() => {
    if (report.loading) return 'Generando…';
    if (report.error) return 'Reintentar';
    return report.current ? 'Actualizar reporte' : 'Generar reporte';
  });
</script>

<section
  class="px-4 py-10 sm:px-8 lg:sticky lg:top-0 lg:px-10 lg:py-12"
  aria-labelledby="report-heading"
  aria-busy={report.loading}
>
  <h2 class="mb-6 text-2xl font-bold" id="report-heading">Reporte</h2>

  <div role="status">
    {#if report.current}
      {const current = $derived(report.current)}
      <dl class="grid grid-cols-2 gap-x-4 gap-y-8">
        <div class="col-span-2">
          <dt class="text-pine-soft">Tiempo medio de resolución</dt>
          {#if current.averageResolutionSeconds === null}
            <dd class="mt-1 text-2xl font-bold">Sin tareas completadas</dd>
          {:else}
            <dd class="mt-1 text-5xl font-bold tracking-tight tabular-nums">
              {formatDuration(current.averageResolutionSeconds)}
            </dd>
          {/if}
        </div>
        {#if total > 0}
          <!-- SVG attributes instead of inline styles, which the CSP blocks. -->
          <svg class="col-span-2 h-4 w-full rounded-full" aria-hidden="true">
            <rect class="fill-pine-line" width="100%" height="100%" />
            <rect
              class="fill-amber motion-safe:transition-[width] motion-safe:duration-500"
              width={`${completedShare}%`}
              height="100%"
            />
          </svg>
        {/if}
        <div>
          <dt class="flex items-center gap-2 text-pine-soft">
            <span class="size-3 rounded-full bg-amber" aria-hidden="true"></span>
            Completadas
          </dt>
          <dd class="text-3xl font-bold tabular-nums">{current.completedTasks}</dd>
        </div>
        <div>
          <dt class="flex items-center gap-2 text-pine-soft">
            <span class="size-3 rounded-full border-2 border-pine-soft" aria-hidden="true"></span>
            Pendientes
          </dt>
          <dd class="text-3xl font-bold tabular-nums">{current.pendingTasks}</dd>
        </div>
      </dl>
      <p class="mt-8 text-sm text-pine-soft">
        Generado el
        <time datetime={current.generatedAt}>{formatPreciseDate(current.generatedAt)}</time>
      </p>
    {:else if !report.error}
      <p class="text-xl leading-snug">
        Consulta cuántas tareas llevas completadas y cuánto tardas en resolverlas.
      </p>
    {/if}
  </div>

  <div role="alert">
    {#if report.error}
      <p class="message message-error mt-4 text-ink">
        {describeError(report.error)}
        {#if report.current}Se muestra el último reporte recibido.{/if}
      </p>
    {/if}
  </div>

  <button
    class="btn mt-6 w-full bg-amber text-ink outline-white not-aria-disabled:hover:brightness-110"
    type="button"
    aria-disabled={report.loading}
    onclick={() => report.refresh()}
  >
    {action}
  </button>
  <p class="mt-3 text-sm text-pine-soft">
    {report.current
      ? 'Se actualiza solo, unos segundos después de cada cambio.'
      : 'Después se actualizará solo con cada cambio.'}
  </p>
</section>
