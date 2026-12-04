import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: false,
    // Run test files from the tests/ directory
    include: ['tests/**/*.test.ts'],
    // 30-second timeout per test (optimizer may be slow on CI)
    testTimeout: 30_000,
  },
});
