import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    globalSetup: ['./src/test/global-setup.ts'],
    setupFiles: ['./src/test/env.ts'],
    fileParallelism: false, // les tests d'intégration partagent une base PostgreSQL
    testTimeout: 30_000, hookTimeout: 60_000,
  },
});
