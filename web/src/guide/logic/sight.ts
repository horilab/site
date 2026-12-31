// 화면에서 어떻게 보이나를 셈한다: 어느 나사부터 렌치를 꽂아 보일지, 렌치의 팔을 어느 쪽으로 둘지.
//
// 정지 그림 한 장으로 알아보게 하려는 것이라, 정한 자리(단계의 `view`)에서 본 모습만 셈한다.

import type { Step, Turn, Vec3, View } from "../../contract/guide";
import { add, cross, dot, scale, toSegment, turn, unit, type Vec2 } from "./vec";

/** 보는 자리에서 화면의 오른쪽과 위쪽 */
export interface Sight {
  right: Vec3;
  up: Vec3;
  toward: Vec3;
}

export function sightOf({ up, toward }: View): Sight {
  const rise = dot(toward, up);
  const back = scale(unit(add(toward, up, -rise)), -1);
  return {
    right: cross(back, up),
    up: add(scale(up, Math.sqrt(1 - rise * rise)), back, rise),
    toward,
  };
}

const onScreen = (sight: Sight, p: Vec3): Vec2 => [dot(p, sight.right), dot(p, sight.up)];

/** 몇 도마다 살펴보나 */
const ARM_STEP = 15;
/** 한 바퀴를 다 도는 자리에서 살펴보는 끝 [도] */
const ARM_LAST = 345;

/** 렌치의 짧은 팔이 화면에서 가장 길게 보이는 각도 [도]. 돌 수 있는 자리 안에서 고르고, 비슷하면 오른쪽으로 둔다 */
export function armAngle({ axis, zero, from, arc }: Turn, sight: Sight): number {
  let best = -Infinity;
  let angle = from;
  for (let a = 0; a <= (arc >= 360 ? ARM_LAST : arc); a += ARM_STEP) {
    const arm = turn(zero, axis, from + a);
    const seen = Math.sqrt(Math.max(0, 1 - dot(arm, sight.toward) ** 2));
    const score = seen + 0.05 * dot(arm, sight.right);
    if (score > best) [best, angle] = [score, from + a];
  }
  return angle;
}

/**
 * 정지 그림에서 렌치를 꽂아 보일 나사를 맨 앞으로 돌린다: 렌치가 다른 나사와 그 길을 가장 덜 가리는 것.
 * 조이는 차례(대각선)는 돌려도 그대로다.
 */
export function startAtClearest(step: Step): Step {
  const { tool } = step;
  if (!tool || tool.turns.length < 2) return step;
  const sight = sightOf(step.view);
  const reach = tool.kind === "hex_driver" ? 0 : tool.short;

  const clearance = (turns: Turn[], j: number): number => {
    const { at, axis, zero } = turns[j]!;
    const top = add(at, axis, tool.long);
    const [tip, bend, end] = [at, top, add(top, zero, reach)].map((p) => onScreen(sight, p)) as [
      Vec2,
      Vec2,
      Vec2,
    ];
    let least = Infinity;
    turns.forEach((other, k) => {
      if (k === j) return;
      const path = step.moves[other.moves]?.path ?? [];
      const out = path.reduce((p, { dir, length }) => add(p, dir, length), other.at);
      for (const share of [0, 0.5, 1]) {
        const p = onScreen(sight, add(scale(other.at, 1 - share), out, share));
        least = Math.min(least, toSegment(p, tip, bend), toSegment(p, bend, end));
      }
    });
    return least;
  };

  let best = -1;
  let first = 0;
  tool.turns.forEach((_, j) => {
    const clear = clearance(tool.turns, j);
    if (clear > best + 1e-6) [best, first] = [clear, j];
  });
  const turns = [...tool.turns.slice(first), ...tool.turns.slice(0, first)];
  return { ...step, tool: { ...tool, turns } };
}
