import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "tools",
    include: ["test/**/*.test.ts"],
    // 멈춘 것을 찾으려는 한도다. 진짜 크롬과 서버를 띄우는 시험들이 나란히 돌면 하나가 30초를 넘기기도 한다
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
});
