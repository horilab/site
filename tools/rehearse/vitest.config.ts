// NAS에 올리기 전에 이 PC에서 똑같이 띄워 본다 (`corepack pnpm rehearse`). 서버의 실행 파일을 새로 만들어 2분쯤 걸리므로 커밋 전
// 검사에는 들지 않는다.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "rehearse",
    root: import.meta.dirname,
    include: ["*.test.ts"],
    testTimeout: 90_000,
    hookTimeout: 180_000,
    silent: false,
    reporters: ["verbose"],
  },
});
