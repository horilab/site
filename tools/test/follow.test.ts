// 설계를 따라가기: 바뀌면 저절로 새 판이 올라가고, 깨지면 앞 판이 남고 다르다고 알린다.
//
// 설계 프로그램과 지도 프로그램은 가짜(fake-design.ts, fake-map.ts)이고, NAS는 이 PC의 폴더다. 검사, 정지 그림, 올리기(rclone)는
// 진짜다.

import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { GuideEntry, Index, MapEntry } from "../../web/src/contract/index";
import { Follow, programsIn, sweep, turn } from "../src/follow";
import type { Plan } from "./fake-design";
import type { Code } from "./fake-map";

const FAKES = ["fake-design.ts", "fake-map.ts"].map((name) => resolve(import.meta.dirname, name));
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
    code({ commit: "aaaaaaa", at: DAY(1) });
  });
  beforeEach(() => void said.splice(0));
  afterAll(() => rmSync(folder, { recursive: true, force: true, maxRetries: 5 }));

  const plan = (plan: Plan) => writeFileSync(join(design, "design.json"), JSON.stringify(plan));
  const code = (code: Code) => writeFileSync(join(design, "code.json"), JSON.stringify(code));
  const follow = () =>
    new Follow({
      programs: FAKES.map((fake) => [process.execPath, fake, design]),
      ...{ home, settle: SETTLE, say: (line: string) => said.push(line) },
    }).run();
  const made = () => readFileSync(join(design, "made.log"), "utf8").trim().split("\n").length;
  /** NAS에 올라가 있는 표 */
  const index = () => JSON.parse(readFileSync(join(nas, "bundles/index.json"), "utf8")) as Index;
  const seen = (): GuideEntry => index().robots[0]!.guides[0]!;
  const map = (): MapEntry => index().map!;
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
    [
      "프로그램이 멈추면",
      { crash: "KeyError: 'J3'\ns2_j3.py 40째 줄: KeyError: 'J3'" },
      /^s2_j3\.py 40째 줄: KeyError: 'J3'$/,
    ],
    ["묶음이 틀리면", { broken: true }, /nothing/],
    ["단계가 말없이 사라지면", { gone: "lid-screw" }, /lid-screw/],
  ])("%s 앞 판이 남고 까닭을 알린다", async (_, wrong, reason) => {
    const before = seen();
    plan({ at: DAY(4), ...wrong });
    await follow();
    const { now, state } = seen();
    expect(now).toEqual(before.now);
    expect(state.kind === "differs" && state.reason).toMatch(reason);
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

  describe("전체 지도도 같이 따라간다", () => {
    it("가이드와 같은 길로 올라가 있다. 정지 그림은 없다", () => {
      const { now, state } = map();
      expect(state).toEqual({ kind: "same" });
      const files = readdirSync(join(nas, "bundles/map", now.print));
      expect(files).toEqual(expect.arrayContaining(["map.json", "map.json.br", "code.json.br"]));
      expect(existsSync(join(nas, "stills/map"))).toBe(false);
    });

    it("보이는 것에 닿지 않은 커밋에는 새 지도를 내지 않는다", async () => {
      const before = map();
      code({ commit: "bbbbbbb", at: DAY(2) });
      await follow();
      expect(map()).toEqual(before);
      expect(said.at(-1)).toContain("보이는 것은 그대로다");
    });

    it("보이는 것이 바뀌면 새 지도가 되고, 앞 지도도 남는다", async () => {
      const before = map();
      code({ commit: "ccccccc", at: DAY(3), note: "새 설명" });
      await follow();
      const { now, state } = map();
      expect(state).toEqual({ kind: "same" });
      expect(Date.parse(now.made_at)).toBe(Date.parse(DAY(3)));
      expect(editions("map").sort()).toEqual([before.now.print, now.print].sort());
    });

    it("그리지 못하면 앞 지도가 남고 까닭을 알린다. 가이드는 그대로 간다", async () => {
      const before = map();
      code({ commit: "ddddddd", at: DAY(4), crash: "architecture.toml 3째 줄: 틀렸다" });
      plan({ at: DAY(8), prints: { "lid-screw": "00000000000000dd" } });
      await follow();
      const { now, state } = map();
      expect(now).toEqual(before.now);
      expect(state).toEqual({ kind: "differs", reason: "architecture.toml 3째 줄: 틀렸다" });
      expect(seen().state).toEqual({ kind: "same" });
      expect(Date.parse(seen().now.made_at)).toBe(Date.parse(DAY(8)));
    });

    it("새 코드를 받지 못해 지문도 모르면 앞 것을 두고, 가이드는 그대로 간다", async () => {
      const before = map();
      code({ commit: "eeeeeee", at: DAY(5), lost: true });
      plan({ at: DAY(9), prints: { "lid-screw": "00000000000000ee" } });
      await follow();
      expect(map()).toEqual(before);
      expect(said.join("\n")).toContain("지문을 보지 못했다");
      expect(Date.parse(seen().now.made_at)).toBe(Date.parse(DAY(9)));
    });
  });

  it("같은 자리를 두 프로그램이 내면 뒤에 적힌 것을 쓰고, 번갈아 새로 만들지 않는다", async () => {
    const other = join(folder, "other");
    mkdirSync(other);
    // 단계의 이름은 이어받는다: 말없이 사라지면 검사가 막는다
    copyFileSync(join(design, "known.json"), join(other, "known.json"));
    writeFileSync(join(other, "design.json"), JSON.stringify({ at: DAY(6) } satisfies Plan));
    const both = () =>
      new Follow({
        programs: [design, other].map((from) => [process.execPath, FAKES[0]!, from]),
        ...{ home, settle: SETTLE, say: (line: string) => said.push(line) },
      }).run();
    const before = made();
    await both();
    await both();
    expect(Date.parse(seen().now.made_at)).toBe(Date.parse(DAY(6)));
    expect(made()).toBe(before);
    expect(readFileSync(join(other, "made.log"), "utf8").trim().split("\n")).toHaveLength(1);
  });
});

it("설계 쪽 프로그램은 로봇마다 한 줄씩 적는다", () => {
  const env = { SITE_DESIGN_HORIBEE: "node guide.ts", SITE_DESIGN: "python -X utf8 design.py" };
  expect(programsIn({ ...env, SITE_DESIGN_OLD: "", SITE_DESIGNER: "x", SITE_HOME: "y" })).toEqual([
    ["python", "-X", "utf8", "design.py"],
    ["node", "guide.ts"],
  ]);
});

it("도중에 끊긴 일이 임시 폴더에 남긴 것은 하루 뒤에 치운다", () => {
  const folder = mkdtempSync(join(tmpdir(), "site-sweep-test-"));
  const old = Date.now() / 1000 - 25 * 3600;
  for (const name of ["site-chrome-AAAAAA", "site-dist-BBBBBB", "site-packages-CCCCCC", "other"]) {
    mkdirSync(join(folder, name));
    writeFileSync(join(folder, name, "file"), "");
    utimesSync(join(folder, name), old, old);
  }
  mkdirSync(join(folder, "site-chrome-DDDDDD"));
  sweep(folder);
  expect(readdirSync(folder).sort()).toEqual([
    "other",
    "site-chrome-DDDDDD",
    "site-packages-CCCCCC",
  ]);
  rmSync(folder, { recursive: true });
});

it("한 번에 하나만 돈다. 앞의 것이 너무 오래 끝나지 않으면 딸린 것까지 끊고 다음이 잇는다", async () => {
  const name = `site-test-${process.pid}`;
  const folder = mkdtempSync(join(tmpdir(), "site-turn-test-"));
  const note = join(folder, "running.json");
  const code = pathToFileURL(resolve(import.meta.dirname, "../src/follow.ts")).href;
  // 자물쇠를 쥔 채 딸린 프로그램 하나와 함께 멈춰 있다
  const stay = `
    import { spawn } from "node:child_process";
    const { turn } = await import(${JSON.stringify(code)});
    await turn(${JSON.stringify(name)}, ${JSON.stringify(note)});
    const own = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
    console.log(own.pid);
    setInterval(() => {}, 1000);`;
  const stayer = spawn(process.execPath, ["--input-type=module", "-e", stay]);
  const [own] = (await once(stayer.stdout, "data")) as [Buffer];

  expect(await turn(name, note)).toBe("busy");
  expect(stayer.exitCode).toBeNull();
  expect(await turn(name, note, 0)).toBe("stuck");
  await vi.waitFor(() => expect(() => process.kill(Number(own), 0)).toThrow());
  expect(await turn(name, note)).toBe("mine");
  rmSync(folder, { recursive: true });
});
