// 경계를 어긴 코드가 정말 막히는지 본다. 경계는 docs/decisions/0001-site-build.md의 3이다.
//
// 화면의 경계는 린트가(eslint.config.js), 나머지는 구조 검사가(tools/src/structure.ts) 막는다. 여기서는 일부러 어긴
// 코드를 넣어 걸리는 것을 본다. 지금 레포가 깨끗한지는 `corepack pnpm lint`와 아래 마지막 시험이 본다.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

import { ESLint } from "eslint";
import { afterEach, describe, expect, it } from "vitest";

import { structure } from "../src/structure.ts";

const ROOT = resolve(import.meta.dirname, "../..");
const eslint = new ESLint({ cwd: ROOT });

/** 그 자리에 이런 코드가 있다면 나오는 말 */
async function lint(path: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: join(ROOT, path) });
  return (result?.messages ?? []).map((m) => `${m.ruleId}: ${m.message}`);
}

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true });
});

/** 파일 몇 개만 든 레포 */
function repo(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "walls-"));
  folders.push(root);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

describe("화면의 경계 (린트)", () => {
  it.each([
    [
      "draw에서 React",
      "web/src/draw/wrong.ts",
      `import { useState } from "react";\nexport const wrong = useState;`,
      /draw는 그리기만/,
    ],
    [
      "draw에서 가이드",
      "web/src/draw/wrong.ts",
      `import { timetable } from "../guide/logic/time";\nexport const wrong = timetable;`,
      /draw는 그리기만/,
    ],
    [
      "화면에서 바로 통신",
      "web/src/guide/Wrong.tsx",
      `export const wrong = () => fetch("/api/state");`,
      /data 폴더에서만/,
    ],
    [
      "window를 거친 통신",
      "web/src/home/Wrong.tsx",
      `export const wrong = () => window.fetch("/api/state");`,
      /data 폴더에서만/,
    ],
    [
      "화면에서 바로 저장",
      "web/src/ui/wrong.ts",
      `export const wrong = () => localStorage.setItem("a", "b");`,
      /data 폴더에서만/,
    ],
    [
      "바깥 주소",
      "web/src/home/Wrong.tsx",
      `export const wrong = "https://cdn.example.com/font.woff2";`,
      /바깥 주소/,
    ],
    [
      "글 속의 바깥 주소",
      "web/src/data/wrong.ts",
      "export const wrong = (id: string) => `https://example.com/${id}`;",
      /바깥 주소/,
    ],
    [
      "three 전역 색 설정",
      "web/src/draw/wrong.ts",
      `import { ColorManagement } from "three/webgpu";\nColorManagement.enabled = false;`,
      /전역 색 설정/,
    ],
    [
      "이름을 돌려 쓴 전역 색 설정",
      "web/src/draw/wrong.ts",
      `import * as THREE from "three/webgpu";\nTHREE.ColorManagement.enabled = false;`,
      /전역 색 설정/,
    ],
    [
      "draw에서 WebGL 판 three",
      "web/src/draw/wrong.ts",
      `import { Vector3 } from "three";\nexport const wrong = new Vector3();`,
      /three\/webgpu/,
    ],
    [
      "셈에서 three",
      "web/src/guide/logic/wrong.ts",
      `import { Vector3 } from "three/webgpu";\nexport const wrong = new Vector3();`,
      /draw 폴더에서만/,
    ],
    [
      "가이드에서 three",
      "web/src/guide/Wrong.tsx",
      `import { Vector3 } from "three/webgpu";\nexport const wrong = new Vector3();`,
      /draw 폴더에서만/,
    ],
    [
      "셈에서 React",
      "web/src/guide/logic/wrong.ts",
      `import { useState } from "react";\nexport const wrong = useState;`,
      /셈만 한다/,
    ],
    [
      "셈에서 그리기의 값",
      "web/src/guide/logic/wrong.ts",
      `import { Stage } from "../../draw/stage";\nexport const wrong = Stage;`,
      /셈만 한다/,
    ],
    [
      "셈에서 화면",
      "web/src/guide/logic/wrong.ts",
      `export const wrong = () => document.title;`,
      /셈만 한다/,
    ],
    [
      "메인의 셈에서 화면",
      "web/src/home/logic/wrong.ts",
      `export const wrong = () => document.title;`,
      /셈만 한다/,
    ],
    [
      "메인의 셈에서 그리기의 값",
      "web/src/home/logic/wrong.ts",
      `import { Studio } from "../../draw/studio";\nexport const wrong = Studio;`,
      /셈만 한다/,
    ],
    [
      "메인에서 가이드",
      "web/src/home/Wrong.tsx",
      `import { walkOf } from "../guide/logic/walk";\nexport const wrong = walkOf;`,
      /다른 화면을 부르지 않는다/,
    ],
    [
      "data에서 React",
      "web/src/data/wrong.ts",
      `import { useState } from "react";\nexport const wrong = useState;`,
      /data는 주고받기만/,
    ],
    [
      "ui에서 3D",
      "web/src/ui/Wrong.tsx",
      `import { Mesh } from "three/webgpu";\nexport const wrong = new Mesh();`,
      /draw 폴더에서만/,
    ],
    [
      "ui에서 앱의 상태",
      "web/src/ui/Wrong.tsx",
      `import { create } from "zustand";\nexport const wrong = create;`,
      /ui는/,
    ],
    [
      "app에서 그리기",
      "web/src/app/Wrong.tsx",
      `import { Stage } from "../draw/stage";\nexport const wrong = Stage;`,
      /app은/,
    ],
  ])("막힌다: %s", async (_, path, code, why) => {
    expect(await lint(path, code)).toEqual(expect.arrayContaining([expect.stringMatching(why)]));
  });

  it.each([
    [
      "셈은 그리기의 타입을 쓴다",
      "web/src/guide/logic/right.ts",
      `import type { Moment } from "../../draw/moment";\nexport type Right = Moment;`,
    ],
    ["data는 통신한다", "web/src/data/right.ts", `export const right = () => fetch("/api/state");`],
  ])("%s", async (_, path, code) => {
    expect(await lint(path, code)).toEqual([]);
  });
});

describe("나머지 경계 (구조 검사)", () => {
  const store = `// SQL은 여기에만\npub async fn all() { sqlx::query("select 1"); }\n`;

  it("store 밖의 SQL은 막힌다", () => {
    const files = { "server/src/store.rs": store };
    expect(structure(repo(files))).toEqual([]);
    for (const wrong of [
      `use sqlx::Row;`,
      `pub fn go() { sqlx::query!("select 1"); }`,
      `const GO: &str = "SELECT step FROM done_log WHERE guide = $1";`,
      `const GO: &str = r"insert into note_log (guide) values ($1)";`,
    ]) {
      const found = structure(repo({ ...files, "server/src/api.rs": `//! 문\n${wrong}\n` }));
      expect(found).toEqual([expect.stringMatching(/^server\/src\/api\.rs:2 .*store/)]);
    }
  });

  it.each([
    ["규칙에서 웹", "server/src/work.rs", "use axum::Json;", /work.*모른다/],
    ["규칙에서 MCP", "server/src/work/find.rs", "use rmcp::model::Tool;", /work.*모른다/],
    ["묶음에서 웹", "server/src/bundle/shelf.rs", "fn go(a: axum::Router) {}", /bundle.*모른다/],
    ["알리기에서 웹", "server/src/live.rs", "use axum::response::sse::Sse;", /live.*모른다/],
    ["화면의 문에서 저장", "server/src/api.rs", "use crate::store::Store;", /문은 work를/],
    ["Claude의 문에서 저장", "server/src/mcp/told.rs", "fn go(a: &Store) {}", /문은 work를/],
    ["화면의 문에서 MCP", "server/src/api.rs", "use rmcp::ServerHandler;", /mcp에서만/],
    ["Claude의 문에서 화면의 문", "server/src/mcp.rs", "use crate::api::door;", /서로 부르지/],
  ])("서버의 칸을 넘으면 막힌다: %s", (_, path, wrong, why) => {
    const files = {
      "server/src/work.rs": "//! 웹(axum)과 rmcp를 모른다\nuse crate::store::Store;\n",
      "server/src/api.rs":
        "//! 저장(store)은 work를 거친다\nuse axum::Json;\nuse crate::work::Work;\n",
      "server/src/mcp.rs": "use rmcp::ServerHandler;\nuse crate::work::Work;\n",
    };
    expect(structure(repo(files))).toEqual([]);
    const found = structure(repo({ ...files, [path]: `//! 어긴 파일\n${wrong}\n` }));
    expect(found).toEqual([expect.stringMatching(why)]);
    expect(found[0]).toContain(`${path}:2 `);
  });

  it("DB의 문을 열면 막힌다", () => {
    const compose = (ports: string) =>
      `services:\n  gate:\n    image: nginx:1\n    ports: ["8443:8443"]\n  db:\n    image: postgres:18\n${ports}`;
    expect(structure(repo({ "nas/compose.yaml": compose("") }))).toEqual([]);
    for (const wrong of [
      `    ports: ["5432:5432"]\n`,
      `    ports:\n      - target: 5432\n`,
      `    network_mode: host\n`,
    ]) {
      const found = structure(repo({ "nas/compose.yaml": compose(wrong) }));
      expect(found).toEqual([expect.stringMatching(/^nas\/compose\.yaml .*db.*정문/)]);
    }
  });

  it("html과 css의 바깥 주소는 막힌다", () => {
    const files = {
      "web/index.html": `<script type="module" src="/src/main.tsx"></script>\n<link href="//cdn.example.com/a.css" />\n`,
      "web/src/ui/base.css": `@import url("https://cdn.example.com/font.css");\n`,
    };
    expect(structure(repo(files))).toEqual([
      expect.stringMatching(/^web\/index\.html:2 .*바깥 주소/),
      expect.stringMatching(/^web\/src\/ui\/base\.css:1 .*바깥 주소/),
    ]);
  });

  it("집의 주소와 기기 번호는 막힌다", () => {
    const files = {
      "docs/a.md": "이 PC(127.0.0.1)에서만\n",
      "docs/b.md": `NAS는 ${["192", "168", "0", "9"].join(".")}이다\n`,
      "nas/c.md": `기기 ${["aa", "bb", "cc", "00", "11", "22"].join(":")}\n`,
    };
    expect(structure(repo(files))).toEqual([
      expect.stringMatching(/^docs\/b\.md:1 .*주소/),
      expect.stringMatching(/^nas\/c\.md:1 .*기기 번호/),
    ]);
  });

  it("이야기할 때만 쓰는 이름은 글에서도 폴더에서도 막힌다", () => {
    const [ko, en] = [["시즌", "2"].join(" "), ["season", "2"].join("-")];
    const files = {
      "docs/a.md": `${ko} 팔의 가이드\n`,
      "server/src/types/guide.rs": `/// 가이드의 이름 (예: ${en})\n`,
      [`fixtures/${en}/guide.json`]: "{}\n",
    };
    expect(structure(repo(files))).toEqual([
      expect.stringMatching(/^docs\/a\.md:1 .*이야기할 때만/),
      expect.stringMatching(/^fixtures\/.*\/guide\.json .*이야기할 때만/),
      expect.stringMatching(/^server\/src\/types\/guide\.rs:1 .*이야기할 때만/),
    ]);
  });

  it("만들어 둔 서버 실행 파일은 글로 읽지 않는다", () => {
    expect(structure(repo({ "nas/server/site": ["season", "2"].join("-") }))).toEqual([]);
  });

  it("Python과 시험용이 아닌 3D는 막힌다", () => {
    const files = {
      "fixtures/small/parts.glb": "",
      "tools/src/a.py": "",
      "fixtures/robot/parts.glb": "",
    };
    expect(structure(repo(files))).toEqual([
      expect.stringMatching(/^fixtures\/robot\/parts\.glb .*공개 레포/),
      expect.stringMatching(/^tools\/src\/a\.py .*Python/),
    ]);
  });

  it("정하지 않은 폴더가 생기면 막힌다", () => {
    expect(structure(repo({ "web/src/utils/a.ts": "" }))).toEqual([
      expect.stringMatching(/^web\/src\/utils .*정한 폴더/),
    ]);
  });

  it("지금 레포는 깨끗하다", () => {
    expect(structure(ROOT)).toEqual([]);
  });
});
