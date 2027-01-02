// 그림 위에 긋는 선: 들어가는 길, 렌치가 도는 쪽, 손으로 받치는 곳, 남겨 둘 길이.
// 화면의 자리만 셈하고, 긋는 일은 marks.ts가 한다.

import type { Mark, Step, Vec3 } from "../../contract/guide";
import type { Moment, Room, ToolMoment } from "../../draw/moment";
import { add, apart, dot, heading, shift, turn as rotate, type Vec2 } from "./vec";

/** 지금 화면 */
export interface Screen {
  /** 세계의 자리가 화면의 어디인가 */
  project(point: Vec3): Vec2;
  /** 화면 한 칸이 몇 mm인가 */
  perPixel: number;
  room: Room;
}

/** 지금 순간 */
export interface Now {
  /** 정지 그림인가 */
  still: boolean;
  moment: Moment;
}

export interface Line {
  /** way 들어가는 길, turn 렌치가 도는 쪽, rest 렌치가 못 도는 자리, hand 받치는 손, span 남겨 둘 길이 */
  kind: "way" | "turn" | "rest" | "hand" | "span";
  points: Vec2[];
  tips: Tip[];
}
/** 화살촉: 끝과 밑의 두 점 */
export type Tip = readonly [Vec2, Vec2, Vec2];

export type MarkOf<K extends Mark["kind"]> = Extract<Mark, { kind: K }>;

export interface Box {
  min: Vec3;
  max: Vec3;
}
/** 부품의 모양에서 재는 것 */
export interface Solids {
  /** 둘레 상자 */
  box(part: string): Box;
  /** middle을 지나고 out과 곧은 면에서, 묶음의 앞쪽 끝이 있는 자리. 앞쪽은 out의 반대쪽이다 */
  nose(parts: readonly string[], middle: Vec3, out: Vec3): Vec3;
}

/** 묶음 하나가 들어가는 길: 제자리에서 나온 자리까지의 점들. 화살을 긋지 않는 묶음이면 null이다 */
export type Way = Vec3[] | null;

/** 떠 있는 나사가 이보다 짧게 보이면 화살을 나사 끝까지 긋지 않고 가운데에서 멈춘다 [mm] */
const CLEAR = 8;

/** 화살이 지나는 자리. 단계가 바뀔 때 한 번 셈한다 */
export function waysOf(step: Step, solids: Solids): Way[] {
  const { moves, marks = [], tool, joins, path_from: given } = step;
  return moves.map(({ parts, path }, i) => {
    // 누르는 화살이 붙은 묶음은 그 화살이 이미 들어가는 쪽을 가리킨다
    const pushed = marks.some((mark) => mark.kind === "push" && mark.moves === i);
    const [first, last] = [path[0], path.at(-1)];
    if (pushed || !first || !last) return null;

    const boxes = parts.map((part) => solids.box(part));
    const middle = middleOf(boxes);
    const screw = tool?.turns.some((turn) => turn.moves === i) ?? false;
    /** 가운데에서 앞쪽 끝까지 */
    const front = (out: Vec3) => Math.min(...boxes.map((box) => rear(box, out))) - dot(middle, out);

    const way: Vec3[] = [given ?? (screw || joins ? middle : solids.nose(parts, middle, last.dir))];
    for (const { dir, length } of path) way.push(add(way.at(-1)!, dir, length));
    if (!given) {
      // 앞쪽 끝에서 앞쪽 끝까지 긋는다. 꺾여 들어가는 길은 가운데로 모인다
      if (path.length === 1 && !screw) way[0] = add(way[0]!, first.dir, front(first.dir));
      const reach = front(last.dir);
      if (!screw || last.length + reach > CLEAR) way.push(add(way.pop()!, last.dir, reach));
    }
    return dot(add(way.at(-1)!, way.at(-2)!, -1), last.dir) < 1 ? null : way;
  });
}

/** 여러 상자의 가운데의 가운데 */
export const middleOf = (boxes: Box[]): Vec3 =>
  boxes.reduce<Vec3>((sum, { min, max }) => add(sum, add(min, max), 0.5 / boxes.length), [0, 0, 0]);

/** 상자에서 out 쪽으로 가장 뒤 */
const rear = ({ min, max }: Box, out: Vec3): number =>
  [0, 1, 2].reduce((sum, k) => sum + Math.min(min[k]! * out[k]!, max[k]! * out[k]!), 0);

/** 화살촉의 길이 [화면 칸, 배율을 곱하기 전] */
const HEAD = { way: 15, turn: 15, hand: 22, span: 12 } as const;
/** 이보다 짧은 길은 화살촉만 남아 어느 쪽인지 알 수 없다 */
const LEAST = 14;
/** 다 들어간 것으로 보는 만큼 */
const ENTERED = 0.97;
/** 남겨 둘 길이는 선이 이만큼 자란 뒤에 보인다 */
export const SPANNED = 0.9;

export function linesOf(step: Step, ways: Way[], { still, moment }: Now, screen: Screen): Line[] {
  const { scale } = screen.room;
  const lines: Line[] = [];
  const { removes } = step;

  if (moment.turned === 1) {
    ways.forEach((way, i) => {
      if (!way || moment.moves[i]!.entered > ENTERED) return;
      const points = way.map((point) => screen.project(point));
      if (apart(points[0]!, points.at(-1)!) < LEAST * scale) return;
      lines.push(arrow("way", removes ? points.reverse() : points, scale));
    });
  }
  if (moment.tool) lines.push(...turning(step, moment.tool, still, screen));

  for (const mark of step.marks ?? []) {
    if (mark.kind === "hold") lines.push(arrow("hand", handOf(mark, screen), scale));
    if (mark.kind === "span" && moment.grown >= SPANNED) {
      const [a, b] = [screen.project(mark.a), screen.project(mark.b)];
      const [there, back] = [arrow("span", [a, b], scale), arrow("span", [b, a], scale)];
      lines.push({
        kind: "span",
        points: [there.points[0]!, back.points[0]!],
        tips: [...there.tips, ...back.tips],
      });
    }
  }
  return lines;
}

/** 받치는 손의 화살: 끝(받치는 자리)과 꼬리 */
export function handOf({ at, axis }: MarkOf<"hold">, { project, room }: Screen): [Vec2, Vec2] {
  const [tip, tail] = [project(at), project(add(at, axis, -26))];
  return [tip, shift(tip, heading(tip, tail), Math.max(apart(tip, tail), 58 * room.scale))];
}

/** 첫 점에 화살촉을 단다. 선은 화살촉의 밑에서 시작한다 */
function arrow(kind: keyof typeof HEAD, [end, next, ...rest]: Vec2[], scale: number): Line {
  const size = HEAD[kind] * scale;
  return {
    kind,
    points: [shift(end!, heading(end!, next!), size * 0.8), next!, ...rest],
    tips: [tipOf(end!, next!, size)],
  };
}

function tipOf(end: Vec2, toward: Vec2, size: number): Tip {
  const back = heading(end, toward);
  const base = shift(end, back, size);
  const side: Vec2 = [back[1], -back[0]];
  return [end, shift(base, side, size * 0.55), shift(base, side, size * -0.55)];
}

/** 렌치의 끝이 지나는 자리와 도는 쪽(시계 방향, 풀 때는 거꾸로). 다 못 도는 자리는 도는 만큼만 굵게 긋고 나머지는 점선이다 */
function turning(step: Step, tool: ToolMoment, still: boolean, screen: Screen): Line[] {
  const { kind, long, short, turns } = step.tool!;
  const { at, axis, zero, from, arc } = turns[tool.turn]!;
  const [height, reach] = kind === "hex_driver" ? [long + 66, short + 8] : [long - 1.2, short];
  const center = add(at, axis, height + (still ? tool.lift : 0));
  const on = (angle: number) => screen.project(add(center, rotate(zero, axis, angle), reach));
  const between = (a: number, b: number) =>
    Array.from({ length: 41 }, (_, i) => on(a + ((b - a) * i) / 40));

  const whole = arc >= 360;
  const start = still ? tool.angle : from;
  const [a, b] = whole ? [start + 330, start + 40] : [from + arc, from];
  const lines: Line[] = whole ? [] : [{ kind: "rest", points: between(a, from + 360), tips: [] }];
  // 화살촉은 b에 있다. 풀 때는 반대쪽 끝에 단다
  const size = HEAD.turn * screen.room.scale;
  const turn = step.removes
    ? { points: between(b, a - 6), tips: [tipOf(on(a), on(a - 9), size)] }
    : { points: between(a, b + 6), tips: [tipOf(on(b), on(b + 9), size)] };
  return [...lines, { kind: "turn", ...turn }];
}
