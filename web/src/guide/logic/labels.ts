// 그림 위의 이름표: 조이는 차례, 뒤집기, 누르면 안 되는 곳, 받치기, 선이 가는 곳, 길이.
//
// 무엇이 있는지는 단계가 바뀔 때 정해지고, 자리는 장마다 셈한다. 겹치면 서로 비켜선다.

import type { Step, Vec3 } from "../../contract/guide";
import { handOf, type MarkOf, type Now, type Screen, SPANNED } from "./lines";
import { add, apart, heading, scale as times, shift, type Vec2 } from "./vec";

export type Label =
  | { kind: "number"; text: string; turn: number }
  | { kind: "flip"; text: string }
  | { kind: "avoid"; text: string; mark: MarkOf<"avoid"> }
  | { kind: "hold"; text: string; mark: MarkOf<"hold"> }
  | { kind: "word"; text: string }
  | { kind: "to"; text: string; mark: MarkOf<"to"> }
  | { kind: "span"; text: string; mark: MarkOf<"span"> };

/** 이름표의 크기 [화면 칸] */
export interface Size {
  width: number;
  height: number;
}

export interface Spot {
  /** 가운데 */
  at: Vec2;
  shown: boolean;
  /** 지금 조이는 것과 이미 조인 것 */
  lit: boolean;
}

export function labelsOf(step: Step): Label[] {
  const { tool, flips, marks = [] } = step;
  const turns = tool?.turns.length ?? 0;
  const labels: Label[] = [];
  if (turns > 1)
    for (let turn = 0; turn < turns; turn++)
      labels.push({ kind: "number", text: String(turn + 1), turn });
  if (flips) labels.push({ kind: "flip", text: "뒤집기" });
  for (const mark of marks) {
    if (mark.kind === "avoid") labels.push({ kind: "avoid", text: "", mark });
    if (mark.kind === "word") labels.push({ kind: "word", text: mark.text });
    if (mark.kind === "hold") labels.push({ kind: "hold", text: mark.text, mark });
    if (mark.kind === "to") labels.push({ kind: "to", text: mark.text, mark });
    if (mark.kind === "span") labels.push({ kind: "span", text: mark.text, mark });
  }
  return labels;
}

/** 이름표끼리 비켜서 있는 틈과, 번호끼리 떨어져 있는 거리 [화면 칸, 배율을 곱하기 전] */
const GAP = 6;
const NUMBERS = 31;
/** 이만큼 가까이 끝나는 두 선은 이름표도 나란히 둔다 */
const BESIDE = 44;

/** 이름표마다의 자리. wires는 이번에 지나가는 선의 가운데다 */
export function spotsOf(
  step: Step,
  labels: readonly Label[],
  sizes: readonly Size[],
  now: Now,
  screen: Screen,
  wires: Vec3 | null,
): Spot[] {
  const { room, project } = screen;
  const { moment, still } = now;
  const { scale } = room;
  const away = (moves: number): Vec3 => moment.moves[moves]?.away ?? [0, 0, 0];
  const across = (room.left + room.right) / 2;

  const number = numbers(step, now, screen);
  const heads = headings(labels, screen);
  const placed = labels.map((label, i): Vec2 => {
    const { width, height } = sizes[i]!;
    switch (label.kind) {
      case "number":
        return number(label.turn);
      case "flip":
        return [across, room.top + 4 * scale];
      case "avoid":
        return project(add(label.mark.at, away(label.mark.moves)));
      case "word": {
        const { at, axis } = step.tool!.turns[moment.tool?.turn ?? 0]!;
        return project(add(at, axis, step.tool!.long + 9));
      }
      case "hold": {
        const [tip, tail] = handOf(label.mark, screen);
        return shift(tail, heading(tip, tail), height * 0.4);
      }
      case "to": {
        // 선이 가는 쪽으로, 이름표의 반만큼 밀어 놓는다
        const [x, y] = heads[i]!;
        const half = (long: number, k: number) => long / 2 / Math.max(0.01, Math.abs(k));
        const by = Math.min(half(width, x), half(height, y)) + 9 * scale;
        return shift(project(label.mark.at), [x, y], by);
      }
      case "span": {
        const [x, y] = project(times(add(label.mark.a, label.mark.b), 0.5));
        const side = x < (wires ? project(wires)[0] : across) ? -1 : 1;
        return [x + side * (width / 2 + 12 * scale), y];
      }
    }
  });
  const spread = settle(labels, sizes, placed, heads, scale);

  return labels.map((label, i) => ({
    at: spread[i]!,
    shown: isShown(label, now, still),
    lit: label.kind === "number" && !!moment.tool && label.turn <= moment.tool.turn,
  }));
}

function isShown({ kind }: Label, { moment }: Now, still: boolean): boolean {
  switch (kind) {
    case "number":
    case "avoid":
      return moment.turned === 1;
    case "flip":
      return still || moment.turned < 1;
    case "word":
      return moment.tool !== null;
    case "to":
      return moment.grown > 0;
    case "span":
      return moment.grown >= SPANNED;
    case "hold":
      return true;
  }
}

/** 나사마다 번호의 자리: 머리의 옆, 나사들의 바깥쪽. 정지 그림에서 떠 있는 나사는 축을 따라 그 끝에 */
function numbers(step: Step, { still, moment }: Now, { project, perPixel, room }: Screen) {
  const turns = step.tool?.turns ?? [];
  const heads = turns.map(({ at, axis, moves }): [Vec2, Vec2] => {
    const head = add(add(at, moment.moves[moves]?.away ?? [0, 0, 0]), axis);
    return [project(head), project(add(head, axis, 12))];
  });
  const middle = heads.reduce<Vec2>((sum, [at]) => shift(sum, at, 1 / heads.length), [0, 0]);
  return (turn: number): Vec2 => {
    const [at, up] = heads[turn]!;
    const axis = heading(at, up);
    // 축이 화면에서 얼마나 누워 보이나 [mm]
    const lying = apart(at, up) * perPixel;
    if (still && turn && lying > 4.5) return shift(at, axis, 19 * room.scale);
    let out: Vec2 = [at[0] - middle[0], at[1] - middle[1]];
    if (lying > 7.5) out = shift(out, axis, -(out[0] * axis[0] + out[1] * axis[1]));
    if (Math.hypot(...out) < 1) out = lying > 7.5 ? [-axis[1], axis[0]] : [1, 0];
    return shift(at, heading([0, 0], out), 17 * room.scale + 3.2 / perPixel);
  };
}

/** 선 끝의 이름표마다 선이 가는 쪽. 나란히 끝나는 두 선은 위로 가는 쪽을 같이 쓴다 */
function headings(labels: readonly Label[], { project, room }: Screen): (Vec2 | null)[] {
  const ends = labels.map((label) => {
    if (label.kind !== "to") return null;
    const { at, dir } = label.mark;
    const end = project(at);
    return { end, toward: heading(end, project(add(at, dir, 10))) };
  });
  for (const one of ends)
    for (const other of ends)
      if (
        one &&
        other &&
        other.toward[1] < one.toward[1] &&
        apart(one.end, other.end) < BESIDE * room.scale
      )
        one.toward = other.toward;
  return ends.map((end) => end && end.toward);
}

/** 겹친 것끼리 조금씩 밀어낸다. "뒤집기"는 제자리를 지키고 다른 것이 비켜선다 */
function settle(
  labels: readonly Label[],
  sizes: readonly Size[],
  placed: readonly Vec2[],
  heads: readonly (Vec2 | null)[],
  scale: number,
): Vec2[] {
  const spots = placed.map(([x, y]): [number, number] => [x, y]);
  const push = (i: number, j: number) => {
    const [p, q] = [spots[i]!, spots[j]!];
    const [a, b] = [sizes[i]!, sizes[j]!];
    const [dx, dy] = [p[0] - q[0], p[1] - q[1]];
    if (labels[i]!.kind === "number" && labels[j]!.kind === "number") {
      // 동그라미끼리. 작은 창에서는 글자가 배율만큼 줄지 않아 진짜 크기도 본다
      const enough = Math.max(NUMBERS * scale, (a.width + b.width) / 2 + 2);
      const far = Math.hypot(dx, dy) || 0.01;
      const k = Math.max(0, enough - far) / 2 / far;
      [p[0], p[1], q[0], q[1]] = [p[0] + dx * k, p[1] + dy * k, q[0] - dx * k, q[1] - dy * k];
      return;
    }
    const over = [
      (a.width + b.width) / 2 + GAP * scale - Math.abs(dx),
      (a.height + b.height) / 2 + GAP * scale - Math.abs(dy),
    ] as const;
    if (over[0] <= 0 || over[1] <= 0) return;
    // 나란한 두 선의 이름표는 선을 가로지르는 쪽으로 벌어진다
    const [one, other] = [acrossOf(heads[i]), acrossOf(heads[j])];
    const k = one !== null && one === other ? one : over[0] < over[1] ? 0 : 1;
    const by = (over[k] / 2) * ((k ? dy : dx) < 0 ? -1 : 1);
    const share = labels[i]!.kind === "flip" ? 0 : labels[j]!.kind === "flip" ? 2 : 1;
    p[k] += by * share;
    q[k] -= by * (2 - share);
  };
  for (let round = 0; round < 24; round++)
    for (let i = 0; i < spots.length; i++) for (let j = 0; j < i; j++) push(i, j);
  return spots;
}

/** 선을 가로지르는 쪽: 누운 선이면 위아래(1), 선 선이면 좌우(0) */
const acrossOf = (head: Vec2 | null | undefined): 0 | 1 | null =>
  head ? (Math.abs(head[0]) > Math.abs(head[1]) ? 1 : 0) : null;
