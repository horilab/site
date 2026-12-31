// 시험용 설계 프로그램. 폴더의 design.json 하나가 가이드의 설계이고, 묶음은 시험용 상자 팔을 그것대로 고친 것이다. 모형은 늘
// 그대로다 (부르는 법은 follow.ts).
//
//     node fake-design.ts <폴더> look | make <자리> <빈 폴더>

import { createHash } from "node:crypto";
import {
  appendFileSync,
  cpSync,
  existsSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import type { Guide } from "../../web/src/contract/guide.ts";

/** 가이드의 설계 */
export interface Plan {
  /** 설계가 바뀐 때 */
  at: string;
  /** 단계마다의 지문. 하는 일이 바뀌면 달라진다 */
  prints?: Record<string, string>;
  /** 맨 앞에 끼운 단계의 이름 */
  first?: string;
  /** 말없이 뺀 단계 */
  gone?: string;
  /** 없는 부품을 부른다: 검사에서 막힌다 */
  broken?: boolean;
  /** 프로그램이 멈춘다 */
  crash?: string;
  /** 만드는 데 걸리는 시간 [ms] */
  slow?: number;
  notes?: string[];
  differs?: string;
}

const GUIDE = "boxarm/boxes";
const MODEL = "boxarm/model";
const SMALL = resolve(import.meta.dirname, "../../fixtures/small");
const only = (folder: string) => join(folder, readdirSync(folder)[0]!);

if (import.meta.main) {
  const [home, what, name, out] = process.argv.slice(2) as [string, string, string, string];
  const text = readFileSync(join(home, "design.json"));
  const print = createHash("sha256").update(text).digest("hex").slice(0, 16);
  if (what === "look") {
    const designs = [
      { name: GUIDE, print },
      { name: MODEL, print: "model" },
    ];
    console.log(JSON.stringify(designs));
  } else if (name === MODEL) {
    cpSync(only(join(SMALL, MODEL)), join(out, "bundle"), { recursive: true });
    writeFileSync(join(out, "made.json"), JSON.stringify({ print: "model", notes: [] }));
  } else {
    appendFileSync(join(home, "made.log"), `${print}\n`);
    const plan = JSON.parse(text.toString()) as Plan;
    await sleep(plan.slow ?? 0);
    if (plan.crash) {
      console.error(`Traceback\n${plan.crash}`);
      process.exit(1);
    }
    cpSync(only(join(SMALL, GUIDE)), join(out, "bundle"), { recursive: true });
    const file = join(out, "bundle", "guide.json");
    const guide = JSON.parse(readFileSync(file, "utf8")) as Guide;
    const [bottom, top] = guide.chapters;
    guide.made_at = plan.at;
    for (const step of guide.chapters.flatMap(({ steps }) => steps))
      step.print = plan.prints?.[step.id] ?? step.print;
    if (plan.first)
      bottom!.steps.unshift({ ...bottom!.steps[0]!, id: plan.first, title: "새로 끼운 단계" });
    // 한번 나온 단계가 없어지면 그 이름을 적는다. 말없이 뺀 것(gone)만 빼고
    const known = join(home, "known.json");
    const ever = existsSync(known) ? (JSON.parse(readFileSync(known, "utf8")) as string[]) : [];
    const now = guide.chapters.flatMap(({ steps }) => steps.map(({ id }) => id));
    guide.removed = ever.filter((id) => !now.includes(id));
    writeFileSync(known, JSON.stringify([...new Set([...ever, ...now])]));
    if (plan.gone) top!.steps = top!.steps.filter(({ id }) => id !== plan.gone);
    if (plan.broken) bottom!.steps[0]!.placed.push("nothing");
    writeFileSync(file, `${JSON.stringify(guide)}\n`);
    const again = existsSync(join(home, "design.json")) && readFileSync(join(home, "design.json"));
    if (!again || !again.equals(text)) process.exit(3);
    const { notes = [], differs } = plan;
    writeFileSync(join(out, "made.json"), JSON.stringify({ print, notes, differs }));
  }
}
