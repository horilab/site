// 선과 화살촉의 SVG 길

import type { LinkKind } from "../../contract/map";

type Point = readonly number[];

/** 구조의 선: 무엇이 오가나에 따라 끊고 굵게 */
export const DASH: Record<LinkKind, string | undefined> = {
  bus: undefined,
  api: undefined,
  video: "0.1 5",
  files: "6 5",
  wire: undefined,
};
export const THICK: Record<LinkKind, number> = {
  bus: 1.4,
  api: 1.4,
  video: 2.2,
  files: 1.4,
  wire: 3,
};

const n = (value: number) => Math.round(value * 100) / 100;
const at = ([x, y]: Point) => `${n(x!)} ${n(y!)}`;

/** 꺾이는 곳을 둥글린 길. short는 끝을 이만큼 덜 긋는다 (화살촉 자리) */
export function bent(points: Point[], radius: number, short = 0): string {
  const path = short ? [...points.slice(0, -1), back(points, short)] : points;
  return path
    .map((point, i) => {
      const [before, after] = [path[i - 1], path[i + 1]];
      if (!before) return `M${at(point)}`;
      if (!after) return `L${at(point)}`;
      const r = Math.min(radius, far(before, point) / 2, far(point, after) / 2);
      return `L${at(toward(point, before, r))}Q${at(point)} ${at(toward(point, after, r))}`;
    })
    .join("");
}

/** 길의 끝에 세우는 화살촉 */
export function head(points: Point[], size: number): string {
  const tip = points.at(-1)!;
  const [bx, by] = back(points, size) as [number, number];
  const [dx, dy] = [((tip[1]! - by) * 0.46) as number, ((bx - tip[0]!) * 0.46) as number];
  return `M${at(tip)}L${at([bx + dx, by + dy])}L${at([bx - dx, by - dy])}Z`;
}

/** 끝에서 거슬러 온 자리 */
const back = (points: Point[], by: number) => toward(points.at(-1)!, points.at(-2)!, by);

const far = (a: Point, b: Point) => Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!);

function toward(from: Point, to: Point, by: number): Point {
  const length = far(from, to) || 1;
  return [
    from[0]! + ((to[0]! - from[0]!) * by) / length,
    from[1]! + ((to[1]! - from[1]!) * by) / length,
  ];
}

/** 상자들의 자리만 채운 길: 글이 읽히지 않을 만큼 멀 때 그린다 */
export const blocks = (boxes: Point[]) =>
  boxes.map(([x, y, w, h]) => `M${n(x!)} ${n(y!)}h${n(w!)}v${n(h!)}h${-n(w!)}z`).join("");

/** 상자에서 상자로 바로 잇는 곡선. 마주 보는 변의 가운데에서 나가고 들어간다 */
export function across(from: Point, to: Point): { path: string; tip: [Point, Point] } {
  const [[ax, ay, aw, ah], [bx, by, bw, bh]] = [from, to] as [number[], number[]];
  const [acx, acy] = [ax! + aw! / 2, ay! + ah! / 2];
  const [bcx, bcy] = [bx! + bw! / 2, by! + bh! / 2];
  const side = Math.abs(bcx - acx) * (ah! + bh!) > Math.abs(bcy - acy) * (aw! + bw!);
  const way = side ? Math.sign(bcx - acx) || 1 : Math.sign(bcy - acy) || 1;
  const start: Point = side ? [acx + (way * aw!) / 2, acy] : [acx, acy + (way * ah!) / 2];
  const end: Point = side ? [bcx - (way * bw!) / 2, bcy] : [bcx, bcy - (way * bh!) / 2];
  const bend = Math.max(Math.min(aw!, ah!, bw!, bh!) * 0.4, far(start, end) * 0.4) * way;
  const lean = ([x, y]: Point, by: number): Point => (side ? [x! + by, y!] : [x!, y! + by]);
  return {
    path: `M${at(start)}C${at(lean(start, bend))} ${at(lean(end, -bend))} ${at(end)}`,
    tip: [lean(end, -way), end],
  };
}
