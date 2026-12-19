import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@bank-manager/types': path.resolve(rootDir, 'packages/types/src/index.ts'),
      '@bank-manager/validation': path.resolve(rootDir, 'packages/validation/src/index.ts'),
      '@bank-manager/core': path.resolve(rootDir, 'packages/core/src/index.ts'),
      '@bank-manager/parser': path.resolve(rootDir, 'packages/parser/src/index.ts'),
      '@bank-manager/database': path.resolve(rootDir, 'packages/database/src/index.ts'),
      '@bank-manager/backup': path.resolve(rootDir, 'packages/backup/src/index.ts'),
      '@bank-manager/security': path.resolve(rootDir, 'packages/security/src/index.ts'),
      '@bank-manager/ui': path.resolve(rootDir, 'packages/ui/src/index.ts'),
      '@bank-manager/config': path.resolve(rootDir, 'packages/config/src/index.ts'),
    },
  },
  test: {
    globals: false,
    environment: 'node',
    include: ['packages/**/tests/**/*.test.ts', 'server/tests/**/*.test.ts'],
  },
});
