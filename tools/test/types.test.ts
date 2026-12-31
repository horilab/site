// 뽑은 화면 타입이 정의 파일과 같은지 본다. 다르면 `corepack pnpm types`로 다시 뽑아 같이 커밋한다.
// 정의 파일이 서버의 타입과 같은지는 server/tests/schema.rs가 본다.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, it } from "vitest";

import { CONTRACT, NAMES, types } from "../src/types.ts";

it.each(NAMES)("%s의 화면 타입은 정의 파일에서 뽑은 그대로다", async (name) => {
  expect(readFileSync(join(CONTRACT, `${name}.ts`), "utf8")).toBe(await types(name));
});

it("뽑지 않은 파일이 없다", () => {
  expect(readdirSync(CONTRACT).sort()).toEqual(NAMES.map((name) => `${name}.ts`).sort());
});
