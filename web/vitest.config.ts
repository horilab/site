// 화면의 셈과 저장의 시험. 진짜 크롬으로 부리는 시험은 e2e/에 따로 있다
import { defineConfig } from "vitest/config";

export default defineConfig({
  // 브라우저의 것(저장소 따위)을 쓰는 시험은 파일 맨 위에 `@vitest-environment happy-dom`을 적는다
  test: { name: "web", include: ["test/**/*.test.ts"] },
});
