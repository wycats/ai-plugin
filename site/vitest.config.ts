import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'compiler', pool: 'threads', environment: 'node', include: ['tests/compiler/**/*.test.ts'] } },
      { test: { name: 'parity', pool: 'threads', environment: 'node', include: ['tests/parity/**/*.test.ts'] } },
    ],
  },
});
