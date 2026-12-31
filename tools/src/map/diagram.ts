// 꾸러미 하나의 속 그림: 파일마다 작은 클래스 다이어그램을 놓고(ELK), 파일들을 촘촘히 쌓는다.
//
// 한 파일 안의 선만 자리를 잡아 준다. 파일을 넘는 선까지 다 놓으면 상자가 서로 밀려 그림이 세 배로 벌어지고, 어느 선이 어디로
// 가는지 읽을 수 없다. 넘는 선은 화면이 고른 타입의 것만 그린다.

import { posix } from "node:path";

import type { ElkExtendedEdge, ElkNode } from "elkjs/lib/elk-api.js";

import type {
  Box4,
  CodeFile,
  CodeType,
  PackageInside,
  Point,
} from "../../../web/src/contract/code.ts";
import { FILE, TYPE } from "../../../web/src/map/logic/sizes.ts";
import { elk } from "./elk.ts";
import { wide } from "./measure.ts";
import { skyline } from "./pack.ts";
import type { CodePackage, Relation, Type } from "./relate.ts";

/** 상자 하나에 보이는 줄의 끝. 나머지는 눌렀을 때 설명에 다 나온다 */
export const MOST = { fields: 8, methods: 5, calls: 8 };
/** 파일 사이 [눈금] */
const GAP = 22;
/** 그림의 너비 : 높이 */
const RATIO = 1.5;

/** 상자에 보이는 줄들 */
const shown = ({ fields, methods }: Pick<Type, "fields" | "methods">) => ({
  fields: rows(fields, MOST.fields, ({ name, type }) =>
    name && type ? `${name}: ${type}` : name || type,
  ),
  methods: rows(methods, MOST.methods, ({ name }) => `${name}()`),
});

function rows<T>(all: T[], most: number, text: (one: T) => string): string[] {
  const some = all.slice(0, most).map(text);
  return all.length > most ? [...some, `+${all.length - most}`] : some;
}

function sizeOf(type: Pick<Type, "name" | "note" | "fields" | "methods">): Point {
  const { fields, methods } = shown(type);
  const width = Math.max(
    wide(type.name, TYPE.name, true),
    // 설명은 넘치면 줄이므로 상자를 끝까지 벌리지 않는다
    Math.min(TYPE.told, wide(type.note, TYPE.note)),
    ...[...fields, ...methods].map((line) => wide(line, TYPE.line)),
  );
  const part = (lines: string[]) => (lines.length ? lines.length * TYPE.row + TYPE.gap : 0);
  const high = TYPE.top + (type.note ? TYPE.row : 0) + part(fields) + part(methods) + TYPE.low;
  const inner = Math.min(TYPE.wide, Math.max(TYPE.narrow, width));
  // 2는 테두리다
  return [Math.ceil(inner + TYPE.side * 2 + 2), high];
}

/** 파일의 함수 목록이 차지하는 높이 */
const callsHigh = (calls: number) => (calls ? Math.min(calls, MOST.calls + 1) * TYPE.row + 14 : 0);

export async function draw(
  one: CodePackage,
  relations: Relation[],
): Promise<PackageInside & { size: Point }> {
  const own = relations.filter(({ from }) => from.package === one.id);
  const files = one.files.filter((file) => !one.made.includes(file));
  const drawn = await Promise.all(files.map((file) => drawFile(one, file, own)));
  const { places, size } = skyline(
    drawn.map(({ size }) => size),
    RATIO,
    GAP,
  );
  const types: CodeType[] = [];
  const lines: PackageInside["lines"] = [];
  const told = drawn.map(({ file, size, boxes, lines: found, calls }, i): CodeFile => {
    const [x, y] = places[i]!;
    for (const [type, box] of boxes)
      types.push({
        ...{ id: type.id, name: type.name, kind: type.kind, note: type.note, file: i },
        ...{ line: type.line, box: moved(box, x, y), fields: type.fields, methods: type.methods },
        links: own
          .filter(({ from }) => from === type)
          .map(({ to, how }) => ({ package: to.package, to: to.id, how })),
      });
    for (const line of found)
      lines.push({ ...line, path: line.path.map(([px, py]): Point => [r(px + x), r(py + y)]) });
    return {
      ...{ path: file, note: one.notes.get(file) ?? "", box: [x, y, ...size], calls },
    };
  });
  return { id: one.id, files: told, types, lines, size };
}

const r = (value: number) => Math.round(value * 10) / 10;
const moved = ([x, y, w, h]: Box4, dx: number, dy: number): Box4 => [r(x + dx), r(y + dy), w, h];

/** 하나에 여럿이 달리면 한 줄로 길게 선다. 그런 파일은 층을 몇 줄로 나눠, 바라는 꼴에 가장 가까운 것을 고른다 */
async function shapely(graph: (split: number) => ElkNode): Promise<ElkNode> {
  let best = await elk.layout(graph(1));
  const off = ({ width, height }: ElkNode) => Math.max(width! / RATIO, height!);
  if (best.height! < best.width! * 1.6) return best;
  for (const split of [2, 3, 4, 5]) {
    const one = await elk.layout(graph(split));
    if (off(one) < off(best)) best = one;
  }
  return best;
}

async function drawFile(one: CodePackage, file: string, own: Relation[]) {
  const types = one.types.filter((type) => type.file === file);
  const calls = one.calls.get(file) ?? [];
  const inside = own.filter(
    ({ from, to, how }) =>
      how !== "uses" && from.file === file && to.file === file && to.package === one.id,
  );
  const high = callsHigh(calls.length);
  const graph = (split: number): ElkNode => ({
    id: "file",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.padding": `[top=${FILE.head},left=${FILE.edge},bottom=${FILE.edge},right=${FILE.edge}]`,
      "elk.aspectRatio": "1.3",
      "elk.spacing.nodeNode": "12",
      "elk.spacing.componentComponent": "12",
      "elk.spacing.edgeNode": "8",
      "elk.spacing.edgeEdge": "6",
      "elk.layered.spacing.nodeNodeBetweenLayers": "30",
      "elk.layered.spacing.edgeNodeBetweenLayers": "10",
      "elk.layered.spacing.edgeEdgeBetweenLayers": "6",
      ...(split > 1 && { "elk.layered.layerUnzipping.strategy": "ALTERNATING" }),
    },
    children: types.map((type) => {
      const [width, height] = sizeOf(type);
      const layoutOptions = { "elk.layered.layerUnzipping.layerSplit": String(split) };
      return { id: type.id, width, height, ...(split > 1 && { layoutOptions }) };
    }),
    edges: inside.map(({ from, to }, i) => ({
      ...{ id: String(i), sources: [from.id], targets: [to.id] },
    })),
  });
  const none: ElkNode = { id: "file", width: 0, height: FILE.head };
  const laid = types.length ? await shapely(graph) : none;
  const title = posix.relative(one.folder, file).replace(/^src\//, "");
  const widest = Math.max(
    wide(title, FILE.name, true),
    Math.min(FILE.told, wide(one.notes.get(file) ?? "", FILE.note)),
    ...calls.slice(0, MOST.calls).map(({ name }) => wide(`${name}()`, TYPE.line)),
  );
  const size: Point = [
    Math.ceil(Math.max(laid.width!, widest + FILE.edge * 2)),
    Math.ceil(laid.height! + high + (types.length ? 0 : high ? 0 : 4)),
  ];
  const boxes = (laid.children ?? []).map((node, i): [Type, Box4] => [
    types[i]!,
    [r(node.x!), r(node.y!), node.width!, node.height!],
  ]);
  const lines = ((laid.edges ?? []) as ElkExtendedEdge[]).flatMap((edge, i) => {
    const { from, to, how } = inside[i]!;
    const [section] = edge.sections ?? [];
    if (!section) return [];
    const path = [section.startPoint, ...(section.bendPoints ?? []), section.endPoint];
    return [{ from: from.id, to: to.id, how, path: path.map(({ x, y }): Point => [x, y]) }];
  });
  return { file, size, boxes, lines, calls };
}
