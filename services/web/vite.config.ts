import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { svelteTesting } from '@testing-library/svelte/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [tailwindcss(), svelte(), svelteTesting()],
  server: {
    proxy: { '/api': 'http://localhost:8080' },
  },
  test: {
    environment: 'jsdom',
    // Not UTC, so that mixing local and universal time fails.
    env: { TZ: 'America/Lima' },
    include: ['tests/**/*.test.ts'],
    unstubGlobals: true,
    coverage: { include: ['src/**/*.{ts,svelte}'], reporter: ['text', 'html'] },
  },
});
