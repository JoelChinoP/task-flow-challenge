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
  class="rounded-lg bg-pine p-6 text-white"
  aria-labelledby="report-heading"
  aria-busy={report.loading}
>
  <h2 class="mb-4 text-2xl font-bold" id="report-heading">Reporte</h2>

  <div role="status">
    {#if report.current}
      {const current = $derived(report.current)}
      {#if total > 0}
        <!-- SVG attributes instead of inline styles, which the CSP blocks. -->
        <svg class="mb-5 h-3 w-full rounded-full" aria-hidden="true">
          <rect class="fill-amber" width="100%" height="100%" />
          <rect class="fill-pine-soft" width={`${completedShare}%`} height="100%" />
        </svg>
      {/if}
      <dl class="grid grid-cols-2 gap-x-4 gap-y-5">
        <div>
          <dt class="flex items-center gap-2 text-pine-soft">
            <span class="size-3 rounded-full bg-pine-soft" aria-hidden="true"></span>
            Completadas
          </dt>
          <dd class="text-3xl font-bold tabular-nums">{current.completedTasks}</dd>
        </div>
        <div>
          <dt class="flex items-center gap-2 text-pine-soft">
            <span class="size-3 rounded-full bg-amber" aria-hidden="true"></span>
            Pendientes
          </dt>
          <dd class="text-3xl font-bold tabular-nums">{current.pendingTasks}</dd>
        </div>
        <div class="col-span-2">
          <dt class="text-pine-soft">Tiempo medio de resolución</dt>
          <dd class="text-xl font-bold">
            {current.averageResolutionSeconds === null
              ? 'Sin tareas completadas'
              : formatDuration(current.averageResolutionSeconds)}
          </dd>
        </div>
      </dl>
      <p class="mt-5 text-sm text-pine-soft">
        Generado el
        <time datetime={current.generatedAt}>{formatPreciseDate(current.generatedAt)}</time>
      </p>
    {:else if !report.error}
      <p>Consulta cuántas tareas llevas completadas y cuánto tardas en resolverlas.</p>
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
    class="btn mt-5 w-full bg-white text-ink outline-white not-aria-disabled:hover:bg-canvas"
    type="button"
    aria-disabled={report.loading}
    onclick={() => report.refresh()}
  >
    {action}
  </button>
  <p class="mt-3 text-sm text-pine-soft">
    Los cambios recientes pueden tardar unos segundos en aparecer en las métricas.
  </p>
</section>
