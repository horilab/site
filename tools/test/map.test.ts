// 전체 지도 그리기: 작은 레포 둘(진짜 git, 진짜 판 기록)을 그려 무엇이 나오는지 본다. 묶음의 검사는 서버의 것 그대로다.

import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { CodeInside, CodeType } from "../../web/src/contract/code";
import type { Box4, Map as Whole, Point } from "../../web/src/contract/map";
import { PACKAGE } from "../../web/src/map/logic/sizes";
import { type Given, look, make } from "../src/map/draw";
import { fold } from "../src/map/flow";
import { lines, wide } from "../src/map/measure";
import { overview } from "../src/map/overview";
import type { CodePackage } from "../src/map/relate";
import { smallRepos } from "../src/small-repos";

const ROOT = resolve(import.meta.dirname, "../..");

let folder: string;
let given: Given;
beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), "site-map-test-"));
  given = await smallRepos(folder);
});
afterAll(() => rmSync(folder, { recursive: true, force: true, maxRetries: 5 }));

async function draw(seen: Given = given) {
  const out = join(folder, "out");
  const odd = await make(seen, out);
  const read = (name: string): unknown => JSON.parse(readFileSync(join(out, name), "utf8"));
  return { out, odd, map: read("map.json") as Whole, code: read("code.json") as CodeInside };
}

/** 레포의 파일 하나를 잠깐 고쳐 그린다. 그리고 나면 되돌린다 */
const changed = (file: string, from: string, to: string) => within(file, from, to, () => draw());

async function within<T>(file: string, from: string, to: string, see: () => Promise<T>) {
  const path = join(folder, file);
  const before = readFileSync(path, "utf8");
  expect(before).toContain(from);
  writeFileSync(path, before.replace(from, to));
  try {
    return await see();
  } finally {
    writeFileSync(path, before);
  }
}

describe("작은 레포 둘의 지도", () => {
  let map: Whole;
  let code: CodeInside;
  beforeAll(async () => {
    const drawn = await draw();
    expect(drawn.odd).toEqual([]);
    // 서버의 검사를 지난다: 가리키는 것이 모두 있고 크기가 쓸 수 있는 값이다
    execFileSync("cargo", ["run", "-q", "--bin", "site", "--", "check", drawn.out], { cwd: ROOT });
    ({ map, code } = drawn);
  });

  const type = (home: string, id: string): CodeType => {
    const found = code.packages.find((one) => one.id === home)?.types.find((one) => one.id === id);
    if (!found) throw new Error(`${home}에 ${id}가 없다`);
    return found;
  };
  const linksOf = (home: string, id: string) =>
    type(home, id).links?.map(
      ({ package: from, to, how }) => `${how} ${from.split("-").at(-1)} ${to}`,
    );

  it("세 언어의 꾸러미와 그 사이의 의존이 나온다", () => {
    expect(
      map.code.packages.map(({ id, title, language, note, uses }) => [
        id,
        title,
        language,
        note,
        uses,
      ]),
    ).toEqual([
      ["boxarm/crates-api", "api", "rust", "컨트롤러와 말하는 타입", undefined],
      [
        "boxarm/crates-controller",
        "controller",
        "rust",
        "팔을 움직이는 프로그램",
        ["boxarm/crates-api"],
      ],
      [
        "boxarm/crates-robot-module",
        "robot-module",
        "rust",
        "놀이와 컨트롤러 사이의 다리",
        ["boxarm/crates-api"],
      ],
      ["boxgame/modules-game", "game", "python", "놀이 한 판의 진행", ["boxgame/modules-rules"]],
      ["boxgame/modules-rules", "rules", "python", "놀이의 규칙", undefined],
      // 어느 꾸러미에도 들지 않은 코드도 빠지지 않는다
      ["boxgame/tools-python", "tools", "python", "", undefined],
      ["boxgame/web", "web", "typescript", "놀이 화면", undefined],
    ]);
  });

  it("타입의 이름, 설명, 속, 하는 일이 세 언어에서 같은 꼴로 나온다", () => {
    const told = (home: string, id: string) => {
      const { kind, note, fields = [], methods = [] } = type(home, id);
      const text = (all: { name: string; type: string }[]) =>
        all.map((one) => `${one.name}: ${one.type}`);
      return [kind, note, text(fields), text(methods)];
    };
    expect(told("boxarm/crates-api", "Request")).toEqual([
      ...["enum", "팔에게 시키는 일"],
      ...[["MoveTo: Pose", "Turn: joint: usize, by: f64", "Stop: "], []],
    ]);
    // 밖에 연 것이 먼저 선다. 구현한 트레이트의 것은 세지 않는다
    expect(told("boxarm/crates-controller", "Controller")).toEqual([
      ...["struct", "팔 하나를 쥔 컨트롤러"],
      ...[
        ["pose: Pose", "asked: Option<Request>"],
        ["run: (Request) → bool", "step: ()"],
      ],
    ]);
    // `__init__`이 제 안에 두는 것도 필드다
    expect(told("boxgame/modules-game", "Match")).toEqual([
      ...["class", "놀이 한 판의 진행"],
      ...[["rules: Rules", "turn: Turn", "log: Log"], ["play: (Turn) → bool"]],
    ]);
    expect(told("boxgame/modules-rules", "Turn")).toEqual([
      ...["enum", "누구 차례인가"],
      ...[['ROBOT: "robot"', 'HUMAN: "human"'], []],
    ]);
    expect(told("boxgame/web", "State")).toEqual([
      ...["interface", "지금 보이는 것", ["turn: Turn", "left: number"], []],
    ]);
    expect(told("boxgame/web", "App")).toEqual(["screen", "화면 전체", ["state: State"], []]);
  });

  it("관계는 가까운 것부터 찾고, 가장 굳은 것 하나만 적는다", () => {
    expect(linksOf("boxarm/crates-controller", "Controller")).toEqual([
      "is api Answer",
      "has api Pose",
      "has api Request",
    ]);
    expect(linksOf("boxarm/crates-robot-module", "Bridge")).toEqual([
      "has module Guest",
      "uses api Request",
      "uses api Pose",
      "uses module Refused",
    ]);
    expect(linksOf("boxgame/modules-game", "QuietMatch")).toEqual(["is game Match"]);
    // 이름이 같아도 의존하지 않는 꾸러미의 것과는 잇지 않는다
    expect(linksOf("boxgame/web", "State")).toEqual(["has boxgame/web Turn"]);
    expect(linksOf("boxgame/web", "App")).toEqual([
      "has boxgame/web State",
      "has boxgame/web Boxes",
    ]);
  });

  it("시험과 저절로 만든 파일은 그리지 않는다", () => {
    const all = code.packages.flatMap(({ types }) => types.map(({ id }) => id));
    for (const hidden of ["NotShown", "Hidden", "Made"]) expect(all).not.toContain(hidden);
    const paths = code.packages.flatMap(({ files }) => files.map(({ path }) => path));
    expect(paths.filter((path) => /test|made/.test(path))).toEqual([]);
  });

  it("파일의 설명은 맨 위 것만이고, 밖에서 부르는 함수가 달린다", () => {
    const files = new Map(
      code.packages.flatMap(({ files }) => files.map((one) => [one.path, one])),
    );
    const { note, calls } = files.get("web/src/state.ts")!;
    expect([note, calls]).toEqual(["놀이의 상태", [{ name: "next", type: "(Turn) → Turn" }]]);
    expect(files.get("tools/count.py")!.calls).toEqual([
      { name: "count", type: "(list[str]) → int" },
    ]);
  });

  it("타입의 상자는 파일 안에, 파일은 겹치지 않게 놓인다", () => {
    for (const { files, types } of code.packages) {
      for (const { file, box } of types) expect(inside(box, files[file]!.box)).toBe(true);
      for (const [i, one] of files.entries())
        for (const other of files.slice(i + 1)) expect(apart(one.box, other.box)).toBe(true);
    }
  });

  it("도는 것은 제 자리 안에 서고, 선은 남의 상자를 지나지 않는다", () => {
    const { places, programs, links } = map.system;
    for (const { place, box } of programs)
      expect(inside(box, places.find(({ id }) => id === place)!.box)).toBe(true);
    for (const { from, to, path } of links) {
      expect(path.length).toBeGreaterThan(1);
      for (const { id, box } of programs)
        if (id !== from && id !== to)
          for (const part of parts(path))
            expect(apart(part, box), `${from} → ${to}: ${id}`).toBe(true);
    }
  });

  it("흐름은 기록에서 뽑고, 되풀이는 접고, 셈만 시키는 물음은 모은다", () => {
    const [flow] = map.flows;
    expect(flow).toMatchObject({ id: "first-box", record: "2026-12-31_05-51-00_real-game" });
    expect(flow!.lanes).toEqual(["game", "robot-module", "chooser"]);
    expect(
      flow!.rows.map(({ from, to, kind, name, took }) => [from, to, kind, name, took]),
    ).toEqual([
      [0, 1, "ask", "take_control", 0.004],
      [0, 1, "ask", "move", 0.012],
      // 되풀이된 줄의 때는 가운데 값이다
      [1, 0, "reply", "done", 0.82],
      [0, 1, "ask", "fk, ik", 0.153],
      [0, 2, "ask", "Choose", undefined],
      [2, 0, "reply", "Chosen", 0.4],
    ]);
    expect(flow!.loops).toEqual([
      { first: 1, last: 2, times: 3 },
      { first: 3, last: 3, times: 6 },
    ]);
    expect(flow!.rows[0]!.note).toBe("조종권을 받는다");
  });

  it("처음으로 적은 메시지가 여럿이면 끝에서 가장 가까운 것부터 보인다", async () => {
    const drawn = await changed(
      "boxgame/docs/architecture.toml",
      'from = "take_control"',
      'from = "done"',
    );
    expect(drawn.map.flows[0]!.rows.map(({ name }) => name)).toEqual([
      ...["done", "fk, ik", "Choose", "Chosen"],
    ]);
  });

  it("같은 것을 그리면 같은 것이 나온다", async () => {
    const again = await draw();
    expect(again.map).toEqual(map);
    expect(again.code).toEqual(code);
  });
});

describe("적은 것과 코드가 어긋나면 그것만 빼고 그리면서 알린다", () => {
  const ARM = "boxarm/docs/architecture.toml";
  const GAME = "boxgame/docs/architecture.toml";
  const FLOW = '상자 놀이의 흐름 "둘러보고 상자 하나를 고른다"';
  it.each([
    [
      "띄우는 파일이 없다",
      [GAME, 'runs = ["stacks/real.toml#chooser"]', 'runs = ["stacks/real.toml#choser"]'],
      [
        "상자 놀이의 고르기: 띄우는 파일이 없다 (stacks/real.toml#choser)",
        "상자 놀이: 도는데 지도에 없다 (stacks/real.toml#chooser)",
      ],
    ],
    [
      "새로 도는 것을 적지 않았다",
      [
        "boxgame/stacks/real.toml",
        'name = "game"',
        'name = "game"\n\n[[process]]\nname = "camera"',
      ],
      ["상자 놀이: 도는데 지도에 없다 (stacks/real.toml#camera)"],
    ],
    [
      "꾸러미의 자리가 바뀌었다",
      [GAME, '"modules/rules"]', '"modules/rule"]'],
      ["상자 놀이의 놀이: 꾸러미가 없다 (modules/rule)"],
    ],
    [
      "잇는 곳이 없다",
      [GAME, '{ to = "game", kind = "api"', '{ to = "gone", kind = "api"'],
      ["상자 놀이의 놀이 화면: 잇는 곳이 지도에 없다 (gone)"],
    ],
    [
      "땅에 없는 자리다",
      [GAME, 'row = "screen"', 'row = "sky"'],
      ["상자 놀이의 놀이 화면: 그런 자리가 없다 (people의 sky)"],
    ],
    [
      "이름이 둘이다",
      [GAME, 'id = "screen"', 'id = "arm"'],
      ["상자 놀이의 놀이 화면: 같은 이름이 이미 있다 (arm)"],
    ],
    [
      "기록에 남는 이름이 다르다",
      [ARM, 'speaks = ["robot-module/*"]', 'speaks = ["bridge/*"]'],
      [`${FLOW}: 지도에 없는 이름이 있다 (robot-module/arm)`],
    ],
    [
      "그런 판의 기록이 없다",
      [GAME, 'record = "real-game"', 'record = "real-match"'],
      [`${FLOW}: 뽑을 판의 기록이 없다 (real-match)`],
    ],
  ])("%s", async (_, [file, from, to], told) => {
    const { odd, map } = await changed(file!, from!, to!);
    expect(odd).toEqual(told);
    expect(map.odd).toEqual(told);
    expect(map.system.programs.length).toBeGreaterThan(5);
    expect(map.code.packages).toHaveLength(7);
  });

  it("판의 기록을 NAS로 옮겨 이 PC에 없으면 앞 지도의 흐름을 그대로 쓴다", async () => {
    const { map } = await draw();
    const { odd, map: again } = await draw({
      ...given,
      records: join(folder, "없음"),
      before: map.flows,
    });
    expect(odd).toEqual([]);
    expect(again.flows).toEqual(map.flows);
  });

  it("적은 글이 깨지면 어느 파일의 몇째 줄인지 알리고 멈춘다. 지문은 답해서 옛 지도가 그대로인 척하지 않는다", async () => {
    const line = readFileSync(join(folder, GAME), "utf8").split("\n").indexOf('id = "screen"') + 1;
    await within(GAME, 'id = "screen"', 'id = "screen', async () => {
      await expect(draw()).rejects.toThrow(`${GAME} ${line}째 줄: `);
      expect(await look(given)).toMatch(/^[0-9a-f]{16}$/);
    });
  });

  it("그리는 코드의 커밋이 바뀌면 다시 그린다: 화면과 같이 쓰는 크기나 꾸러미만 바뀌어도", async () => {
    expect(await look({ ...given, code: "다음 커밋" })).not.toBe(await look(given));
    expect(await look({ ...given })).toBe(await look(given));
  });

  it("못 그린 까닭은 표준 오류의 마지막 줄이다", () => {
    const { status, stderr } = spawnSync(
      process.execPath,
      [join(ROOT, "tools/src/map/draw.ts"), "make"],
      { encoding: "utf8" },
    );
    expect(status).toBe(1);
    expect(stderr.trim().split(/\r?\n/).at(-1)).toMatch(/^쓰는 법: node draw\.ts look/);
  });

  it("상자가 땅에 다 안 들어가면 얼마나 키울지 알리고 멈춘다", async () => {
    const place = given.ground.place.map((one) =>
      one.id === "pc" ? { ...one, box: [220, 0, 330, 300] as Box4 } : one,
    );
    await expect(draw({ ...given, ground: { ...given.ground, place } })).rejects.toThrow(
      /PC의 자리가 모자란다: map\/places\.toml에서 높이를 \d+만큼 키운다/,
    );
  });
});

it("꾸러미의 이름은 가장 멀리서 볼 때도 상자에 들어간다: 화면에서 더 작아지지 않아 상자보다 커진다", async () => {
  const names = { kinematics: 1, perception: 1, "horilab-record": 2, bus: 1 };
  const packages = Object.keys(names).map((id) => ({
    id,
    title: id,
    repo: "boxarm",
    folder: id,
    uses: [],
  }));
  const { boxes } = await overview(
    packages as unknown as CodePackage[],
    new Map(packages.map(({ id }) => [id, [300, 200] as Point])),
  );
  const size = PACKAGE.least / PACKAGE.legible;
  for (const [name, rows] of Object.entries(names)) {
    const [, , width, height] = boxes.get(name)!.at;
    const longest = Math.max(...name.split(/(?<=-)/).map((part) => wide(part, size, true)));
    expect(longest, name).toBeLessThanOrEqual(width - PACKAGE.side * 2);
    expect(PACKAGE.above + rows * PACKAGE.line * size, name).toBeLessThanOrEqual(height);
  }
});

describe("되풀이 접기", () => {
  /** `a b a b`처럼 이름만으로 적은 줄들 */
  const rows = (names: string) =>
    names
      .split(" ")
      .map((name, i) => ({ at: i, from: 0, to: 1, kind: "ask" as const, name, took: i }));
  const folded = (names: string) => {
    const { rows: kept, loops } = fold(rows(names));
    const told = loops.map(({ first, last, times }) => `${first}-${last} × ${times}`);
    return [kept.map(({ name }) => name).join(" "), ...told];
  };

  it.each([
    ["되풀이가 없으면 그대로 둔다", "a b c", ["a b c"]],
    ["한 줄", "a b b b c", ["a b c", "1-1 × 3"]],
    ["여러 줄이 한 묶음", "a b c b c d", ["a b c d", "1-2 × 2"]],
    ["가장 많이 접는 묶음을 고른다", "a a b a a b c", ["a a b c", "0-2 × 2"]],
    ["떨어져 있는 것은 접지 않는다", "a b a c a", ["a b a c a"]],
  ])("%s", (_, names, told) => expect(folded(names)).toEqual(told));

  it("때는 되풀이한 것들의 가운데 값이다", () => {
    expect(fold(rows("a a a")).rows).toEqual([{ ...rows("a")[0], took: 1 }]);
  });
});

describe("글의 너비", () => {
  it("한글은 넓고 굵은 글은 조금 더 넓다", () => {
    expect(wide("가나", 10)).toBeGreaterThan(wide("ab", 10));
    expect(wide("가나", 10, true)).toBeGreaterThan(wide("가나", 10));
    expect(wide("", 10)).toBe(0);
  });

  it("낱말 사이에서만 줄이 바뀐다", () => {
    const word = wide("가나다", 10);
    expect(lines("가나다 가나다", 10, word * 2)).toBe(2);
    expect(lines("가나다 가나다", 10, word * 2.2)).toBe(1);
    // 한 낱말이 넘쳐도 끊지 않는다
    expect(lines("가나다", 10, word / 2)).toBe(1);
  });
});

/** 상자끼리 */
const inside = ([x, y, w, h]: Box4, [left, top, wide, high]: Box4) =>
  x >= left && y >= top && x + w <= left + wide && y + h <= top + high;
const apart = ([ax, ay, aw, ah]: Box4, [bx, by, bw, bh]: Box4) =>
  ax >= bx + bw || bx >= ax + aw || ay >= by + bh || by >= ay + ah;
const parts = (path: Point[]) =>
  path.slice(1).map(([x, y], i): Box4 => {
    const [px, py] = path[i]!;
    return [Math.min(x, px), Math.min(y, py), Math.abs(x - px), Math.abs(y - py)];
  });
