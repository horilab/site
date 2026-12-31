// 구조 검사: 린트가 못 보는 경계(docs/decisions/0001-site-build.md의 3)를 레포의 파일에서 본다.
//
// 어긴 자리를 `<파일>:<줄> <까닭>`으로 돌려준다. 시험(tools/test/walls.test.ts)이 커밋 전마다 부른다.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

import { parse } from "yaml";

/** 보지 않는 폴더 (받거나 만든 것, git에 없는 것) */
const SKIP = new Set([".git", "node_modules", "target", "dist", "build", "docs-local"]);
/** 화면의 폴더. 새로 두려면 결정 기록에 맡는 일을 먼저 적는다 */
const WEB = ["app", "contract", "data", "draw", "guide", "home", "map", "ui"];
/** 글로 읽지 않는 것. 끝은 만들어 둔 서버 실행 파일이다 (git에 없다) */
const BINARY = /\.(glb|png|jpg|webp|ico|woff2)$|^nas\/server\/site$/;

type Rule = (path: string, lines: string[]) => string[];

/** 줄마다 본다 */
function eachLine(where: RegExp, wrong: RegExp, why: string, strip?: RegExp): Rule {
  return (path, lines) =>
    where.test(path)
      ? lines.flatMap((line, i) =>
          wrong.test(strip ? line.replace(strip, "") : line) ? [`${path}:${i + 1} ${why}`] : [],
        )
      : [];
}

const SQL =
  /\bsqlx\b|"[^"]*\b(select\b.+\bfrom|insert\s+into|update\b.+\bset|delete\s+from|create\s+table)\b/i;
const OUTSIDE = /["'(=\s](https?:)?\/\/[\w$]/;
const byte = "(25[0-5]|2[0-4]\\d|1?\\d?\\d)";
/** 집 안(10, 172.16 ~ 31, 192.168)과 Tailscale(100.64 ~ 127)의 주소 */
const HOME_IP = new RegExp(
  `(?<![\\d.])(10\\.${byte}|172\\.(1[6-9]|2\\d|3[01])|192\\.168|100\\.(6[4-9]|[7-9]\\d|1[01]\\d|12[0-7]))\\.${byte}\\.${byte}(?![\\d.])`,
);
const MAC = /(?<![0-9a-f:])([0-9a-f]{2}[:-]){5}[0-9a-f]{2}(?![0-9a-f:])/i;
/** 설계의 몇째 판인지 이야기할 때만 가려 부르는 이름. 주소, 화면, 폴더, 문서에는 그것이 무엇인지로 이름을 짓는다 */
const TALK = /시즌\s?\d|season[-_ ]?\d/i;
const TALKED = "이야기할 때만 쓰는 이름이다: 그것이 무엇인지로 이름을 짓는다";

/** 서버의 칸 하나 (파일이나 폴더) */
const inside = (names: string) => new RegExp(`^server/src/(${names})(\\.rs|/)`);
const COMMENT = /\/\/.*$/;

const RULES: Rule[] = [
  eachLine(
    /^server\/src\/(?!store(\.rs|\/)).*\.rs$/,
    SQL,
    "SQL은 server/src/store에만 쓴다",
    COMMENT,
  ),
  ...["types", "bundle", "work", "live", "photo", "store"].map((name) =>
    eachLine(
      inside(name),
      /\b(axum|rmcp)\b/,
      `${name}은 웹과 MCP를 모른다: 문(api, mcp)에서 받아 work를 부른다`,
      COMMENT,
    ),
  ),
  eachLine(
    inside("api|mcp|who"),
    /\b(store|Store)\b/,
    "문은 work를 부른다: 저장을 바로 부르지 않는다",
    COMMENT,
  ),
  eachLine(inside("api|who"), /\brmcp\b/, "MCP는 mcp에서만 쓴다", COMMENT),
  eachLine(inside("mcp"), /\bapi\b/, "문끼리 서로 부르지 않는다: 같은 일은 work에 둔다", COMMENT),
  eachLine(inside("api"), /\bmcp\b/, "문끼리 서로 부르지 않는다: 같은 일은 work에 둔다", COMMENT),
  eachLine(/^web\/.*\.(html|css)$/, OUTSIDE, "바깥 주소를 부르지 않는다: 우리 파일로 둔다"),
  eachLine(/./, HOME_IP, "집의 주소를 공개 레포에 적지 않는다 (horibot 0052의 9)"),
  eachLine(/./, MAC, "기기 번호(MAC)를 공개 레포에 적지 않는다 (horibot 0052의 9)"),
  eachLine(/./, TALK, TALKED),
  (path) => (TALK.test(path) ? [`${path} ${TALKED}`] : []),
  (path) =>
    path.endsWith(".py") ? [`${path} Python은 설계 쪽에만 둔다: 여기는 Rust와 TypeScript`] : [],
  (path) =>
    path.endsWith(".glb") && !path.startsWith("fixtures/small/")
      ? [`${path} 로봇의 3D를 공개 레포에 넣지 않는다 (시험용 작은 묶음만 둔다)`]
      : [],
  (path, lines) => (/(^|\/)compose[^/]*\.ya?ml$/.test(path) ? doors(path, lines) : []),
];

/** compose에서 밖에 문을 여는 것은 정문뿐이다 */
function doors(path: string, lines: string[]): string[] {
  const { services = {} } = parse(lines.join("\n")) as {
    services?: Record<string, { ports?: unknown; network_mode?: unknown }>;
  };
  return Object.entries(services).flatMap(([name, { ports, network_mode }]) =>
    name !== "gate" && (ports || network_mode)
      ? [`${path} ${name}이 밖에 문을 연다: 문은 정문(gate)만 연다`]
      : [],
  );
}

function* walk(folder: string): Generator<string> {
  const entries = readdirSync(folder, { withFileTypes: true });
  for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (SKIP.has(entry.name)) continue;
    const path = join(folder, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else yield path;
  }
}

/** 어긴 자리 전부. 없으면 빈 목록 */
export function structure(root: string): string[] {
  const found: string[] = [];
  for (const file of walk(root)) {
    const path = relative(root, file).split(sep).join("/");
    const lines = BINARY.test(path) ? [] : readFileSync(file, "utf8").split(/\r?\n/);
    for (const rule of RULES) found.push(...rule(path, lines));
  }
  const web = join(root, "web/src");
  if (existsSync(web)) {
    for (const entry of readdirSync(web, { withFileTypes: true })) {
      if (entry.isDirectory() && !WEB.includes(entry.name)) {
        found.push(`web/src/${entry.name} 정한 폴더가 아니다: ${WEB.join(", ")}`);
      }
    }
  }
  return found;
}
