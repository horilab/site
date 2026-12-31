import { describe, expect, it } from "vitest";

import type { Step, Turn, Vec3, View } from "../src/contract/guide";
import { armAngle, sightOf, startAtClearest } from "../src/guide/logic/sight";
import { cross, dot, turn } from "../src/guide/logic/vec";
import { step } from "./small";

const FRONT: View = { up: [0, 0, 1], toward: [0, -1, 0], center: [0, 0, 0], width: 1, height: 1 };
const FROM_ABOVE: View = { ...FRONT, toward: [0, -Math.SQRT1_2, Math.SQRT1_2] };
const screw = step("lid-screw");

const expectVec = (got: Vec3, want: Vec3) =>
  got.forEach((v, i) => expect(v).toBeCloseTo(want[i]!, 6));

describe("보는 쪽", () => {
  it("앞에서 보면 오른쪽은 x, 위는 z다", () => {
    const { right, up } = sightOf(FRONT);
    expectVec(right, [1, 0, 0]);
    expectVec(up, [0, 0, 1]);
  });

  it("오른쪽, 위, 보는 쪽은 서로 곧다", () => {
    const { right, up, toward } = sightOf(FROM_ABOVE);
    expectVec(cross(right, up), toward);
  });
});

describe("렌치의 팔", () => {
  const upright: Turn = {
    at: [0, 0, 0],
    axis: [0, 0, 1],
    zero: [1, 0, 0],
    from: 0,
    arc: 360,
    moves: 0,
  };

  it("한 바퀴 도는 자리에서는 오른쪽으로 길게 보인다", () => {
    const sight = sightOf(FROM_ABOVE);
    const arm = turn(upright.zero, upright.axis, armAngle(upright, sight));
    expect(dot(arm, sight.right)).toBeCloseTo(1);
  });

  it("다 못 도는 자리에서는 도는 범위 안에서 고른다", () => {
    const angle = armAngle({ ...upright, from: 100, arc: 90 }, sightOf(FROM_ABOVE));
    expect(angle).toBeGreaterThanOrEqual(100);
    expect(angle).toBeLessThanOrEqual(190);
  });
});

describe("정지 그림에서 렌치를 꽂을 나사", () => {
  const at = (x: number, y: number): Turn => ({ ...screw.tool!.turns[0]!, at: [x, y, 0] });
  const four: Step = {
    ...screw,
    view: FROM_ABOVE,
    moves: [0, 1, 2, 3].map(() => screw.moves[0]!),
    tool: {
      ...screw.tool!,
      turns: [at(-10, -10), at(10, 10), at(-10, 10), at(10, -10)].map((t, moves) => ({
        ...t,
        moves,
      })),
    },
  };

  it("조이는 차례는 그대로 두고 시작하는 자리만 돌린다", () => {
    const order = startAtClearest(four).tool!.turns.map((t) => t.moves);
    const first = order[0]!;
    expect(order).toEqual([0, 1, 2, 3].map((i) => (first + i) % 4));
  });

  it("렌치의 팔이 다른 나사 쪽으로 가지 않는 자리를 고른다", () => {
    // 팔은 오른쪽(+x)으로 뻗으므로 오른쪽 나사에서 시작한다
    const [first] = startAtClearest(four).tool!.turns;
    expect(first!.at[0]).toBe(10);
  });

  it("나사가 하나면 그대로다", () => {
    expect(startAtClearest(screw)).toBe(screw);
  });
});
