/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // IPv4 loopback: Node maps `localhost` to IPv6 only, so 127.0.0.1:5173 would not answer.
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  // MapLibre 6 is already an ES module and loads its worker relative to itself:
  // pre-bundling would move it away from that worker file.
  optimizeDeps: { exclude: ['maplibre-gl'] },
  build: {
    rolldownOptions: {
      output: {
        // Map libraries change rarely: separate chunks stay cached between deploys.
        codeSplitting: {
          groups: [
            { name: 'maplibre', test: /node_modules[/\\]maplibre-gl/ },
            { name: 'deckgl', test: /node_modules[/\\]@(deck|luma|loaders|math)\.gl/ },
            { name: 'react', test: /node_modules[/\\](react|react-dom|scheduler)[/\\]/ },
          ],
        },
      },
    },
    // maplibre-gl ships prebuilt (~1.1 MB); it loads in parallel and is cached.
    chunkSizeWarningLimit: 1200,
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    // Tests always run on the sample data, whatever the local .env says.
    env: { VITE_USE_MOCK_API: 'true' },
    include: ['src/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'lcov'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/test/**', 'src/main.tsx', 'src/vite-env.d.ts'],
    },
  },
});
