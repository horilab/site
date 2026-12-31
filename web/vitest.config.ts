import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    name: "web",
    // 화면 조각의 시험은 파일 맨 위에 `@vitest-environment happy-dom`을 적는다
    include: ["test/**/*.test.{ts,tsx}", "e2e/**/*.test.ts"],
    // e2e는 화면을 만들고 진짜 크롬을 띄운다
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
