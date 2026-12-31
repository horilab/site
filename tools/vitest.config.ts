import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "tools",
    include: ["test/**/*.test.ts"],
    // 린트를 처음 부르는 시험이 꾸러미를 읽느라 몇 초 걸린다
    testTimeout: 30_000,
  },
});
