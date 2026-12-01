import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { environment: 'node', include: ['benchmark/study.benchmark.ts'], testTimeout: 600_000 },
});
