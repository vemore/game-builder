import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

/** Backend started by `npm run dev -w apps/server` (override with GB_SERVER_URL). */
const serverUrl = process.env.GB_SERVER_URL ?? 'http://localhost:8098';

const proxied = Object.fromEntries(
  ['/api', '/games', '/vendor', '/assets', '/templates'].map((path) => [
    path,
    { target: serverUrl, changeOrigin: true },
  ]),
);

export default defineConfig({
  plugins: [react()],
  server: { host: true, port: 5173, proxy: proxied },
  preview: { host: true, port: 4173, proxy: proxied },
  // Bundles go to dist/static/: /assets/* is the shared CC0 library served by the server.
  build: { outDir: 'dist', assetsDir: 'static', sourcemap: false },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    globals: false,
    css: false,
  },
});
