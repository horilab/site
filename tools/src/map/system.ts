// 구조: 어느 기기에서 무엇이 돌고 무엇과 이어지나.
//
// 사람이 적는 것은 레포마다의 docs/architecture.toml과 땅(map/places.toml)이다. 상자의 자리와 선의 길은 여기서 정한다.
// 적은 것이 코드와 맞는지도 여기서 본다: 띄우는 파일(유닛, compose의 서비스, 묶음의 프로세스)이 정말 있나, 도는데 아무도 적지
// 않은 것은 없나. 어긋난 것은 빼고 그리면서 따로 알린다. 하나가 틀려도 나머지는 보인다.

import { existsSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";

import { parse, TomlError } from "smol-toml";

import type { Box4, Link, Place, Point, Program, System } from "../../../web/src/contract/map.ts";
import { SYSTEM } from "../../../web/src/map/logic/sizes.ts";
import { lines } from "./measure.ts";
import { route } from "./route.ts";
import { type Package, type Repo, SKIPPED } from "./source.ts";

/** map/places.toml */
export interface Ground {
  size: Point;
  /** 그리는 레포와 보이는 이름 */
  repos: Record<string, string>;
  place: { id: string; title: string; note: string; box: Box4; rows: string[] }[];
}

/** 레포의 docs/architecture.toml에 적는 것 하나 */
interface Told {
  id: string;
  title: string;
  place: string;
  row: string;
  kind?: Program["kind"];
  note: string;
  about?: string[];
  /** 이루는 꾸러미의 폴더 */
  packages?: string[];
  /** 띄우는 파일: `<자리>`나 `<자리>#<이름>`, 다른 레포의 것은 `<레포>:<자리>` */
  runs?: string[];
  /** 메시지 기록에 남는 이름. 끝의 `*`는 그 뒤가 무엇이든 */
  speaks?: string[];
  links?: Pick<Link, "to" | "kind" | "note">[];
}

export interface Drawn {
  system: System;
  /** 적은 것과 코드가 어긋난 곳 */
  odd: string[];
  /** 메시지 기록의 이름 → Program의 id */
  speaker: (name: string) => string | undefined;
}

/** 한 줄의 상자 사이 [눈금] */
const GAP = 12;
/** 줄 사이에 선이 지나는 자리 */
const LANE = 26;

/** 레포마다 사람이 적는 것 */
const ARCHITECTURE = "docs/architecture.toml";

/** 레포가 적은 것. 글이 깨졌으면 어느 파일의 몇째 줄인지 알린다 */
export function written({ id, folder }: Pick<Repo, "id" | "folder">): object {
  const file = join(folder, ARCHITECTURE);
  if (!existsSync(file)) return {};
  try {
    return parse(readFileSync(file, "utf8"));
  } catch (error) {
    if (!(error instanceof TomlError)) throw error;
    const [what] = error.message.split("\n");
    throw new Error(`${id}/${ARCHITECTURE} ${error.line}째 줄: ${what}`, { cause: error });
  }
}

export const readGround = (file: string) => parse(readFileSync(file, "utf8")) as unknown as Ground;

export function system(ground: Ground, repos: Repo[], packages: Package[]): Drawn {
  const odd: string[] = [];
  const told = repos.flatMap((repo) => {
    const { program = [] } = written(repo) as { program?: Told[] };
    return program.map((one) => ({ ...one, repo }));
  });
  const known = told.filter((one, i) => {
    const place = ground.place.find(({ id }) => id === one.place);
    const same = told.findIndex(({ id }) => id === one.id) !== i;
    if (same) odd.push(`${named(one)}: 같은 이름이 이미 있다 (${one.id})`);
    else if (!place?.rows.includes(one.row))
      odd.push(`${named(one)}: 그런 자리가 없다 (${one.place}의 ${one.row})`);
    return !same && place?.rows.includes(one.row);
  });

  odd.push(...running(repos, known));
  const boxes = seat(ground, known);
  const programs = known.map((one): Program => {
    const own = (one.packages ?? []).flatMap((folder) => {
      const found = packages.find((other) => other.repo === one.repo.id && other.folder === folder);
      if (!found) odd.push(`${named(one)}: 꾸러미가 없다 (${folder})`);
      return found?.id ?? [];
    });
    return {
      ...{ id: one.id, place: one.place, title: one.title, note: one.note },
      ...(one.about?.length && { about: one.about }),
      ...{ kind: one.kind ?? "program", box: boxes.get(one.id)! },
      ...(own.length && { packages: own }),
    };
  });
  const wants = known.flatMap((one) =>
    (one.links ?? []).flatMap(({ to, kind, note }) => {
      if (boxes.has(to)) return { from: one.id, to, kind, note };
      odd.push(`${named(one)}: 잇는 곳이 지도에 없다 (${to})`);
      return [];
    }),
  );
  const paths = route(ground.size, ground.place, boxes, wants);
  const places = ground.place.map(({ id, title, note, box }): Place => ({ id, title, note, box }));
  return {
    system: {
      ...{ size: ground.size, places, programs },
      links: wants.map((want, i) => ({ ...want, path: paths[i]! })),
    },
    odd,
    speaker: (name) =>
      known.find(({ speaks = [] }) =>
        speaks.some((one) =>
          one.endsWith("*") ? name.startsWith(one.slice(0, -1)) : one === name,
        ),
      )?.id,
  };
}

/** 어긋난 것을 알릴 때 부르는 이름 */
const named = ({ title, repo }: Told & { repo: Repo }) => `${repo.title}의 ${title}`;

/** 자리마다 줄을 위아래로 고르게, 한 줄의 상자는 같은 크기로 놓는다 */
function seat(ground: Ground, told: Told[]): Map<string, Box4> {
  const boxes = new Map<string, Box4>();
  const columns: Column[] = [];
  const { head, edge, side, note: size, row: line, card, bar } = SYSTEM;
  for (const { id, title, box, rows } of ground.place) {
    const [x, y, w, h] = box;
    const inner = w - edge * 2;
    const filled = rows
      .map((row) => told.filter((one) => one.place === id && one.row === row))
      .filter((row) => row.length)
      .map((row) => {
        const width = (inner - GAP * (row.length - 1)) / row.length;
        const high = row.map(({ kind, note }) =>
          kind === "bus" ? bar : card + lines(note, size, width - side * 2) * line,
        );
        return { row, width, high: Math.max(...high) };
      });
    const between = filled.length - 1;
    const free = h - head - edge - filled.reduce((sum, { high }) => sum + high, 0);
    if (free < LANE * between)
      throw new Error(
        `${title}의 자리가 모자란다: map/places.toml에서 높이를 ${Math.ceil(LANE * between - free)}만큼 키운다`,
      );
    let top = y + head;
    for (const { row, width, high } of filled) {
      row.forEach((one, i) => {
        boxes.set(one.id, [x + edge + i * (width + GAP), top, width, high].map(Math.round) as Box4);
      });
      top += high + free / Math.max(1, between);
    }
    if (filled.every(({ row }) => row.length === 1))
      columns.push({ ids: filled.map(({ row }) => row[0]!.id), top: y + head, low: y + h - edge });
  }
  straighten(columns, told, boxes);
  return boxes;
}

/** 상자가 한 줄로 선 자리 */
interface Column {
  ids: string[];
  top: number;
  low: number;
}

/** 한 줄로 선 상자를 저마다 이어진 상자의 높이에 맞춘다: 선이 곧아진다. 차례와 사이는 지킨다 */
function straighten(columns: Column[], told: Told[], boxes: Map<string, Box4>): void {
  const partner = (id: string) =>
    told.find((one) => one.id === id)?.links?.find(({ to }) => boxes.has(to))?.to ??
    told.find(({ links }) => links?.some(({ to }) => to === id))?.id;
  // 맞추는 상대도 움직인다: 몇 번 되풀이하면 자리를 잡는다
  for (let round = 0; round < 4; round++)
    for (const { ids, top, low } of columns) {
      const high = ids.map((id) => boxes.get(id)![3]);
      const want = ids.map((id, i) => {
        const [, y, , h] = boxes.get(partner(id) ?? id)!;
        return y + (h - high[i]!) / 2;
      });
      // 앞의 것들이 차지하는 높이를 빼면 "뒤의 것이 앞의 것보다 위에 있지 않다"만 남는다
      const ahead = high.map((_, i) => high.slice(0, i).reduce((sum, h) => sum + h + LANE, 0));
      const last = low - ahead.at(-1)! - high.at(-1)!;
      rising(want.map((y, i) => y - ahead[i]!)).forEach((y, i) => {
        const at = Math.min(last, Math.max(top, y)) + ahead[i]!;
        boxes.get(ids[i]!)![1] = Math.round(at);
      });
    }
}

/** 내려가지 않는 수열 가운데 가장 가까운 것: 거꾸로 된 이웃을 묶어 가운데로 */
function rising(values: number[]): number[] {
  const groups: { sum: number; count: number }[] = [];
  const mean = ({ sum, count }: { sum: number; count: number }) => sum / count;
  for (const value of values) {
    let group = { sum: value, count: 1 };
    while (groups.length && mean(groups.at(-1)!) > mean(group)) {
      const { sum, count } = groups.pop()!;
      group = { sum: group.sum + sum, count: group.count + count };
    }
    groups.push(group);
  }
  return groups.flatMap((group) => Array<number>(group.count).fill(mean(group)));
}

/** 띄우는 파일과 적은 것이 맞나 */
function running(repos: Repo[], told: (Told & { repo: Repo })[]): string[] {
  const odd: string[] = [];
  const found = new Map(repos.map((repo) => [repo.id, whatRuns(repo)]));
  const taken = new Set<string>();
  for (const one of told)
    for (const run of one.runs ?? []) {
      const [, other = one.repo.id, what] = /^(?:(\w+):)?(.+)$/.exec(run)!;
      taken.add(`${other}:${key(what!)}`);
      if (!found.get(other)?.some((one) => one === what))
        odd.push(`${named(one)}: 띄우는 파일이 없다 (${run})`);
    }
  const missing = new Set<string>();
  for (const { id, title } of repos)
    for (const what of found.get(id)!) {
      if (taken.has(`${id}:${key(what)}`) || missing.has(`${id}:${key(what)}`)) continue;
      missing.add(`${id}:${key(what)}`);
      odd.push(`${title}: 도는데 지도에 없다 (${what})`);
    }
  return odd;
}

/** 묶음의 프로세스는 이름이 같으면 같은 것이다: 실물 묶음의 것을 적으면 흉내 묶음의 것도 적은 것이다 */
const key = (what: string) => (what.startsWith("stacks/") ? `stacks#${what.split("#")[1]}` : what);

/** 이 레포가 띄우는 것 모두 */
function whatRuns({ folder, files }: Repo): string[] {
  const text = (file: string) => readFileSync(join(folder, file), "utf8");
  return files.flatMap((file) => {
    if (SKIPPED.test(file)) return [];
    if (/\.(service|timer)(\.in)?$/.test(file)) return [file];
    if (posix.dirname(file) === "stacks" && file.endsWith(".toml")) {
      const { process = [] } = parse(text(file)) as { process?: { name: string }[] };
      return process.map(({ name }) => `${file}#${name}`);
    }
    if (/^compose\.ya?ml$/.test(posix.basename(file)))
      return services(text(file)).map((name) => `${file}#${name}`);
    return [];
  });
}

/** compose 파일의 서비스 이름: `services:` 바로 아래 칸의 열쇠 */
function services(text: string): string[] {
  const names: string[] = [];
  let within = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\S/.test(line) && !line.startsWith("#")) within = line.startsWith("services:");
    const name = within && /^ {2}([\w-]+):/.exec(line)?.[1];
    if (name) names.push(name);
  }
  return names;
}
