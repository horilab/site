// 시험용 지도 프로그램. 폴더의 code.json 하나가 레포들의 지금 모습이고, 묶음은 작은 지도를 그것대로 고친 것이다 (부르는 법은
// follow.ts).
//
//     node fake-map.ts <폴더> look | make map <빈 폴더>

import { createHash } from "node:crypto";
import { cpSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import type { Map as Whole } from "../../web/src/contract/map.ts";

/** 레포들의 지금 모습 */
export interface Code {
  /** 마지막 커밋과 그 때 */
  commit: string;
  at: string;
  /** 지도에 보이는 것 하나 */
  note?: string;
  /** 받지 못한다: 지문도 답하지 못한다 */
  lost?: boolean;
  /** 그리다 멈춘다 */
  crash?: string;
}

const SMALL = resolve(import.meta.dirname, "../../fixtures/small/map");

function stop(reason: string): never {
  console.error(`Error: …\n    at …\n${reason}`);
  process.exit(1);
}

if (import.meta.main) {
  const [home, what, , out] = process.argv.slice(2) as [string, string, string, string];
  const text = readFileSync(join(home, "code.json"));
  const print = createHash("sha256").update(text).digest("hex").slice(0, 16);
  const { commit, at, note, lost, crash } = JSON.parse(text.toString()) as Code;
  if (lost) stop("fatal: unable to access");
  if (what === "look") {
    console.log(JSON.stringify([{ name: "map", print }]));
  } else {
    if (crash) stop(crash);
    const folder = join(out, "bundle");
    cpSync(join(SMALL, readdirSync(SMALL)[0]!), folder, { recursive: true });
    const map = JSON.parse(readFileSync(join(folder, "map.json"), "utf8")) as Whole;
    map.made_at = at;
    for (const repo of map.repos) Object.assign(repo, { commit, at });
    if (note) map.system.programs[0]!.note = note;
    writeFileSync(join(folder, "map.json"), JSON.stringify(map));
    writeFileSync(join(out, "made.json"), JSON.stringify({ print, notes: [] }));
  }
}
