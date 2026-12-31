import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// The browser only ever talks to this origin. Dev and preview servers forward API
// traffic to the ch37 FastAPI backend (host port 19037 locally, service `api` in compose).
const apiTarget = process.env.API_PROXY_TARGET ?? 'http://localhost:19037';

const apiRoutes = ['/v1', '/health', '/openapi.json', '/docs'];

const proxy = Object.fromEntries(
  apiRoutes.map((route) => [
    route,
    {
      target: apiTarget,
      changeOrigin: true,
      ws: false,
      proxyTimeout: 60_000,
      timeout: 60_000,
    },
  ]),
);

export default defineConfig({
  plugins: [react()],
  server: { port: 18037, proxy },
  preview: { port: 18037, proxy },
  test: {
    environment: 'jsdom',
    setupFiles: ['src/test/setup.ts'],
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/**/*.test.{ts,tsx}',
        'src/test/**',
        'src/main.tsx',
        'src/api/types.ts',
      ],
      reporter: ['text', 'text-summary'],
      thresholds: {
        lines: 85,
        statements: 85,
        functions: 85,
        branches: 75,
      },
    },
  },
});
