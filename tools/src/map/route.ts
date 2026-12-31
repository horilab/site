// 상자 사이의 선을 긋는다: 상자를 피하고, 덜 꺾이고, 덜 겹치는 길을 격자에서 찾는다 (A*).
//
// 선 하나의 길은 다른 선에 매인다. 그래서 다 그은 뒤 하나씩 지우고 다시 찾기를 몇 번 한다.

import type { Box4, Place, Point } from "../../../web/src/contract/map.ts";

/** 격자 한 칸 [눈금] */
const G = 6;
/** 땅의 바깥에도 선이 지날 자리를 둔다 [칸] */
const OUT = 5;
/** 땅의 제목이 서는 자리 [눈금] */
const HEAD = 58;
const ROUNDS = 6;

/** 한 칸 가는 값이 1일 때 */
const COST = {
  /** 꺾기 */
  turn: 9,
  /** 다른 선을 가로지르기 */
  cross: 7,
  /** 다른 선과 같은 길 */
  same: 400,
  /** 다른 선의 바로 옆 */
  beside: 5,
  /** 상자의 바로 옆 */
  near: 2.5,
  /** 상관없는 기기의 땅 */
  foreign: 2.4,
  /** 땅의 제목 위 */
  title: 6,
  /** 땅의 가장자리 */
  edge: 3,
  /** 상자 한 변의 가운데에서 벗어나기 */
  off: 0.12,
};

/** 오른쪽, 아래, 왼쪽, 위 */
const WAYS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
] as const;

interface Want {
  from: string;
  to: string;
}

/** 선이 상자에서 나가거나 들어가는 자리 하나 */
interface Port {
  /** 상자 바로 바깥의 칸 */
  cell: number;
  way: number;
  /** 상자의 테두리 위의 점 */
  at: Point;
  off: number;
}

export function route(
  size: Point,
  places: Pick<Place, "box">[],
  boxes: Map<string, Box4>,
  wants: Want[],
): Point[][] {
  const wide = Math.ceil(size[0] / G) + OUT * 2 + 1;
  const high = Math.ceil(size[1] / G) + OUT * 2 + 1;
  const cellOf = (x: number, y: number) => (y + OUT) * wide + x + OUT;
  const pointOf = (cell: number): Point => [
    ((cell % wide) - OUT) * G,
    (Math.floor(cell / wide) - OUT) * G,
  ];
  const count = wide * high;

  const blocked = new Uint8Array(count);
  const base = new Float32Array(count).fill(1);
  const placeOf = new Int8Array(count).fill(-1);
  const each = ([x, y, w, h]: Box4, more: number, act: (cell: number, rim: boolean) => void) => {
    const [x0, y0] = [Math.ceil(x / G) - more, Math.ceil(y / G) - more];
    const [x1, y1] = [Math.floor((x + w) / G) + more, Math.floor((y + h) / G) + more];
    for (let cy = Math.max(-OUT, y0); cy <= y1 && cy + OUT < high; cy++)
      for (let cx = Math.max(-OUT, x0); cx <= x1 && cx + OUT < wide; cx++)
        act(cellOf(cx, cy), cy === y0 || cy === y1 || cx === x0 || cx === x1);
  };
  places.forEach(({ box }, i) => {
    each(box, 0, (cell, rim) => {
      placeOf[cell] = i;
      if (rim) base[cell]! += COST.edge;
    });
    const [x, y, w] = box;
    each([x + 12, y + 8, w * 0.62, HEAD - 14], 0, (cell) => (base[cell]! += COST.title));
  });
  for (const box of boxes.values())
    for (const ring of [1, 2]) each(box, ring, (cell) => (base[cell]! += COST.near / ring));
  for (const box of boxes.values()) each(box, 0, (cell) => (blocked[cell] = 1));

  /** 칸마다 지나는 선의 수: 가로로, 세로로 */
  const busy = [new Uint8Array(count), new Uint8Array(count)];
  const mark = (cells: number[], by: number) => {
    for (let i = 1; i < cells.length; i++) {
      const axis = Math.abs(cells[i]! - cells[i - 1]!) === 1 ? 0 : 1;
      busy[axis]![cells[i]!]! += by;
      busy[axis]![cells[i - 1]!]! += by;
    }
  };

  const ports = ([x, y, w, h]: Box4, outward: boolean): Port[] => {
    const found: Port[] = [];
    const add = (cx: number, cy: number, way: number, at: Point, off: number) =>
      found.push({
        cell: cellOf(cx, cy),
        way: outward ? way : (way + 2) % 4,
        at,
        off: off * COST.off,
      });
    const [mx, my] = [x + w / 2, y + h / 2];
    for (let cx = Math.ceil((x + 10) / G); cx * G <= x + w - 10; cx++) {
      const off = Math.abs(cx * G - mx);
      add(cx, Math.floor((y + h) / G) + 1, 1, [cx * G, y + h], off);
      add(cx, Math.ceil(y / G) - 1, 3, [cx * G, y], off);
    }
    for (let cy = Math.ceil((y + 10) / G); cy * G <= y + h - 10; cy++) {
      const off = Math.abs(cy * G - my);
      add(Math.floor((x + w) / G) + 1, cy, 0, [x + w, cy * G], off);
      add(Math.ceil(x / G) - 1, cy, 2, [x, cy * G], off);
    }
    return found;
  };

  const best = new Float64Array(count * 4);
  const before = new Int32Array(count * 4);
  const find = ({ from, to }: Want): { cells: number[]; path: Point[] } => {
    const [a, b] = [boxes.get(from)!, boxes.get(to)!];
    const own = new Set(
      [a, b].map(
        ([x, y, w, h]) => placeOf[cellOf(Math.round((x + w / 2) / G), Math.round((y + h / 2) / G))],
      ),
    );
    const starts = new Map(ports(a, true).map((port) => [port.cell * 4 + port.way, port]));
    const ends = new Map(ports(b, false).map((port) => [port.cell * 4 + port.way, port]));
    const [bx, by, bw, bh] = b;
    const left = (cell: number) => {
      const [x, y] = pointOf(cell);
      return (Math.max(bx - x, 0, x - bx - bw) + Math.max(by - y, 0, y - by - bh)) / G;
    };
    const cellCost = (cell: number, axis: number) => {
      let cost = base[cell]!;
      if (placeOf[cell]! >= 0 && !own.has(placeOf[cell])) cost += COST.foreign;
      if (busy[axis]![cell]) cost += COST.same;
      if (busy[1 - axis]![cell]) cost += COST.cross;
      const side = axis ? 1 : wide;
      if (busy[axis]![cell - side] || busy[axis]![cell + side]) cost += COST.beside;
      return cost;
    };
    best.fill(Infinity);
    const heap = new Heap();
    for (const [state, { cell, way, off }] of starts) {
      if (blocked[cell]) continue;
      best[state] = off + cellCost(cell, way % 2);
      before[state] = -1;
      heap.push(state, best[state]! + left(cell));
    }
    let done = -1;
    let least = Infinity;
    for (let state = heap.pop(); state >= 0; state = heap.pop()) {
      const cell = state >> 2;
      const way = state & 3;
      const cost = best[state]!;
      if (cost + left(cell) >= least) break;
      const end = ends.get(state);
      if (end && cost + end.off < least) {
        least = cost + end.off;
        done = state;
      }
      for (let turn = 0; turn < 4; turn++) {
        if (turn === 2) continue;
        const next = (way + turn) % 4;
        const [dx, dy] = WAYS[next]!;
        const x = (cell % wide) + dx;
        const y = Math.floor(cell / wide) + dy;
        if (x < 0 || y < 0 || x >= wide || y >= high) continue;
        const there = y * wide + x;
        if (blocked[there]) continue;
        const now = cost + cellCost(there, next % 2) + (turn ? COST.turn : 0);
        const key = there * 4 + next;
        if (now >= best[key]!) continue;
        best[key] = now;
        before[key] = state;
        heap.push(key, now + left(there));
      }
    }
    if (done < 0) throw new Error(`${from}에서 ${to}로 갈 길이 없다`);
    const states = [done];
    while (before[states[0]!]! >= 0) states.unshift(before[states[0]!]!);
    const cells = states.map((state) => state >> 2);
    const points = [starts.get(states[0]!)!.at, ...cells.map(pointOf), ends.get(done)!.at];
    return { cells, path: corners(points) };
  };

  const distance = ({ from, to }: Want) => {
    const [[ax, ay, aw, ah], [bx, by, bw, bh]] = [boxes.get(from)!, boxes.get(to)!];
    return Math.max(ax - bx - bw, bx - ax - aw, 0) + Math.max(ay - by - bh, by - ay - ah, 0);
  };
  const order = wants
    .map((want, i) => ({ want, i }))
    .sort((a, b) => distance(a.want) - distance(b.want));
  const found: { cells: number[]; path: Point[] }[] = [];
  for (let round = 0; round < ROUNDS; round++)
    for (const { want, i } of order) {
      if (found[i]) mark(found[i].cells, -1);
      found[i] = find(want);
      mark(found[i].cells, 1);
    }
  return wants.map((_, i) => found[i]!.path);
}

/** 꺾이는 점만 남긴다 */
function corners(points: Point[]): Point[] {
  return points.filter((point, i) => {
    const [a, b] = [points[i - 1], points[i + 1]];
    if (!a || !b) return true;
    const straight =
      (a[0] === point[0] && point[0] === b[0]) || (a[1] === point[1] && point[1] === b[1]);
    return !straight;
  });
}

/** 가장 값싼 것부터 꺼낸다 */
class Heap {
  readonly #states: number[] = [];
  readonly #costs: number[] = [];

  push(state: number, cost: number): void {
    let i = this.#states.length;
    this.#states.push(state);
    this.#costs.push(cost);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (this.#costs[up]! <= cost) break;
      this.#swap(i, up);
      i = up;
    }
  }

  /** 비었으면 -1 */
  pop(): number {
    const top = this.#states[0];
    if (top === undefined) return -1;
    const state = this.#states.pop()!;
    const cost = this.#costs.pop()!;
    const count = this.#states.length;
    if (!count) return top;
    this.#states[0] = state;
    this.#costs[0] = cost;
    for (let i = 0; ;) {
      const left = i * 2 + 1;
      if (left >= count) break;
      const low = left + 1 < count && this.#costs[left + 1]! < this.#costs[left]! ? left + 1 : left;
      if (this.#costs[i]! <= this.#costs[low]!) break;
      this.#swap(i, low);
      i = low;
    }
    return top;
  }

  #swap(a: number, b: number): void {
    [this.#states[a], this.#states[b]] = [this.#states[b]!, this.#states[a]!];
    [this.#costs[a], this.#costs[b]] = [this.#costs[b]!, this.#costs[a]!];
  }
}
