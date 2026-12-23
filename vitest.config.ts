import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'edge-runtime',
    // The first test in each file also boots the in-memory Postgres.
    testTimeout: 60_000,
    hookTimeout: 60_000,
    server: { deps: { inline: ['convex-test'] } },
    include: ['convex/**/*.test.ts', 'src/**/*.test.ts', 'server/**/*.test.ts'],
  },
});
