import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["unit/**/*.test.ts", "integration/**/*.test.ts", "websocket/**/*.test.ts"],
    testTimeout: 45000,
    hookTimeout: 45000,
    pool: "forks",
    poolOptions: {
      forks: { singleFork: true },
    },
  },
});
