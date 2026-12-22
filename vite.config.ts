import { defineConfig } from 'vite';

export default defineConfig({
  server: { host: false },
  build: { target: 'es2020', chunkSizeWarningLimit: 900 },
  test: { include: ['tests/**/*.test.ts'] },
} as never);
