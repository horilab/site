// 움직임의 시간표와, 어느 순간에 무엇이 어디 있는지. 숫자만 셈한다.
//
// 기본은 정지 그림이다: 이번 것은 끼우기 전의 자리에 떠 있고, 나사는 첫째만 렌치가 돌리는 중이다. 움직임은 눌렀을 때만
// 한 번 돈다: (뒤집기) → 끼우기 → 선 지나가기 → 차례대로 조이기. 떼는 단계는 그 거꾸로다: 차례대로 풀기 → 빼기.

import type { Leg, Step, Vec3 } from "../../contract/guide";
import type { Moment, MoveMoment, ToolMoment } from "../../draw/moment";
import { armAngle, sightOf } from "./sight";
import { add, clamp } from "./vec";

/** 나사를 손으로 걸어 둔 높이 [mm] */
export const HOOKED = 2.6;
/** 한 묶음이 들어가는 시간 [초] */
const ENTER = 1.05;
/** 선이 지나가는 시간 [초] */
const WIRE = 2;
/** 나사 하나를 조이는 동안 도는 각도 [rad] */
const SPIN = Math.PI * 3;
/** 다 된 모습을 보이는 시간 [초] */
const LINGER = 2.4;
/** 누르는 화살이 떨어져 있는 거리 [mm] */
const PRESS = 1.2;
/** 정지 그림에서 첫 나사가 조여진 만큼 */
const STILL_TURNED = 0.6;

const cubic = (x: number): number => {
  const t = clamp(x);
  return t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
};
const smooth = (x: number): number => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};
const settle = (x: number): number => 1 - (1 - clamp(x)) ** 3;

/** 움직임의 때 [초] */
export interface Timetable {
  /** 뒤집기가 끝나고 떨어져 서 있는 때 */
  apart: number;
  enter: number;
  /** 묶음마다 늦게 떠나는 시간 */
  gap: number;
  entered: number;
  wire: number;
  wired: number;
  turn: number;
  /** 나사 하나에 드는 시간 */
  perTurn: number;
  end: number;
  /** 정지 그림으로 돌아가는 때 */
  rest: number;
}

export function timetable({ moves, wires = [], tool, flips = false }: Step): Timetable {
  const count = moves.length;
  const turns = tool?.turns.length ?? 0;
  const gap = count > 1 ? Math.min(0.15, 0.8 / count) : 0;
  const perTurn = turns > 4 ? 0.7 : 0.95;
  const apart = flips ? 1.25 : 0.35;
  const enter = apart + (count ? 0.6 : 0.2);
  const entered = count ? enter + ENTER + gap * (count - 1) : enter;
  const wire = wires.length ? (count ? enter + ENTER * 0.6 : enter) : entered;
  const wired = wires.length ? wire + WIRE : entered;
  const turn = Math.max(entered, wired) + (turns ? 0.2 : 0);
  const end = turn + turns * perTurn;
  return { apart, enter, gap, entered, wire, wired, turn, perTurn, end, rest: end + LINGER };
}

/** 제자리에서 떨어진 자리. 나사는 손으로 건 높이까지만 들어가고, 조이면서 마저 내려간다 */
function awayOf(path: Leg[], entered: number, tightened: number | null): Vec3 {
  const whole = path.reduce((sum, leg) => sum + leg.length, 0);
  let left = Math.max(whole * (1 - entered), HOOKED * (1 - (tightened ?? 1)));
  let away: Vec3 = [0, 0, 0];
  for (const { dir, length } of path) {
    const part = Math.min(length, left);
    away = add(away, dir, part);
    left -= part;
  }
  return away;
}

/** 정지 그림 */
export function still(step: Step): Moment {
  const { tool } = step;
  const moves = step.moves.map((move, i): MoveMoment => {
    const turn = tool?.turns.findIndex((t) => t.moves === i) ?? -1;
    const entered = turn === 0 ? 1 : 0;
    const tightened = turn < 0 ? null : turn === 0 ? STILL_TURNED : 0;
    return {
      away: awayOf(move.path, entered, tightened),
      spun: (tightened ?? 0) * SPIN,
      entered,
      press: PRESS,
    };
  });
  const first = tool?.turns[0];
  return {
    turned: 1,
    moves,
    grown: 1.01,
    tool: first
      ? {
          turn: 0,
          angle: armAngle(first, sightOf(step.view)),
          lift: hooked(step, first.moves, STILL_TURNED),
        }
      : null,
  };
}

/** 움직임을 시작하고 t초가 지난 순간 */
export function momentAt(step: Step, table: Timetable, t: number): Moment {
  const turned = step.flips ? cubic(t / table.apart) : 1;
  return { ...inward(step, table, step.removes ? table.apart + table.end - t : t), turned };
}

/** 끼우는 움직임의 t초 */
function inward(step: Step, table: Timetable, t: number): Omit<Moment, "turned"> {
  const { tool } = step;
  const tightenedAt = (turn: number) =>
    smooth((t - table.turn - (turn + 0.16) * table.perTurn) / (0.66 * table.perTurn));
  const moves = step.moves.map((move, i): MoveMoment => {
    const turn = tool?.turns.findIndex((other) => other.moves === i) ?? -1;
    const entered = cubic((t - table.enter - i * table.gap) / ENTER);
    const tightened = turn < 0 ? null : tightenedAt(turn);
    const pressing = entered === 1 && t < table.end;
    return {
      away: awayOf(move.path, entered, tightened),
      spun: (tightened ?? 0) * SPIN,
      entered,
      press: PRESS + (pressing ? 1.6 - 1.6 * Math.cos((t - table.entered) * 5.2) : 0),
    };
  });
  const wired = clamp((t - table.wire) / (table.wired - table.wire));
  return {
    moves,
    grown: step.wires?.length ? wired * 1.001 : 1.01,
    tool: tool && t >= table.turn - 1e-6 ? toolAt(step, table, t, tightenedAt) : null,
  };
}

function toolAt(
  step: Step,
  table: Timetable,
  t: number,
  tightenedAt: (turn: number) => number,
): ToolMoment | null {
  const turns = step.tool?.turns ?? [];
  const last = turns.length - 1;
  const turn = Math.min(last, Math.max(0, Math.floor((t - table.turn) / table.perTurn)));
  const now = turns[turn];
  if (!now) return null;
  const share = clamp((t - table.turn - turn * table.perTurn) / table.perTurn);
  // 위에서 내려와 꽂고, 다 조이면 다음 나사로 가려고 뺀다
  let lift =
    26 * (1 - settle(share / 0.15)) + (turn === last ? 0 : 26 * smooth((share - 0.86) / 0.14));
  let angle = now.from + now.arc * 0.86 * (1 - smooth((share - 0.16) / 0.66));
  if (now.arc < 360) {
    // 다 못 도는 자리: 돌리고, 뺐다가 다시 꽂아 한 번 더 돌린다
    const swing =
      share < 0.47
        ? 1 - smooth((share - 0.15) / 0.28)
        : share < 0.58
          ? smooth((share - 0.47) / 0.11)
          : 1 - smooth((share - 0.58) / 0.26);
    angle = now.from + now.arc * swing;
    if (share > 0.44 && share < 0.61) lift += 5 * Math.sin(((share - 0.44) / 0.17) * Math.PI);
  }
  return { turn, angle, lift: lift + hooked(step, now.moves, tightenedAt(turn)) };
}

/** 아직 다 조이지 않은 나사만큼 공구도 떠 있다. 이미 박혀 있던 나사면 0이다 */
function hooked(step: Step, move: number, tightened: number): number {
  return step.moves[move] ? HOOKED * (1 - tightened) : 0;
}
