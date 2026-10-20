import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['app/**/src/**/*.test.{ts,tsx,mjs}', 'packages/**/*.test.{ts,tsx,mjs}', 'tooling/**/*.test.{ts,tsx,mjs}'],
    environment: 'node',
    maxWorkers: 2,
    // The one second default loses to a navigation on a busy runner; a passing poll still returns at once.
    expect: { poll: { timeout: 10_000 } },
  },
});
