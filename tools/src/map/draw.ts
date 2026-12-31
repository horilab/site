// 전체 지도 하나를 그린다: 구조, 코드, 흐름 → map.json, code.json (꼴은 server/src/types/map.rs)
//
// follow.ts가 설계 프로그램과 같은 말로 부른다 (look, make: 말의 뜻은 follow.ts). 자리의 이름은 `map` 하나다.
//
//     node tools/src/map/draw.ts look
//     node tools/src/map/draw.ts make map <빈 폴더>
//     node tools/src/map/draw.ts from <빈 폴더> <레포>=<폴더> …     고치는 중인 코드로 그려 본다. 적지 않은 레포는 받아 둔 것이다
//
// 흐름은 실제 판의 기록에서 나온다. 기록이 놓이는 폴더는 ~/horilab-site.env의 SITE_RECORDS다. 기록을 NAS로 옮기고 이 PC에서
// 지웠으면 앞 지도(SITE_HOME)의 흐름을 그대로 쓴다.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";

import type { CodeInside } from "../../../web/src/contract/code.ts";
import type { Flow, Map as Whole, Package as Shown } from "../../../web/src/contract/map.ts";
import { nowIn } from "../shelf.ts";
import { SETTINGS } from "../upload.ts";
import { draw, MOST } from "./diagram.ts";
import { flow, type FlowTold, type Known, newest, readBeats } from "./flow.ts";
import { overview } from "./overview.ts";
import { type CodePackage, readPackage, relate } from "./relate.ts";
import { git, pageOf, pull } from "./repos.ts";
import { packagesOf, readRepo, type Repo } from "./source.ts";
import { type Drawn, type Ground, readGround, system, written } from "./system.ts";
import { Reader } from "./types.ts";

/** server/src/types/map.rs의 MAP_FORMAT */
const FORMAT = 1;
const ROOT = resolve(import.meta.dirname, "../../..");
const GROUND = join(ROOT, "map", "places.toml");
const PLACE = "map";

/** 그릴 때 보는 것 */
export interface Given {
  ground: Ground;
  /** 레포마다의 폴더 */
  folders: ReadonlyMap<string, string>;
  /** 실제 판의 기록이 놓이는 폴더 */
  records: string;
  /** 앞 지도의 흐름. 그런 판의 기록이 없으면 이것을 그대로 쓴다 */
  before: Flow[];
}

/** 레포 하나가 적은 흐름들 */
interface Told {
  repo: Repo;
  flows: FlowTold[];
  known: Known;
}

function flowsOf(repo: Repo): Told {
  const { flow = [], messages } = written(repo) as {
    flow?: FlowTold[];
    messages?: Partial<Known>;
  };
  return { repo, flows: flow, known: { steps: {}, sums: [], ...messages } };
}

/** 지문에 넣을 흐름. 적은 글이 깨졌어도 지문은 답한다: 까닭은 그릴 때 알린다 */
function flowsIn(repo: Pick<Repo, "id" | "folder">): FlowTold[] {
  try {
    return flowsOf(repo as Repo).flows;
  } catch {
    return [];
  }
}

/** 무엇이 바뀌면 다시 그리나: 레포의 커밋, 흐름을 뽑을 기록, 그리는 코드 */
export async function look({ folders, records }: Given): Promise<string> {
  const hash = createHash("sha256");
  for (const [id, folder] of folders) {
    hash.update(`${id} ${await git(folder, "rev-parse", "HEAD")}\n`);
    for (const { record } of flowsIn({ id, folder }))
      hash.update(`${record} ${newest(records, record) ?? ""}\n`);
  }
  for (const file of [
    GROUND,
    ...readdirSync(import.meta.dirname).map((name) => join(import.meta.dirname, name)),
  ])
    hash.update(readFileSync(file));
  return hash.digest("hex").slice(0, 16);
}

/** 그려서 폴더에 쓴다. 적은 것과 코드가 어긋난 곳을 준다 */
export async function make(given: Given, out: string): Promise<string[]> {
  const { ground, folders } = given;
  const repos = Object.entries(ground.repos)
    .map(([id, title]) => readRepo(id, title, folders.get(id)!))
    .map((repo) => ({ repo, packages: packagesOf(repo) }));
  const all = repos.flatMap(({ packages }) => packages);
  const reader = await Reader.open();
  const packages = repos.flatMap(({ repo, packages }) =>
    packages.map((one) => readPackage(reader, repo.folder, one, all)),
  );
  const relations = relate(packages);
  const inside = await Promise.all(packages.map((one) => draw(one, relations)));
  const sizes = new Map(inside.map(({ id, size }) => [id, size]));

  const { boxes, ...code } = await overview(packages, sizes);
  const drawn = system(
    ground,
    repos.map(({ repo }) => repo),
    all,
  );
  const flows = await flowsFrom(
    repos.map(({ repo }) => repo),
    packages,
    drawn,
    given,
  );
  const map: Whole = {
    format: FORMAT,
    made_at: latest([...repos.map(({ repo }) => repo.at), ...flows.map(({ at }) => at)]),
    repos: repos.map(({ repo: { id, title, commit, at } }) => ({
      ...{ id, title, commit, page: pageOf(id, commit), at },
    })),
    system: drawn.system,
    code: { ...code, packages: packages.map((one): Shown => shown(one, boxes.get(one.id)!)) },
    flows,
    ...(drawn.odd.length && { odd: drawn.odd }),
  };
  const insides: CodeInside = {
    ...{ format: FORMAT, most: MOST },
    packages: inside.map(({ id, files, types, lines }) => ({ id, files, types, lines })),
  };
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "map.json"), JSON.stringify(map));
  writeFileSync(join(out, "code.json"), JSON.stringify(insides));
  return drawn.odd;
}

const latest = (times: string[]) => times.reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a));

function shown(
  { id, repo, title, note, language, folder, uses, types }: CodePackage,
  { at, view, scale }: { at: Shown["box"]; view: Shown["box"]; scale: number },
): Shown {
  return {
    ...{ id, repo, title, note, language, folder, box: at, view, scale },
    ...(uses.length && { uses }),
    ...(types.length && { types: types.map((type) => type.id) }),
  };
}

async function flowsFrom(
  repos: Repo[],
  packages: CodePackage[],
  drawn: Drawn,
  { records, before }: Given,
): Promise<Flow[]> {
  const found: Flow[] = [];
  const asked = schemaNotes(repos);
  for (const { repo, flows, known } of repos.map(flowsOf)) {
    const own = packages.filter((one) => one.repo === repo.id).flatMap(({ types }) => types);
    const noteOf = (name: string) =>
      brief(asked.get(name) ?? own.find((type) => type.name === name && type.note)?.note ?? "");
    for (const told of flows) {
      const folder = newest(records, told.record);
      const beats = folder ? await readBeats(folder, known) : [];
      const drawnNow = folder && flow(told, folder, beats, drawn.speaker, noteOf);
      const kept = drawnNow || before.find(({ id }) => id === told.id);
      const named = `${repo.title}의 흐름 "${told.title}"`;
      const strange = kept?.lanes.filter(
        (id) => !drawn.system.programs.some((one) => one.id === id),
      );
      if (!kept) drawn.odd.push(`${named}: 뽑을 판의 기록이 없다 (${told.record})`);
      else if (strange?.length)
        drawn.odd.push(`${named}: 지도에 없는 이름이 있다 (${strange.join(", ")})`);
      else found.push(kept);
    }
  }
  return found;
}

/** 메시지마다의 설명은 정의 파일(schema/*.json)에 이미 있다: type이 정해진 꼴의 description */
function schemaNotes(repos: Repo[]): Map<string, string> {
  const notes = new Map<string, string>();
  const walk = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    const { properties, description } = node as {
      properties?: Record<string, { const?: unknown }>;
      description?: string;
    };
    const name = properties?.type?.const ?? properties?.kind?.const;
    if (typeof name === "string" && description && !notes.has(name)) notes.set(name, description);
    Object.values(node).forEach(walk);
  };
  for (const { folder, files } of repos)
    for (const file of files.filter((name) => /^schema\/[^/]+\.json$/.test(name)))
      walk(JSON.parse(readFileSync(join(folder, file), "utf8")));
  return notes;
}

/** 첫 문장만, 문서와 주소를 가리키는 괄호는 빼고 */
const brief = (text: string) =>
  text
    .replaceAll(/\s+/g, " ")
    .replaceAll(/\s*\([^()]*(\d{4}|request|control|frames|\/)[^()]*\)/g, "")
    .replace(/(다|기|것)[.:]( .*)?$/, "$1")
    .trim();

/** 이 PC에서 그릴 때 보는 것. own은 받지 않고 그대로 쓸 폴더다 */
async function given(own: [string, string][] = []): Promise<Given> {
  const { SITE_RECORDS = "", SITE_HOME } = process.env;
  const ground = readGround(GROUND);
  const ids = Object.keys(ground.repos).filter((id) => !own.some(([name]) => name === id));
  const last = SITE_HOME && nowIn(join(SITE_HOME, "bundles"), PLACE);
  return {
    ground,
    folders: new Map([...(ids.length ? await pull(ids) : []), ...own]),
    records: SITE_RECORDS,
    before: last ? (JSON.parse(readFileSync(join(last, "map.json"), "utf8")) as Whole).flows : [],
  };
}

async function main([what, first, second, ...rest]: string[]): Promise<void> {
  if (what === "look") {
    console.log(JSON.stringify([{ name: PLACE, print: await look(await given()) }]));
  } else if (what === "make" && first === PLACE && second) {
    const seen = await given();
    const print = await look(seen);
    const notes = await make(seen, join(second, "bundle"));
    writeFileSync(join(second, "made.json"), JSON.stringify({ print, notes }));
  } else if (what === "from" && first) {
    const own = [second, ...rest].flatMap((one) =>
      one ? [one.split("=") as [string, string]] : [],
    );
    for (const line of await make(await given(own), first)) console.log(line);
  } else {
    throw new Error(
      `쓰는 법: node ${basename(import.meta.filename)} look | make map <폴더> | from <폴더> <레포>=<폴더> …`,
    );
  }
}

if (import.meta.main) {
  if (existsSync(SETTINGS)) process.loadEnvFile(SETTINGS);
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    // 까닭은 표준 오류의 마지막 줄에 적는다 (follow.ts). Node는 던진 오류 뒤에 부른 자리와 판 번호를 더 적는다
    console.error(error);
    console.error(String(error).replace(/^Error: /, ""));
    process.exitCode = 1;
  }
}
