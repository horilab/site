// 설계를 따라가기: 바뀌면 저절로 새 판이 올라가고, 깨지면 앞 판이 남고 다르다고 알린다.
//
// 설계 프로그램은 가짜(fake-design.ts)이고, NAS는 이 PC의 폴더다. 검사, 정지 그림, 올리기(rclone)는 진짜다.

import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { GuideEntry, Index } from "../../web/src/contract/index";
import { Follow } from "../src/follow";
import type { Plan } from "./fake-design";

const FAKE = resolve(import.meta.dirname, "fake-design.ts");
const SETTLE = 300;
const DAY = (day: number) => `2027-01-0${day}T09:00:00+09:00`;

/** 이 PC의 rclone. 없으면 이 시험은 건너뛴다 */
const settings = join(homedir(), "horilab-site.env");
if (existsSync(settings)) process.loadEnvFile(settings);
const has = (() => {
  try {
    execFileSync(process.env.RCLONE ?? "rclone", ["version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

describe.skipIf(!has)("설계를 따라가기", () => {
  let folder: string;
  let nas: string;
  let home: string;
  let design: string;
  const said: string[] = [];
  beforeAll(() => {
    folder = mkdtempSync(join(tmpdir(), "site-follow-test-"));
    nas = join(folder, "nas");
    home = join(folder, "home");
    design = join(folder, "design");
    for (const path of [nas, home, design]) mkdirSync(path);
    // 읽어 온 설정은 이 PC의 진짜 것이다. 시험은 임시 폴더에만 올린다
    process.env.SITE_NAS = nas;
    delete process.env.RCLONE_CONFIG;
  });
  beforeEach(() => void said.splice(0));
  afterAll(() => rmSync(folder, { recursive: true, force: true, maxRetries: 5 }));

  const plan = (plan: Plan) => writeFileSync(join(design, "design.json"), JSON.stringify(plan));
  const follow = () =>
    new Follow({
      program: [process.execPath, FAKE, design],
      ...{ home, settle: SETTLE, say: (line: string) => said.push(line) },
    }).run();
  const made = () => readFileSync(join(design, "made.log"), "utf8").trim().split("\n").length;
  /** NAS에 올라가 있는 표의 가이드 */
  const seen = (): GuideEntry => {
    const index = JSON.parse(readFileSync(join(nas, "bundles/index.json"), "utf8")) as Index;
    return index.robots[0]!.guides[0]!;
  };
  const editions = (place = "boxarm/boxes") => readdirSync(join(nas, "bundles", place));

  it("처음에는 만들어 올리고, 그대로면 아무것도 하지 않는다", async () => {
    plan({ at: DAY(1), notes: ["글이 없는 단계: 나사-3"] });
    await follow();
    const { now, state, remarks, steps } = seen();
    expect([state, remarks]).toEqual([{ kind: "same" }, ["글이 없는 단계: 나사-3"]]);
    expect(Date.parse(now.made_at)).toBe(Date.parse(DAY(1)));
    const picture = join(nas, "stills/boxarm/boxes", now.print);
    expect(readdirSync(picture).sort()).toEqual(steps.map(({ id }) => `${id}.webp`).sort());
    expect(readdirSync(join(nas, "bundles/boxarm/boxes", now.print))).toContain("parts.glb.br");

    const before = made();
    await follow();
    expect(made()).toBe(before);
  });

  it("치수가 바뀌고 앞에 단계가 끼면 새 판이 되고, 앞 판도 남는다", async () => {
    const before = seen();
    const prints = { "lid-on-servo": "00000000000000aa" };
    plan({ at: DAY(2), prints, first: "new-washer" });
    await follow();
    const { now, steps, state, remarks } = seen();
    expect(state).toEqual({ kind: "same" });
    expect(remarks).toBeUndefined();
    expect(steps.map(({ id }) => id)).toEqual(["new-washer", ...before.steps.map(({ id }) => id)]);
    expect(steps.find(({ id }) => id === "lid-on-servo")?.print).toBe(prints["lid-on-servo"]);
    expect(editions().sort()).toEqual([before.now.print, now.print].sort());
  });

  it("형상에 닿지 않는 고침에는 새 판을 내지 않는다", async () => {
    const before = seen();
    const prints = { "lid-on-servo": "00000000000000aa" };
    plan({ at: DAY(3), prints, first: "new-washer", slow: 1 });
    await follow();
    expect(seen()).toEqual(before);
    expect(said.at(-1)).toContain("보이는 것은 그대로다");
  });

  it.each([
    ["프로그램이 멈추면", { crash: "SyntaxError: s2_j3.py 40줄" }, "SyntaxError: s2_j3.py 40줄"],
    ["묶음이 틀리면", { broken: true }, "nothing"],
    ["단계가 말없이 사라지면", { gone: "lid-screw" }, "lid-screw"],
  ])("%s 앞 판이 남고 까닭을 알린다", async (_, wrong, reason) => {
    const before = seen();
    plan({ at: DAY(4), ...wrong });
    await follow();
    const { now, state } = seen();
    expect(now).toEqual(before.now);
    expect(state.kind === "differs" && state.reason).toContain(reason);
    // 설계가 그대로면 되풀이하지 않고, 때가 되면 한 번 더 해 본다
    const tried = made();
    await follow();
    expect(made()).toBe(tried);
    const file = join(home, "follow.json");
    const memory = JSON.parse(readFileSync(file, "utf8")) as {
      designs: { "boxarm/boxes": { failed: number } };
    };
    memory.designs["boxarm/boxes"].failed -= 60 * 60_000;
    writeFileSync(file, JSON.stringify(memory));
    await follow();
    expect(made()).toBe(tried + 1);
  });

  it("고침을 되돌리면 앞의 설계가 다시 지금 것이다", async () => {
    plan({ at: DAY(1), notes: ["글이 없는 단계: 나사-3"] });
    await follow();
    const { now, state } = seen();
    expect(state).toEqual({ kind: "same" });
    expect(Date.parse(now.made_at)).toBe(Date.parse(DAY(1)));
  });

  it("고치는 동안에는 기다리고, 만드는 중에 또 바뀌면 그만두고 새것을 만든다", async () => {
    const before = made();
    plan({ at: DAY(5), slow: 20_000 });
    const done = follow();
    // 고치는 중: 볼 때마다 다르다
    await sleep(SETTLE);
    plan({ at: DAY(5), slow: 20_001 });
    await expect.poll(() => made(), { timeout: 10_000 }).toBe(before + 1);
    expect(seen().state).toEqual({ kind: "making" });
    const prints = { "lid-screw": "00000000000000bb" };
    plan({ at: DAY(6), prints, differs: "차례에 없는 부품: 새 고리" });
    await done;
    expect(made()).toBe(before + 2);
    const { now, state } = seen();
    // 만들었지만 빠진 것이 있는 판: 새것을 보이고, 다르다고 알린다
    expect(Date.parse(now.made_at)).toBe(Date.parse(DAY(6)));
    expect(state).toEqual({ kind: "differs", reason: "차례에 없는 부품: 새 고리" });
  });

  it("NAS가 꺼져 있으면 켜진 뒤에 올린다", async () => {
    plan({ at: DAY(7), prints: { "lid-screw": "00000000000000cc" } });
    process.env.SITE_NAS = join(folder, "design/design.json/off");
    await follow();
    expect(said.join("\n")).toContain("올리지 못했다");
    process.env.SITE_NAS = nas;
    const before = made();
    await follow();
    expect(made()).toBe(before);
    expect(Date.parse(seen().now.made_at)).toBe(Date.parse(DAY(7)));
    expect(seen().state).toEqual({ kind: "same" });
  });
});
