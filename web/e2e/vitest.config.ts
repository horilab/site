// 화면을 만들어 띄우고 진짜 크롬으로 부리는 시험
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "e2e",
    include: ["*.test.ts"],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    // 크롬을 한꺼번에 여럿 띄우면 서로 밀려 늦는다. 다른 시험이 끝난 뒤 셋까지만 나란히 돈다
    maxWorkers: 3,
    sequence: { groupOrder: 1 },
  },
});
