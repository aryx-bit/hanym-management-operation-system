import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@': path.join(ROOT, 'apps/web/src'),
      '@hanyym/domain': path.join(ROOT, 'packages/domain/src'),
      '@hanyym/db': path.join(ROOT, 'packages/db/src'),
      '@hanyym/pdf': path.join(ROOT, 'packages/pdf/src'),
      '@hanyym/ui': path.join(ROOT, 'packages/ui/src'),
    },
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['tests/unit/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.test.ts'],
          environment: 'node',
          fileParallelism: false,
          testTimeout: 30000,
        },
      },
    ],
  },
});
