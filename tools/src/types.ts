// 서버의 타입에서 정의 파일과 화면 타입을 다시 뽑는다: server/src/types → schema/*.json → web/src/contract/*.ts
//
//     corepack pnpm types

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { compile } from "json-schema-to-typescript";

const ROOT = resolve(import.meta.dirname, "../..");
const SCHEMA = join(ROOT, "schema");
export const CONTRACT = join(ROOT, "web/src/contract");
/** 정의 파일의 이름 (server/src/types/mod.rs의 schemas) */
export const NAMES = ["guide", "model", "map", "code", "index", "api"] as const;

const BANNER = `// 뽑은 파일이다. 고치지 않는다: 원본은 server/src/types이고, \`corepack pnpm types\`로 다시 만든다.`;

/** 정의 파일 하나에서 화면 타입의 글을 만든다 */
export async function types(name: string): Promise<string> {
  const schema = JSON.parse(readFileSync(join(SCHEMA, `${name}.json`), "utf8"));
  return compile(schema, name, {
    additionalProperties: false,
    bannerComment: BANNER,
    style: { printWidth: 100 },
  });
}

if (import.meta.main) {
  execFileSync("cargo", ["run", "-q", "--bin", "site", "--", "schema", SCHEMA], {
    cwd: ROOT,
    stdio: "inherit",
  });
  mkdirSync(CONTRACT, { recursive: true });
  for (const name of NAMES) writeFileSync(join(CONTRACT, `${name}.ts`), await types(name));
}
