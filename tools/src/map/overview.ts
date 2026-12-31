// 코드의 전체 그림: 레포마다의 자리 안에 꾸러미를 놓고, 쓰는 쪽에서 쓰이는 쪽으로 선을 긋는다. 쓰는 것이 위, 쓰이는 것이 아래다.
//
// 상자의 크기는 속 그림의 크기를 따른다. 그래서 멀리서 보아도 어디에 코드가 많은지 보이고, 다가가면 그 자리에서 속이 보인다.

import type { ElkExtendedEdge, ElkNode } from "elkjs/lib/elk-api.js";

import type { Area, Box4, Code, Need, Point } from "../../../web/src/contract/map.ts";
import { PACKAGE } from "../../../web/src/map/logic/sizes.ts";
import { elk } from "./elk.ts";
import { wide } from "./measure.ts";
import { skyline } from "./pack.ts";
import type { CodePackage } from "./relate.ts";
import { route } from "./route.ts";

/** 속 그림의 눈금 하나가 전체 그림에서 얼마인가. 작은 꾸러미는 이름이 들어가는 만큼 키운다 */
const SCALE = 0.027;
/** 꾸러미의 가장 좁은 너비 */
const NARROW = 112;
const { head: HEAD, pad: PAD, top: TOP, edge: EDGE } = PACKAGE;
/** 가장 멀리서 볼 때 이름의 크기 [눈금] */
const FAR = PACKAGE.least / PACKAGE.legible;
/** 이어진 덩어리 사이, 레포 사이 */
const BETWEEN = 26;
const GAP = 44;
/** 레포 하나와 다 놓은 것의 너비 : 높이 */
const WIDE = 2.1;
const RATIO = 1.45;

interface Laid extends Omit<Code, "packages"> {
  /** 꾸러미마다의 상자, 그 안에서 속이 그려지는 자리와 눈금 */
  boxes: Map<string, { at: Box4; view: Box4; scale: number }>;
}

export async function overview(packages: CodePackage[], inner: Map<string, Point>): Promise<Laid> {
  const needs = trimmed(packages);
  const repoOf = new Map(packages.map(({ id, repo }) => [id, repo]));
  const own = needs.filter(([from, to]) => repoOf.get(from) === repoOf.get(to));
  const across = needs.filter((need) => !own.includes(need));
  // 다른 레포가 쓰는 레포는 아래로, 그 안에서는 큰 것부터
  const used = new Set(across.map(([, to]) => repoOf.get(to)));
  const repos = [...Map.groupBy(packages, ({ repo }) => repo)].sort(
    ([a, some], [b, more]) =>
      Number(used.has(a)) - Number(used.has(b)) || more.length - some.length,
  );
  const drawn = await Promise.all(repos.map(([repo, some]) => layRepo(repo, some, inner, own)));
  const { places, size } = skyline(
    drawn.map(({ size }) => size),
    RATIO,
    GAP,
  );
  const boxes: Laid["boxes"] = new Map();
  const uses: Need[] = [];
  const areas = drawn.map(({ repo, size, nodes, lines }, i): Area => {
    const [dx, dy] = places[i]!;
    for (const [id, [x, y, w, h]] of nodes) {
      const at: Box4 = [r(x + dx), r(y + dy), w, h];
      boxes.set(id, { at, ...fit(at, inner.get(id)!) });
    }
    for (const { from, to, path } of lines)
      uses.push({ from, to, path: path.map(([x, y]): Point => [r(x + dx), r(y + dy)]) });
    return { repo, box: [dx, dy, ...size] };
  });
  const found = new Map([...boxes].map(([id, { at }]) => [id, at]));
  const wants = across.map(([from, to]) => ({ from, to }));
  route(size, areas, found, wants).forEach((path, i) => uses.push({ ...wants[i]!, path }));
  return { size, areas, uses, boxes };
}

/** 레포 하나: 이어진 꾸러미끼리 층으로 놓고, 그 덩어리들을 촘촘히 쌓는다 */
async function layRepo(
  repo: string,
  packages: CodePackage[],
  inner: Map<string, Point>,
  needs: [string, string][],
) {
  const groups = await Promise.all(
    joined(packages, needs).map((some) => layGroup(some, inner, needs)),
  );
  groups.sort((a, b) => b.size[0] * b.size[1] - a.size[0] * a.size[1]);
  const { places, size } = skyline(
    groups.map((group) => group.size),
    WIDE,
    BETWEEN,
  );
  const [dx, dy] = [PAD, HEAD];
  return {
    ...{
      repo,
      size: [
        Math.max(size[0], wide(repo, PACKAGE.repo, true)) + PAD * 2,
        size[1] + HEAD + PAD,
      ] as Point,
    },
    nodes: groups.flatMap(({ nodes }, i) =>
      nodes.map(([id, [x, y, w, h]]): [string, Box4] => {
        const [px, py] = places[i]!;
        return [id, [x + px + dx, y + py + dy, w, h]];
      }),
    ),
    lines: groups.flatMap(({ lines }, i) =>
      lines.map(({ path, ...line }): Need => {
        const [px, py] = places[i]!;
        return { ...line, path: path.map(([x, y]): Point => [x + px + dx, y + py + dy]) };
      }),
    ),
  };
}

/** 의존으로 이어진 것끼리 묶는다 */
function joined(packages: CodePackage[], needs: [string, string][]): CodePackage[][] {
  const left = new Set(packages);
  const groups: CodePackage[][] = [];
  for (const one of packages) {
    if (!left.delete(one)) continue;
    const group = [one];
    for (const { id } of group)
      for (const other of left)
        if (needs.some(([a, b]) => (a === id && b === other.id) || (b === id && a === other.id))) {
          left.delete(other);
          group.push(other);
        }
    groups.push(group);
  }
  return groups;
}

async function layGroup(
  packages: CodePackage[],
  inner: Map<string, Point>,
  needs: [string, string][],
) {
  const mine = needs.filter(([from]) => packages.some(({ id }) => id === from));
  const graph: ElkNode = {
    id: "group",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "DOWN",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.padding": "[top=0,left=0,bottom=0,right=0]",
      "elk.spacing.nodeNode": "16",
      "elk.spacing.edgeNode": "10",
      "elk.spacing.edgeEdge": "7",
      "elk.layered.spacing.nodeNodeBetweenLayers": "28",
      "elk.layered.spacing.edgeNodeBetweenLayers": "10",
      "elk.layered.spacing.edgeEdgeBetweenLayers": "7",
      "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
      "elk.layered.thoroughness": "40",
    },
    children: packages.map(({ id, title }) => {
      const [w, h] = inner.get(id)!;
      const name = wide(title, PACKAGE.name, true) + PACKAGE.side * 2 + 4;
      // 이름의 줄은 하이픈 뒤에서만 바뀐다
      const parts = title.split(/(?<=-)/).map((part) => wide(part, FAR, true));
      const word = Math.max(...parts) + PACKAGE.side * 2;
      const width = Math.ceil(Math.max(NARROW, name, word, w * SCALE + EDGE * 2));
      const written = PACKAGE.above + rows(parts, width - PACKAGE.side * 2) * PACKAGE.line * FAR;
      return { id, width, height: Math.ceil(Math.max(TOP + h * SCALE, written) + EDGE) };
    }),
    edges: mine.map(([from, to], i) => ({ id: String(i), sources: [from], targets: [to] })),
  };
  const laid = await elk.layout(graph);
  return {
    size: [Math.ceil(laid.width!), Math.ceil(laid.height!)] as Point,
    nodes: laid.children!.map(({ id, x, y, width, height }): [string, Box4] => [
      id,
      [x!, y!, width!, height!],
    ]),
    lines: (laid.edges as ElkExtendedEdge[]).map((edge, i): Need => {
      const { startPoint, bendPoints = [], endPoint } = edge.sections![0]!;
      const path = [startPoint, ...bendPoints, endPoint].map(({ x, y }): Point => [x, y]);
      return { from: mine[i]![0], to: mine[i]![1], path };
    }),
  };
}

/** 토막들을 이 너비에 차례로 놓으면 몇 줄이 되나 */
function rows(parts: number[], width: number): number {
  let count = 1;
  let at = 0;
  for (const part of parts) {
    if (at && at + part > width) {
      count++;
      at = 0;
    }
    at += part;
  }
  return count;
}

const r = (value: number) => Math.round(value * 10) / 10;

/** 속 그림을 이름 아래에 꽉 차게 */
function fit([x, y, w, h]: Box4, [iw, ih]: Point): { view: Box4; scale: number } {
  const scale = Math.min((w - EDGE * 2) / iw, (h - TOP - EDGE) / ih);
  return {
    view: [r(x + EDGE), r(y + TOP), r(iw * scale), r(ih * scale)],
    scale: Math.round(scale * 1e6) / 1e6,
  };
}

/** 다른 의존을 거쳐서도 닿는 의존은 뺀다: 선이 겹치면 짜임이 보이지 않는다. 레포의 뿌리 설정은 모두를 적어 두므로 긋지 않는다 */
function trimmed(packages: CodePackage[]): [string, string][] {
  const uses = new Map(packages.map((one) => [one.id, one.folder === "" ? [] : one.uses]));
  const reaches = (from: string, to: string, seen = new Set<string>()): boolean =>
    (uses.get(from) ?? []).some(
      (next) => next === to || (!seen.has(next) && reaches(next, to, seen.add(next))),
    );
  return packages.flatMap(({ id }) => {
    const own = uses.get(id)!;
    return own
      .filter((to) => !own.some((other) => other !== to && reaches(other, to)))
      .map((to): [string, string] => [id, to]);
  });
}
