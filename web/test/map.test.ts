// 전체 지도의 셈: 주소, 카메라, 선, 찾기, 설명

import { describe, expect, it } from "vitest";

import { designOf, toldOf } from "../src/data/design";
import { around, type Camera, fit, fly, sees, touches, zoomed } from "../src/map/logic/camera";
import { factsOf, lasting, linksOf, usersOf, within } from "../src/map/logic/facts";
import { find } from "../src/map/logic/find";
import { across, bent, head } from "../src/map/logic/lines";
import { grown, levelOf, nameSize, shortName } from "../src/map/logic/near";
import { depthOf, toldOf as toldIn } from "../src/map/logic/rows";
import { above, pathOf, type Spot, spotOf } from "../src/map/logic/spot";
import { index, inside, map } from "./small";

const at = (spot: Spot) => factsOf(map, inside, spot)!;
const program = (id: string | null): Spot => ({ view: "system", program: id });
const code = (id: string | null, type: string | null = null): Spot => ({
  ...{ view: "code", package: id, type },
});

describe("주소", () => {
  it.each<[string, Spot]>([
    ["/map", program(null)],
    ["/map/system/robot-module", program("robot-module")],
    ["/map/code", code(null)],
    ["/map/code/boxarm/crates-api", code("boxarm/crates-api")],
    ["/map/code/boxgame/web/Turn-2", code("boxgame/web", "Turn-2")],
    ["/map/flow/first-box", { view: "flow", flow: "first-box" }],
  ])("%s", (path, spot) => {
    expect(pathOf(spot)).toBe(path);
    expect(spotOf(path.replace(/^\/map\/?/, ""))).toEqual(spot);
  });

  it("이상한 이름도 주소에 담겨 그대로 돌아온다", () => {
    const spot = code("boxgame/web", "한글 이름?");
    expect(spotOf(pathOf(spot).slice("/map/".length))).toEqual(spot);
  });

  it("모르는 주소는 구조의 처음이다", () => {
    expect(spotOf("")).toEqual(program(null));
    expect(spotOf("nothing")).toEqual(program(null));
    // 꾸러미의 이름은 두 토막이다
    expect(spotOf("code/boxarm")).toEqual(code(null));
  });

  it("한 단계씩 위로 간다", () => {
    const type = code("boxarm/crates-api", "Pose");
    expect(above(type)).toEqual(code("boxarm/crates-api"));
    expect(above(above(type)!)).toEqual(code(null));
    expect(above(code(null))).toBeNull();
    expect(above(program("game"))).toEqual(program(null));
    expect(above({ view: "flow", flow: "first-box" })).toBeNull();
  });
});

describe("카메라", () => {
  const room = { wide: 800, high: 400 };

  it("상자가 다 들어오되 정한 것보다 크게 보지 않는다", () => {
    expect(fit([100, 100, 1600, 400], room, 3)).toEqual({ x: 900, y: 300, zoom: 0.5 });
    expect(fit([0, 0, 10, 10], room, 3)).toEqual({ x: 5, y: 5, zoom: 3 });
  });

  it("다 보이는지, 걸쳤는지", () => {
    const camera = { x: 400, y: 200, zoom: 1 };
    expect(sees(camera, room, [0, 0, 800, 400])).toBe(true);
    expect(sees(camera, room, [-1, 0, 800, 400])).toBe(false);
    expect(touches([0, 0, 10, 10], [9, 9, 5, 5])).toBe(true);
    expect(touches([0, 0, 10, 10], [10, 0, 5, 5])).toBe(false);
    expect(
      around([
        [0, 0, 10, 10],
        [30, -5, 10, 10],
      ]),
    ).toEqual([0, -5, 40, 15]);
  });

  it("키워도 가리킨 점은 그 자리에 있다", () => {
    const from: Camera = { x: 120, y: -40, zoom: 0.7 };
    const shown = ({ x, y, zoom }: Camera) => [x + 200 / zoom, y - 90 / zoom];
    const to = zoomed(from, 2.1, 200, -90);
    expect(to.zoom).toBe(2.1);
    shown(to).forEach((value, i) => expect(value).toBeCloseTo(shown(from)[i]!, 9));
  });

  it("먼 곳으로는 물러났다가 다가가고, 끝은 정확히 그 자리다", () => {
    const [from, to] = [
      { x: 0, y: 0, zoom: 1 },
      { x: 5000, y: 300, zoom: 2 },
    ];
    const { at, seconds } = fly(from, to, room);
    const [first, middle] = [at(0), at(0.5)];
    expect(first.x).toBeCloseTo(0, 6);
    expect(first.zoom).toBeCloseTo(1, 6);
    expect(middle.zoom).toBeLessThan(0.7);
    expect(at(1)).toEqual(to);
    expect(at(0.9999).x).toBeCloseTo(5000, 0);
    expect(seconds).toBeGreaterThan(0.3);
    expect(seconds).toBeLessThan(1.1);
  });

  it("같은 자리에서는 크기만 바뀐다", () => {
    const { at } = fly({ x: 3, y: 4, zoom: 1 }, { x: 3, y: 4, zoom: 4 }, room);
    const middle = at(0.5);
    expect([middle.x, middle.y]).toEqual([3, 4]);
    expect(middle.zoom).toBeCloseTo(2, 6);
    const still = fly({ x: 3, y: 4, zoom: 1 }, { x: 3, y: 4, zoom: 1 }, room);
    expect(still.at(0.5)).toEqual({ x: 3, y: 4, zoom: 1 });
  });
});

describe("선", () => {
  it("꺾이는 곳을 둥글리되 짧은 토막의 반을 넘지 않는다", () => {
    expect(
      bent(
        [
          [0, 0],
          [100, 0],
        ],
        9,
      ),
    ).toBe("M0 0L100 0");
    expect(
      bent(
        [
          [0, 0],
          [100, 0],
          [100, 50],
        ],
        10,
      ),
    ).toBe("M0 0L90 0Q100 0 100 10L100 50");
    expect(
      bent(
        [
          [0, 0],
          [100, 0],
          [100, 8],
        ],
        10,
      ),
    ).toBe("M0 0L96 0Q100 0 100 4L100 8");
    // 화살촉이 설 자리는 비운다
    expect(
      bent(
        [
          [0, 0],
          [100, 0],
        ],
        9,
        5,
      ),
    ).toBe("M0 0L95 0");
  });

  it("화살촉은 끝에 서서 온 쪽으로 벌어진다", () => {
    expect(
      head(
        [
          [0, 0],
          [100, 0],
        ],
        10,
      ),
    ).toBe("M100 0L90 -4.6L90 4.6Z");
  });

  it("상자에서 상자로는 마주 보는 변의 가운데를 잇는다", () => {
    const right = across([0, 0, 100, 40], [300, 0, 100, 40]);
    expect(right.path).toMatch(/^M100 20C/);
    expect(right.path).toMatch(/ 300 20$/);
    expect(right.tip.at(-1)).toEqual([300, 20]);
    const below = across([0, 0, 100, 40], [0, 200, 100, 40]);
    expect(below.path).toMatch(/^M50 40C/);
    expect(below.path).toMatch(/ 50 200$/);
  });
});

describe("이름으로 찾기", () => {
  const titles = (text: string) => find(map, text).map(({ title, where }) => `${title} · ${where}`);

  it("이름이 같은 것, 앞이 맞는 것, 속에 든 것의 차례다", () => {
    expect(titles("match")).toEqual(["Match · boxgame의 game", "QuietMatch · boxgame의 game"]);
    expect(titles("ro")).toEqual([
      "robot-module · boxarm 꾸러미",
      "controller · boxarm 꾸러미",
      "Controller · boxarm의 controller",
    ]);
  });

  it("도는 것, 흐름, 꾸러미, 타입을 모두 찾는다", () => {
    expect(titles("컨트롤러")).toEqual(["컨트롤러 · 로봇 파이"]);
    expect(titles("둘러보고")).toEqual(["둘러보고 상자 하나를 고른다 · 흐름"]);
    expect(find(map, " Turn ").map(({ spot }) => pathOf(spot))).toEqual([
      "/map/code/boxgame/modules-rules/Turn",
      "/map/code/boxgame/web/Turn",
    ]);
  });

  it("없으면 비어 있고, 빈칸은 찾지 않는다", () => {
    expect(titles("zzz")).toEqual([]);
    expect(titles("  ")).toEqual([]);
  });
});

describe("고른 것의 설명", () => {
  const lines = (spot: Spot) =>
    at(spot).lists.map(({ title, facts }) => [
      title,
      ...facts.map(({ text, note, way }) => [way, text, note].filter(Boolean).join(" · ")),
    ]);

  it("도는 것: 이어지는 것, 이루는 코드, 나오는 흐름", () => {
    const { title, within, about } = at(program("robot-module"));
    expect([title, within.map(({ text }) => text), about.length]).toEqual(["로봇 모듈", ["PC"], 2]);
    expect(lines(program("robot-module"))).toEqual([
      ["이어지는 것", "out · 메시지 버스 · 상태와 답", "out · 컨트롤러 · 실행"],
      [
        "이루는 코드",
        "boxarm robot-module · 놀이와 컨트롤러 사이의 다리",
        "boxarm api · 컨트롤러와 말하는 타입",
      ],
      ["나오는 흐름", "둘러보고 상자 하나를 고른다"],
    ]);
    // 저쪽에서 걸어 오는 것도 나온다
    expect(lines(program("arm"))).toEqual([["이어지는 것", "in · 컨트롤러 · 서보 버스"]]);
  });

  it("꾸러미: 도는 것, 쓰는 것과 쓰이는 것, 파일. 코드의 자리는 그린 커밋의 것이다", () => {
    expect(lines(code("boxarm/crates-api"))).toEqual([
      ["이것으로 도는 것", "로봇 모듈 · 놀이와 컨트롤러 사이의 다리"],
      [
        "이것을 쓰는 것",
        "boxarm controller · 팔을 움직이는 프로그램",
        "boxarm robot-module · 놀이와 컨트롤러 사이의 다리",
      ],
      ["파일", "lib.rs · 물음과 답의 타입"],
    ]);
    const { source, within } = at(code("boxarm/crates-api"));
    expect(source).toEqual({
      text: "Rust · crates/api · 타입 3",
      href: `${map.repos[0]!.page}/crates/api`,
    });
    // 레포의 이름을 누르면 그 자리로 간다
    expect(within[0]!.look).toEqual(map.code.areas.find(({ repo }) => repo === "boxarm")!.box);
  });

  it("타입: 갖는 것, 하는 일, 이어지는 타입, 쓰는 타입", () => {
    expect(lines(code("boxgame/modules-game", "Match"))).toEqual([
      ["갖는 것", "rules · Rules", "turn · Turn", "log · Log"],
      ["하는 일", "play() · (Turn) → bool"],
      [
        "이어지는 타입",
        "out · Rules · 속에 갖는다 · boxgame rules",
        "out · Turn · 속에 갖는다 · boxgame rules",
        "out · Log · 속에 갖는다",
      ],
      ["이것을 쓰는 타입", "in · QuietMatch · 이것의 한 가지"],
    ]);
    const { source } = at(code("boxgame/modules-game", "Match"));
    expect(source!.text).toBe("class · boxgame_game/match.py:6");
    expect(source!.href).toMatch(/\/modules\/game\/src\/boxgame_game\/match\.py#L6$/);
  });

  it("흐름: 언제의 기록이고 얼마나 걸렸나", () => {
    const { about, lists } = at({ view: "flow", flow: "first-box" });
    expect(about[0]).toContain("4.1초");
    expect(lists[0]!.facts.map(({ text }) => text)).toEqual(["놀이", "로봇 모듈", "고르기"]);
  });

  it("없는 것을 고르면 설명도 없고, 속을 받기 전의 타입은 꾸러미로 보인다", () => {
    expect(factsOf(map, inside, program("ghost"))).toBeNull();
    expect(factsOf(map, inside, code("boxarm/ghost"))).toBeNull();
    expect(factsOf(map, null, code("boxgame/modules-game", "Match"))!.title).toBe("game");
    expect(at(code("boxgame/modules-game", "Ghost")).title).toBe("game");
  });

  it("같은 타입으로 가는 것은 가장 굳은 관계 하나만 남긴다", () => {
    const link = (how: "has" | "uses" | "is") => ({ package: "a/b", to: "Pose", how });
    const type = {
      ...inside.packages[0]!.types[0]!,
      links: [link("uses"), link("has"), link("uses")],
    };
    expect(linksOf(type)).toEqual([link("has")]);
    expect(
      usersOf(inside, "boxarm/crates-api", "Pose").map(({ id, how }) => `${id} ${how}`),
    ).toEqual(["Request has", "Controller has", "Bridge uses"]);
  });

  it.each([
    [0.0312, "0.03초"],
    [3.24, "3.2초"],
    [45.4, "45초"],
    [59.6, "1분"],
    [208.7, "3분 29초"],
  ])("%s초는 %s로 적는다", (seconds, text) => expect(lasting(seconds)).toBe(text));

  it("파일의 이름은 꾸러미의 폴더에서 본 자리다", () => {
    expect(within("crates/api", "crates/api/src/lib.rs")).toBe("lib.rs");
    expect(within("crates/api", "crates/api-more/src/lib.rs")).toBe("crates/api-more/src/lib.rs");
    expect(within("", "src/main.py")).toBe("main.py");
  });
});

describe("흐름의 줄", () => {
  const { rows, loops } = map.flows[0]!;

  it("때는 띄엄띄엄, 설명은 처음 한 번만 적는다", () => {
    const [, move] = rows;
    const told = toldIn([...rows, { ...move!, at: 9 }]);
    // 0초, 0.08초(붙어 있다), 0.88초 …
    expect(told.map(({ time }) => time)).toEqual([true, false, true, true, true, true, true]);
    expect(told.map(({ note }) => note)).toEqual([true, true, false, false, false, false, false]);
  });

  it("되풀이 속의 되풀이는 한 칸 더 들어간다", () => {
    const [outer] = loops!;
    const inner = { ...outer!, last: outer!.first };
    expect([outer!, inner].map((one) => depthOf(one, [outer!, inner]))).toEqual([0, 1]);
  });
});

describe("다가간 만큼 보인다", () => {
  it("멀면 자리만, 가까우면 파일, 더 가까우면 타입", () => {
    expect([0.05, 0.2, 0.9].map(levelOf)).toEqual(["far", "files", "types"]);
  });

  it("멀리서 보는 파일의 이름은 짧고, 안 들어가면 적지 않는다", () => {
    expect(shortName("boxgame_game/match.py")).toBe("match");
    expect(shortName("bundle/mod.rs")).toBe("bundle");
    expect(shortName("lib.rs")).toBe("lib");
    expect(nameSize("match", 200, 100)).toBe(13);
    expect(nameSize("a_very_long_file_name", 60, 40)).toBe(0);
  });

  it("작아진 이름은 키우되 상자보다 넓어지지 않는다", () => {
    expect(grown("Pose", 14, 9.5, 96)).toBe("max(14px, min(37.5px, 9.5px / var(--size)))");
  });
});

describe("지금 코드와 같은가", () => {
  const entry = index.map!;
  const text = (state: typeof entry.state, seen = "") =>
    designOf({ ...entry, state }, seen, "map").text;

  it("가이드와 같은 넷이고 말만 다르다", () => {
    expect(text({ kind: "same" })).toBe("지금 코드와 같음");
    expect(text({ kind: "same" }, "0123456789abcdef")).toBe("새로 그림");
    expect(text({ kind: "making" })).toBe("코드가 바뀌어 새로 그리는 중");
    expect(text({ kind: "differs", reason: "까닭" })).toBe("지금 코드와 다름, 고치는 중");
    expect(toldOf(designOf(entry, entry.now.print, "map"))).toBeNull();
  });
});
