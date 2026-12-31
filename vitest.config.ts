// 도구와 화면의 시험을 한 번에 돌린다 (`corepack pnpm test`).
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: ["tools", "web", "web/e2e"],
  },
});
