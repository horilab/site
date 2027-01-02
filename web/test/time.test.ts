import { describe, expect, it } from "vitest";

import type { Leg, Step } from "../src/contract/guide";
import { HOOKED, momentAt, still, timetable } from "../src/guide/logic/time";
import { step } from "./small";

/** 위로 곧게 떨어진 만큼 */
const up = (length: number) => [0, 0, length];

const screw = step("lid-screw");
const wire = step("lead-to-base");

/** 나사 셋을 차례로 조이는 단계 */
const three: Step = {
  ...screw,
  moves: [0, 1, 2].map(() => screw.moves[0]!),
  tool: {
    ...screw.tool!,
    turns: [0, 1, 2].map((moves) => ({ ...screw.tool!.turns[0]!, moves })),
  },
};

describe("정지 그림", () => {
  it("이번 것은 끼우기 전의 자리에 떨어져 있다", () => {
    const { moves, tool, turned } = still(step("servo-into-base"));
    expect(moves).toEqual([expect.objectContaining({ away: up(20), entered: 0, spun: 0 })]);
    expect(tool).toBeNull();
    expect(turned).toBe(1);
  });

  it("나사는 첫째만 렌치가 돌리는 중이고 나머지는 떨어져 있다", () => {
    const { moves, tool } = still(three);
    expect(moves.map((move) => move.entered)).toEqual([1, 0, 0]);
    expect(moves[0]!.away[2]).toBeCloseTo(HOOKED * 0.4);
    expect(moves[1]!.away).toEqual(up(18));
    expect(tool).toMatchObject({ turn: 0 });
    expect(tool!.lift).toBeCloseTo(moves[0]!.away[2]);
  });

  it("선은 다 이어진 모습이다", () => {
    expect(still(wire).grown).toBeGreaterThan(1);
  });
});

it("도는 자리가 없는 공구는 큰 그림에 서지 않는다: 쓰는 것에만 나온다", () => {
  const loose: Step = { ...screw, tool: { ...screw.tool!, turns: [] } };
  const { moves, tool } = still(loose);
  expect(moves).toEqual([expect.objectContaining({ away: up(18), entered: 0 })]);
  expect(tool).toBeNull();
  const table = timetable(loose);
  expect(table.end).toBe(table.entered);
  expect(momentAt(loose, table, table.end)).toMatchObject({ tool: null, moves: [{ entered: 1 }] });
});

describe("움직임", () => {
  it.each(["servo-into-base", "lid-on-servo", "lid-screw", "lead-to-base"])(
    "%s: 떨어진 데서 시작해 제자리에서 끝난다",
    (id) => {
      const one = step(id);
      const table = timetable(one);
      const start = momentAt(one, table, table.apart);
      const end = momentAt(one, table, table.end);
      for (const [i, move] of one.moves.entries()) {
        expect(start.moves[i]!.away).toEqual(up(move.path[0]!.length));
        expect(end.moves[i]!.away[2]).toBeCloseTo(0);
      }
      expect(end.grown).toBeGreaterThan(1);
      expect(table.rest).toBeGreaterThan(table.end);
    },
  );

  it("꺾인 길은 나온 차례의 거꾸로 들어간다: 옆으로 온 뒤 내려앉는다", () => {
    const servo = step("servo-into-base");
    const path: Leg[] = [
      { dir: [0, 0, 1], length: 10 },
      { dir: [1, 0, 0], length: 30 },
    ];
    const bent: Step = { ...servo, moves: [{ parts: ["servo"], path }] };
    expect(still(bent).moves[0]!.away).toEqual([30, 0, 10]);
    const table = timetable(bent);
    const seen = [0.2, 0.5, 0.8].map((share) => {
      const { away } = momentAt(bent, table, table.enter + share * 1.05).moves[0]!;
      return [away[0] > 0, away[2] === 10];
    });
    // 옆으로 오는 중, 옆으로 오는 중, 다 와서 내려가는 중
    expect(seen).toEqual([
      [true, true],
      [true, true],
      [false, false],
    ]);
  });

  it("떼는 단계는 거꾸로 간다: 제자리에서 풀고, 길을 따라 빠져나온다", () => {
    const off: Step = { ...three, removes: true, flips: true };
    const table = timetable(off);
    const heights = (t: number) => momentAt(off, table, t).moves.map((move) => move.away[2]);
    expect(heights(table.apart).every((away) => away < 0.01)).toBe(true);
    expect(heights(table.end)).toEqual([18, 18, 18]);
    expect(heights(table.rest)).toEqual([18, 18, 18]);
    // 마지막에 조인 것부터 푼다
    const loose = momentAt(off, table, table.apart + 0.99 * table.perTurn);
    expect(loose.tool!.turn).toBe(2);
    expect(loose.moves.map((move) => move.away[2] > HOOKED * 0.9)).toEqual([false, false, true]);
    // 뒤집기는 떼기 앞에 한다
    expect(momentAt(off, table, 0).turned).toBe(0);
    expect(momentAt(off, table, table.apart).turned).toBe(1);
  });

  it("뒤집는 단계는 앞 단계의 방향에서 시작한다", () => {
    const table = timetable(wire);
    expect(momentAt(wire, table, 0).turned).toBe(0);
    expect(momentAt(wire, table, table.apart).turned).toBe(1);
    expect(momentAt(screw, timetable(screw), 0).turned).toBe(1);
  });

  it("나사는 손으로 건 높이까지 내려온 뒤, 렌치가 차례대로 조인다", () => {
    const table = timetable(three);
    const hooked = momentAt(three, table, table.turn);
    expect(hooked.moves.map((move) => move.away)).toEqual([up(HOOKED), up(HOOKED), up(HOOKED)]);
    for (const turn of [0, 1, 2]) {
      const { tool, moves } = momentAt(three, table, table.turn + (turn + 0.99) * table.perTurn);
      expect(tool!.turn).toBe(turn);
      expect(moves.map((move) => move.away[2] < 0.01)).toEqual([0, 1, 2].map((i) => i <= turn));
    }
  });

  it("렌치는 조일 때가 되어서야 나온다", () => {
    const table = timetable(three);
    expect(momentAt(three, table, table.turn - 0.05).tool).toBeNull();
    expect(momentAt(three, table, table.turn).tool).not.toBeNull();
  });

  it("다 못 도는 자리에서는 정해진 각도를 벗어나지 않는다", () => {
    const [turn] = screw.tool!.turns;
    const narrow = { ...screw, tool: { ...screw.tool!, turns: [{ ...turn!, from: 40, arc: 60 }] } };
    const table = timetable(narrow);
    for (let t = table.turn; t <= table.end; t += 0.01) {
      const { angle } = momentAt(narrow, table, t).tool!;
      expect(angle).toBeGreaterThanOrEqual(40);
      expect(angle).toBeLessThanOrEqual(100);
    }
  });
});
