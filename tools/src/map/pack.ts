// 크기가 제각각인 상자를 적힌 차례대로 촘촘히 놓는다: 늘 가장 위의 빈자리에, 같으면 왼쪽에 (하늘선 채우기).

import type { Point } from "../../../web/src/contract/code.ts";

/** ratio는 다 놓은 것의 너비 : 높이, gap은 사이 */
export function skyline(
  sizes: Point[],
  ratio: number,
  gap: number,
): { places: Point[]; size: Point } {
  const area = sizes.reduce((sum, [w, h]) => sum + (w + gap) * (h + gap), 0);
  const widest = Math.max(0, ...sizes.map(([w]) => w));
  // 빈틈이 생겨 조금 길어진다. 너비를 몇 가지로 해 보고 바라는 꼴에 가장 가까운 것을 고른다
  const tries = [1, 1.06, 1.12, 1.2, 1.3].map((more) =>
    fill(sizes, Math.max(widest, Math.sqrt(area * ratio) * more), gap),
  );
  const off = ({ size: [w, h] }: { size: Point }) => Math.max(w / ratio, h);
  return tries.reduce((best, one) => (off(one) < off(best) ? one : best));
}

function fill(sizes: Point[], width: number, gap: number): { places: Point[]; size: Point } {
  /** 지금까지의 아래 끝: [왼쪽, 높이] 칸들, 왼쪽부터 */
  let line: Point[] = [[0, 0]];
  const places: Point[] = [];
  for (const [w, h] of sizes) {
    let best: Point | null = null;
    for (const [x] of line) {
      if (x > 0 && x + w > width) continue;
      const y = Math.max(...over(line, x, x + w + gap));
      if (!best || y < best[1]) best = [x, y];
    }
    const [x, y] = best!;
    places.push([Math.round(x), Math.round(y)]);
    line = raise(line, x, x + w + gap, y + h + gap);
  }
  const right = Math.max(0, ...places.map(([x], i) => x + sizes[i]![0]));
  const low = Math.max(0, ...places.map(([, y], i) => y + sizes[i]![1]));
  return { places, size: [Math.ceil(right), Math.ceil(low)] };
}

/** 이 너비에 걸친 칸들의 높이 */
const over = (line: Point[], from: number, to: number) =>
  line.filter(([x], i) => x < to && (line[i + 1]?.[0] ?? Infinity) > from).map(([, y]) => y);

function raise(line: Point[], from: number, to: number, y: number): Point[] {
  const after = line.findLast(([x]) => x <= to)![1];
  const next: Point[] = [...line.filter(([x]) => x < from), [from, y]];
  if (Number.isFinite(to)) next.push([to, after]);
  return [...next, ...line.filter(([x]) => x > to)];
}
