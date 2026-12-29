<script lang="ts">
  import ChevronLeft from '@lucide/svelte/icons/chevron-left';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';

  interface Props {
    page: number;
    pages: number;
    onchange: (page: number) => void;
  }

  let { page, pages, onchange }: Props = $props();
</script>

<nav class="mt-4 flex items-center justify-between gap-3" aria-label="Páginas de tareas">
  <button
    class="btn btn-quiet max-sm:px-3"
    type="button"
    aria-disabled={page <= 1}
    onclick={() => page > 1 && onchange(page - 1)}
  >
    <ChevronLeft size={18} aria-hidden="true" />
    Anterior
  </button>
  <p class="text-center text-sm text-muted tabular-nums" role="status">Página {page} de {pages}</p>
  <button
    class="btn btn-quiet max-sm:px-3"
    type="button"
    aria-disabled={page >= pages}
    onclick={() => page < pages && onchange(page + 1)}
  >
    Siguiente
    <ChevronRight size={18} aria-hidden="true" />
  </button>
</nav>
