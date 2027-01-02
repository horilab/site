// 그림 위의 선과 이름표

import { describe, expect, it } from "vitest";

import type { Mark, Step, Turn, Vec3 } from "../src/contract/guide";
import type { Room } from "../src/draw/moment";
import { type Label, labelsOf, type Size, spotsOf } from "../src/guide/logic/labels";
import { linesOf, type Now, type Screen, type Solids, waysOf } from "../src/guide/logic/lines";
import { momentAt, still, timetable } from "../src/guide/logic/time";
import { apart, type Vec2 } from "../src/guide/logic/vec";
import { step } from "./small";

const room: Room = {
  width: 1000,
  height: 800,
  left: 300,
  right: 900,
  top: 100,
  bottom: 700,
  fadeLeft: [-2, -1],
  fadeBottom: [-2, -1],
  fadeTop: [0, 0.001],
  scale: 1,
};
/** 앞(-y)에서 조금 위로 본 화면: x는 오른쪽, z는 위. 1 mm가 10칸이다 */
const front: Screen = {
  project: ([x, y, z]) => [600 + x * 10, 400 - z * 10 - y * 2],
  perPixel: 0.1,
  room,
};
/** 위에서 내려다본 화면: 축(z)이 거의 서 있어 누워 보이지 않는다 */
const above: Screen = { ...front, project: ([x, y]) => [600 + x * 10, 400 - y * 10] };

const servo = step("servo-into-base");
const lid = step("lid-on-servo");
const screw = step("lid-screw");
const wire = step("lead-to-base");

/** 서보의 둘레 상자는 -10 ~ 10, -6 ~ 6, 10 ~ 20이다 */
const boxes: Record<string, [Vec3, Vec3]> = {
  servo: [
    [-10, -6, 10],
    [10, 6, 20],
  ],
  lid: [
    [-15, -10, 20],
    [15, 10, 22],
  ],
  screw: [
    [8.5, 4.5, 17],
    [11.5, 7.5, 25],
  ],
};
const solids: Solids = {
  box: (part) => ({ min: boxes[part]![0], max: boxes[part]![1] }),
  span: (parts, out) => {
    const ends = parts.flatMap((part) => {
      const [min, max] = boxes[part]!;
      const along = out.map((k, i) => [min[i]! * k, max[i]! * k] as const);
      const sum = (pick: (...ends: number[]) => number) =>
        along.reduce((total, pair) => total + pick(...pair), 0);
      return [sum(Math.min), sum(Math.max)];
    });
    return [Math.min(...ends), Math.max(...ends)];
  },
  nose: (_, middle) => middle,
};

const rest = (one: Step): Now => ({ still: true, moment: still(one) });
const at = (one: Step, t: (table: ReturnType<typeof timetable>) => number): Now => {
  const table = timetable(one);
  return { still: false, moment: momentAt(one, table, t(table)) };
};
const lines = (one: Step, now: Now, screen = front) =>
  linesOf(one, waysOf(one, solids), now, screen);

describe("들어가는 길", () => {
  it("떠 있는 앞쪽 끝에서 제자리의 앞쪽 끝까지다", () => {
    expect(waysOf(servo, solids)).toEqual([
      [
        [0, 0, 10],
        [0, 0, 30],
      ],
    ]);
    const [way] = lines(servo, rest(servo));
    expect(way!.kind).toBe("way");
    // 화살촉은 제자리에 있고, 선은 거기서 나온 자리로 간다
    expect(way!.tips[0]![0]).toEqual(front.project([0, 0, 10]));
    expect(way!.points.at(-1)).toEqual(front.project([0, 0, 30]));
    expect(way!.points[0]![1]).toBeLessThan(way!.tips[0]![0][1]);
  });

  it("떼는 단계에서는 화살촉이 나온 자리에 있다", () => {
    const [way] = lines({ ...servo, removes: true }, rest(servo));
    expect(way!.tips[0]![0]).toEqual(front.project([0, 0, 30]));
    expect(way!.points.at(-1)).toEqual(front.project([0, 0, 10]));
  });

  it("푸는 렌치의 화살은 조이는 쪽과 반대쪽 끝에 있다", () => {
    const [tight] = lines(screw, rest(screw), above);
    const [loose] = lines({ ...screw, removes: true }, rest(screw), above);
    expect(loose!.kind).toBe("turn");
    expect(apart(loose!.tips[0]![0], tight!.points[0]!)).toBeLessThan(0.01);
    expect(apart(loose!.tips[0]![0], tight!.tips[0]![0])).toBeGreaterThan(10);
  });

  it("나사는 가운데로 들어가고, 이미 꽂힌 첫 나사에는 긋지 않는다", () => {
    const [way] = waysOf(screw, solids);
    expect(way![0]).toEqual([10, 6, 21]);
    expect(lines(screw, rest(screw)).map(({ kind }) => kind)).toEqual(["turn"]);
  });

  it("누르는 화살이 붙은 묶음에는 긋지 않는다", () => {
    expect(waysOf(lid, solids)).toEqual([null]);
  });

  it("꺾인 길은 꺾인 대로 긋고, 시작할 자리를 받았으면 거기서 긋는다", () => {
    const path = [
      { dir: [0, 0, 1] as Vec3, length: 10 },
      { dir: [1, 0, 0] as Vec3, length: 30 },
    ];
    const bent: Step = { ...servo, joins: false, moves: [{ parts: ["servo"], path }] };
    // 마지막 마디(옆으로 나온 쪽)의 앞쪽 끝에서 끝난다
    expect(waysOf(bent, solids)).toEqual([
      [
        [0, 0, 15],
        [0, 0, 25],
        [20, 0, 25],
      ],
    ]);
    expect(waysOf({ ...bent, path_from: [1, 2, 3] }, solids)[0]).toEqual([
      [1, 2, 3],
      [1, 2, 13],
      [31, 2, 13],
    ]);
  });

  it("움직임에서는 다 들어가면 사라진다", () => {
    const kinds = (now: Now) => lines(servo, now).map(({ kind }) => kind);
    expect(kinds(at(servo, ({ enter }) => enter))).toEqual(["way"]);
    expect(kinds(at(servo, ({ entered }) => entered))).toEqual([]);
  });

  it("화면에서 너무 짧은 길은 긋지 않는다", () => {
    const far: Screen = { ...front, project: ([x, , z]) => [600 + x / 10, 400 - z / 10] };
    expect(lines(servo, rest(servo), far)).toEqual([]);
  });
});

describe("렌치가 도는 쪽", () => {
  const turned = (arc: number): Step => ({
    ...screw,
    tool: { ...screw.tool!, turns: [{ ...screw.tool!.turns[0]!, from: 20, arc }] },
  });

  it("한 바퀴 도는 자리는 이어진 호 하나다", () => {
    expect(lines(turned(360), rest(turned(360)), above).map(({ kind }) => kind)).toEqual(["turn"]);
  });

  it("다 못 도는 자리는 도는 만큼만 굵고 나머지는 점선이다", () => {
    const one = turned(90);
    const [cannot, can] = lines(one, rest(one), above);
    expect([cannot!.kind, can!.kind]).toEqual(["rest", "turn"]);
    // 팔의 길이가 14 mm이므로 나사에서 140칸 떨어진 자리를 지난다
    const center = above.project(one.tool!.turns[0]!.at);
    for (const point of [...cannot!.points, ...can!.points])
      expect(apart(center, point)).toBeCloseTo(140);
  });

  it("위에서 보면 시계 방향을 가리킨다", () => {
    const one = turned(360);
    const { points, tips } = lines(one, rest(one), above).at(-1)!;
    const [cx, cy] = above.project(one.tool!.turns[0]!.at);
    const angle = ([x, y]: Vec2) => Math.atan2(y - cy, x - cx);
    // 화면은 아래가 +y라, 시계 방향이면 각이 는다
    const ahead = (a: number, b: number) => ((b - a + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
    expect(ahead(angle(points.at(-2)!), angle(points.at(-1)!))).toBeGreaterThan(0);
    const [tip, a, b] = tips[0]!;
    expect(ahead(angle(points.at(-1)!), angle(tip))).toBeGreaterThan(0);
    // 화살촉의 밑은 끝보다 뒤에 있다
    expect(ahead(angle([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]), angle(tip))).toBeGreaterThan(0);
  });

  it("움직임에서는 렌치가 나온 뒤에 보인다", () => {
    expect(
      lines(
        screw,
        at(screw, ({ turn }) => turn - 0.05),
      ),
    ).toEqual([]);
    expect(
      lines(
        screw,
        at(screw, ({ turn }) => turn + 0.05),
      ),
    ).toHaveLength(1);
  });
});

describe("받치는 손과 남겨 둘 길이", () => {
  const held: Step = {
    ...servo,
    marks: [{ kind: "hold", at: [0, 0, 0], axis: [0, 0, 1], text: "받치기" }],
  };
  const spanned: Step = {
    ...wire,
    marks: [{ kind: "span", a: [-10, 0, 0], b: [10, 0, 0], text: "7 cm" }],
  };

  it("손은 받치는 자리를 밑에서 가리킨다", () => {
    const hand = lines(held, rest(held)).find(({ kind }) => kind === "hand")!;
    expect(hand.tips[0]![0]).toEqual(front.project([0, 0, 0]));
    expect(hand.points.at(-1)![1]).toBeGreaterThan(hand.tips[0]![0][1]);
  });

  it("길이는 양 끝에 화살촉이 있고, 선이 다 지나간 뒤에 보인다", () => {
    const [span] = lines(spanned, rest(spanned));
    expect(span!.tips).toHaveLength(2);
    expect(
      lines(
        spanned,
        at(spanned, ({ wire }) => wire + 0.5),
      ),
    ).toEqual([]);
    expect(
      lines(
        spanned,
        at(spanned, ({ wired }) => wired),
      ),
    ).toHaveLength(1);
  });
});

describe("이름표", () => {
  /** 나사 넷이 이 자리에 있는 단계 */
  const four = (places: [number, number][]): Step => {
    const turns = places.map(([x, y], moves): Turn => {
      return { ...screw.tool!.turns[0]!, at: [x, y, 0], moves };
    });
    const moves = places.map(() => screw.moves[0]!);
    return { ...screw, marks: [], moves, tool: { ...screw.tool!, turns } };
  };
  const sizeOf = ({ kind, text }: Label): Size =>
    kind === "number" ? { width: 28, height: 28 } : { width: 30 + text.length * 14, height: 33 };
  const spots = (one: Step, now: Now, screen = above, wires: Vec3 | null = null) => {
    const labels = labelsOf(one);
    return spotsOf(one, labels, labels.map(sizeOf), now, screen, wires);
  };

  it("나사가 하나면 번호를 붙이지 않는다", () => {
    expect(labelsOf(screw).map(({ kind }) => kind)).toEqual(["word"]);
  });

  it("번호는 나사들의 바깥쪽 옆에 선다", () => {
    const places: [number, number][] = [
      [-10, -10],
      [10, 10],
      [-10, 10],
      [10, -10],
    ];
    const one = four(places);
    const middle = above.project([0, 0, 0]);
    spots(one, rest(one)).forEach(({ at }, i) => {
      const head = above.project([...places[i]!, 0]);
      expect(apart(middle, at)).toBeGreaterThan(apart(middle, head) + 40);
      expect(apart(head, at)).toBeLessThan(60);
    });
  });

  it("붙어 있는 나사의 번호도 겹치지 않는다", () => {
    const one = four([
      [0, 0],
      [0.5, 0],
      [0, 0.5],
      [0.5, 0.5],
    ]);
    const all = spots(one, rest(one)).map(({ at }) => at);
    all.forEach((a, i) => all.slice(0, i).forEach((b) => expect(apart(a, b)).toBeGreaterThan(30)));
  });

  it("글자가 창보다 덜 줄어 번호가 커 보여도 겹치지 않는다", () => {
    const one = four([
      [0, 0],
      [0.5, 0],
      [1, 0],
    ]);
    const labels = labelsOf(one);
    const big = labels.map(() => ({ width: 44, height: 44 }));
    const [a, b, c] = spotsOf(one, labels, big, rest(one), above, null).map(({ at }) => at);
    for (const [x, y] of [
      [a, b],
      [b, c],
      [a, c],
    ] as const) {
      expect(apart(x!, y!)).toBeGreaterThan(44);
    }
  });

  it("정지 그림에서는 첫 나사만 파랗고, 움직임에서는 조인 데까지 파랗다", () => {
    const one = four([
      [-10, 0],
      [0, 0],
      [10, 0],
    ]);
    const lit = (now: Now) => spots(one, now).map((spot) => spot.lit);
    expect(lit(rest(one))).toEqual([true, false, false]);
    expect(lit(at(one, ({ turn }) => turn - 0.1))).toEqual([false, false, false]);
    expect(lit(at(one, ({ turn, perTurn }) => turn + 1.5 * perTurn))).toEqual([true, true, false]);
    expect(lit(at(one, ({ end }) => end))).toEqual([true, true, true]);
  });

  it("선 끝의 이름표는 선이 가는 쪽에 있다", () => {
    const labels = labelsOf(wire);
    const i = labels.findIndex(({ kind }) => kind === "to");
    const { at } = spots(wire, rest(wire))[i]!;
    const end = above.project([-40, 0, 5]);
    // 선은 왼쪽으로 간다. 이름표의 오른쪽 끝이 선 끝보다 왼쪽에 있다
    expect(at[0] + sizeOf(labels[i]!).width / 2).toBeLessThan(end[0]);
    expect(at[1]).toBeCloseTo(end[1]);
  });

  it("나란히 끝나는 두 선의 이름표는 나란히 서고 겹치지 않는다", () => {
    const to = (at: Vec3, dir: Vec3, text: string): Mark => ({ kind: "to", at, dir, text });
    // 둘째 선은 조금 더 나가서 끝난다. 선을 따라 밀어내면 어느 선의 이름표인지 알 수 없다
    const marks = [to([-40, 0, 5], [-1, 0, 0], "J2"), to([-44, 0.5, 5], [-0.96, 0.28, 0], "J3")];
    const two: Step = { ...wire, flips: false, marks };
    const [a, b] = spots(two, rest(two));
    expect(Math.abs(a!.at[1] - b!.at[1])).toBeGreaterThan(33);
    expect(a!.at[0] - b!.at[0]).toBeCloseTo(40);
  });

  it("뒤집기는 그림 위 가운데를 지키고, 겹치는 것이 비켜선다", () => {
    const held: Mark = { kind: "hold", at: [0, 3, 0], axis: [0, -1, 0], text: "받치기" };
    // 번호와 받치기가 비켜서지 않으면 둘 다 "뒤집기" 바로 위에 온다
    const numbered = four([
      [0, 24.6],
      [0, -10],
    ]);
    for (const over of [
      { ...wire, marks: [held] },
      { ...numbered, flips: true },
    ]) {
      const labels = labelsOf(over);
      const all = spots(over, rest(over));
      const flip = labels.findIndex(({ kind }) => kind === "flip");
      expect(all[flip]!.at).toEqual([600, 104]);
      const size = sizeOf(labels[flip]!);
      const beside = labels.flatMap((label, i) => (i === flip ? [] : [{ i, own: sizeOf(label) }]));
      expect(beside.length).toBeGreaterThan(0);
      for (const { i, own } of beside) {
        const [x, y] = all[i]!.at;
        const clear =
          Math.abs(x - 600) > (own.width + size.width) / 2 ||
          Math.abs(y - 104) > (own.height + size.height) / 2;
        expect(clear).toBe(true);
      }
    }
  });

  it("길이의 이름표는 선의 바깥쪽 옆에 선다", () => {
    const one: Step = {
      ...wire,
      flips: false,
      marks: [{ kind: "span", a: [0, -10, 0], b: [0, 10, 0], text: "7 cm" }],
    };
    expect(spots(one, rest(one), above, [20, 0, 0])[0]!.at[0]).toBeLessThan(600);
    expect(spots(one, rest(one), above, [-20, 0, 0])[0]!.at[0]).toBeGreaterThan(600);
  });

  it("움직임에서는 때가 된 것만 보인다", () => {
    const shown = (one: Step, now: Now) => {
      const all = spots(one, now);
      return Object.fromEntries(labelsOf(one).map(({ kind }, i) => [kind, all[i]!.shown]));
    };
    expect(shown(wire, rest(wire))).toEqual({ flip: true, to: true });
    expect(
      shown(
        wire,
        at(wire, () => 0),
      ),
    ).toEqual({ flip: true, to: false });
    expect(
      shown(
        wire,
        at(wire, ({ wired }) => wired),
      ),
    ).toEqual({ flip: false, to: true });
    expect(
      shown(
        screw,
        at(screw, ({ enter }) => enter),
      ),
    ).toEqual({ word: false });
    expect(
      shown(
        screw,
        at(screw, ({ turn }) => turn),
      ),
    ).toEqual({ word: true });
    expect(shown(lid, rest(lid))).toEqual({ avoid: true });
  });
});
