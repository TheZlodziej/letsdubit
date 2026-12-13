import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { dedupe: ["react", "react-dom"] },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["tests/**/*.test.{ts,tsx}"],
          exclude: ["tests/e2e/**", "**/node_modules/**"],
          environment: "jsdom",
          globals: true,
        },
      },
      {
        extends: true,
        test: {
          name: "e2e",
          include: ["tests/e2e/**/*.e2e.test.ts"],
          environment: "node",
          globals: true,
          testTimeout: 60 * 60 * 1000,
          hookTimeout: 10 * 60 * 1000,
          fileParallelism: false,
        },
      },
    ],
  },
});
