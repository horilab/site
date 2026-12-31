// 설명 칸에 적을 것: 고른 것이 무엇이고, 무엇으로 되어 있고, 무엇과 이어지나

import type { CodeInside, CodeType, How } from "../../contract/code";
import type { Code, Flow, Map as Whole, Package, Program, Repo, System } from "../../contract/map";
import type { Box } from "./camera";
import type { Spot } from "./spot";

export interface Fact {
  text: string;
  /** 옆이나 아래의 작은 글 */
  note?: string;
  /** 이쪽에서 거는 것(out)인가 저쪽에서 걸어 오는 것(in)인가 */
  way?: "out" | "in";
  /** 누르면 가는 자리 */
  to?: Spot;
  /** 자리는 그대로 두고 이 상자만 보러 간다 */
  look?: Box;
}

export interface Facts {
  /** 어디에 든 것인가, 바깥 것부터 */
  within: Fact[];
  title: string;
  note: string;
  about: string[];
  lists: { title: string; facts: Fact[] }[];
  /** 코드가 있는 자리 */
  source?: { text: string; href: string };
}

/** 고른 것이 없거나 그런 것이 없으면 null이다. inside는 꾸러미 속을 다 받기 전이면 null이다 */
export function factsOf(map: Whole, inside: CodeInside | null, spot: Spot): Facts | null {
  if (spot.view === "system") {
    const program = map.system.programs.find(({ id }) => id === spot.program);
    return program ? ofProgram(map, program) : null;
  }
  if (spot.view === "flow") {
    const flow = map.flows.find(({ id }) => id === spot.flow);
    return flow ? ofFlow(map.system, flow) : null;
  }
  const found = map.code.packages.find(({ id }) => id === spot.package);
  if (!found) return null;
  const types = inside?.packages.find(({ id }) => id === found.id)?.types;
  const type = types?.find(({ id }) => id === spot.type);
  return type ? ofType(map, inside!, found, type) : ofPackage(map, inside, found);
}

const some = (title: string, facts: Fact[]) => (facts.length ? [{ title, facts }] : []);

const toProgram = (program: string): Spot => ({ view: "system", program });
const toPackage = (id: string): Spot => ({ view: "code", package: id, type: null });
const toFlow = (flow: string): Spot => ({ view: "flow", flow });

function ofProgram({ system, code, flows }: Whole, one: Program): Facts {
  const { places, links } = system;
  const titled = titlesOf(system);
  const place = places.find(({ id }) => id === one.place)!;
  return {
    within: [{ text: place.title, look: place.box }],
    ...{ title: one.title, note: one.note, about: one.about ?? [] },
    lists: [
      ...some(
        "이어지는 것",
        links.flatMap(({ from, to, note }): Fact[] => {
          if (from === one.id) return [{ text: titled(to), note, way: "out", to: toProgram(to) }];
          if (to === one.id) return [{ text: titled(from), note, way: "in", to: toProgram(from) }];
          return [];
        }),
      ),
      ...some(
        "이루는 코드",
        (one.packages ?? []).map((id) => packageFact(code, id)),
      ),
      ...some(
        "나오는 흐름",
        flows
          .filter(({ lanes }) => lanes.includes(one.id))
          .map(({ id, title }) => ({ text: title, to: toFlow(id) })),
      ),
    ],
  };
}

const titlesOf =
  ({ programs }: System) =>
  (id: string) =>
    programs.find((one) => one.id === id)!.title;

function packageFact({ packages }: Code, id: string): Fact {
  const { title, note, repo } = packages.find((one) => one.id === id)!;
  return { text: `${repo} ${title}`, note, to: toPackage(id) };
}

function ofPackage({ repos, system, code }: Whole, inside: CodeInside | null, one: Package): Facts {
  const { id, title, note, folder, language, types = [], uses = [], view, scale } = one;
  const files = inside?.packages.find((other) => other.id === id)?.files ?? [];
  const users = code.packages.filter((other) => other.uses?.includes(id));
  return {
    within: [repoFact(code, repos, one.repo)],
    ...{ title, note, about: [] },
    source: {
      text: [LANGUAGES[language], folder, types.length && `타입 ${types.length}`]
        .filter(Boolean)
        .join(" · "),
      href: pageOf(repos, one.repo, folder),
    },
    lists: [
      ...some(
        "이것으로 도는 것",
        system.programs
          .filter(({ packages }) => packages?.includes(id))
          .map((program) => ({
            text: program.title,
            note: program.note,
            to: toProgram(program.id),
          })),
      ),
      ...some(
        "가져다 쓰는 것",
        uses.map((other) => packageFact(code, other)),
      ),
      ...some(
        "이것을 쓰는 것",
        users.map((other) => packageFact(code, other.id)),
      ),
      ...some(
        "파일",
        files.map(({ path, note, box }) => ({
          text: within(folder, path),
          note,
          look: placed(box, view, scale),
        })),
      ),
    ],
  };
}

const LANGUAGES = { rust: "Rust", python: "Python", typescript: "TypeScript" };

function repoFact({ areas }: Code, repos: Repo[], id: string): Fact {
  const area = areas.find(({ repo }) => repo === id);
  return { text: repos.find((repo) => repo.id === id)?.title ?? id, look: area?.box };
}

const pageOf = (repos: Repo[], id: string, path: string) =>
  `${repos.find((repo) => repo.id === id)?.page}/${path}`;

/** 꾸러미 속의 상자가 지도에서 서는 자리 */
export const placed = ([x, y, w, h]: Box, [left, top]: Box, scale: number): Box => [
  left! + x! * scale,
  top! + y! * scale,
  w! * scale,
  h! * scale,
];

/** 꾸러미의 폴더에서 본 파일의 이름 */
export const within = (folder: string, path: string) =>
  (folder && path.startsWith(`${folder}/`) ? path.slice(folder.length + 1) : path).replace(
    /^src\//,
    "",
  );

const HOW: Record<How, string> = { is: "이것의 한 가지", has: "속에 갖는다", uses: "쓴다" };

function ofType({ repos, code }: Whole, inside: CodeInside, home: Package, type: CodeType): Facts {
  const { name, note, kind, file, line, fields = [], methods = [] } = type;
  const { path } = inside.packages.find(({ id }) => id === home.id)!.files[file]!;
  const typeFact = (from: string, id: string, how: How, way: Fact["way"]): Fact => {
    const where = code.packages.find((one) => one.id === from)!;
    const far = from === home.id ? "" : ` · ${where.repo} ${where.title}`;
    return {
      text: id,
      note: `${HOW[how]}${far}`,
      way,
      to: { view: "code", package: from, type: id },
    };
  };
  return {
    within: [repoFact(code, repos, home.repo), { text: home.title, to: toPackage(home.id) }],
    ...{ title: name, note, about: [] },
    source: {
      text: `${kind} · ${within(home.folder, path)}:${line}`,
      href: `${pageOf(repos, home.repo, path)}#L${line}`,
    },
    lists: [
      ...some(
        "갖는 것",
        fields.map((one) => ({ text: one.name || one.type, note: one.name && one.type })),
      ),
      ...some(
        "하는 일",
        methods.map((one) => ({ text: `${one.name}()`, note: one.type })),
      ),
      ...some(
        "이어지는 타입",
        linksOf(type).map(({ package: from, to, how }) => typeFact(from, to, how, "out")),
      ),
      ...some(
        "이것을 쓰는 타입",
        usersOf(inside, home.id, type.id).map((one) =>
          typeFact(one.package, one.id, one.how, "in"),
        ),
      ),
    ],
  };
}

/** 같은 타입으로 가는 것은 가장 굳은 관계 하나만 */
const STRENGTH: How[] = ["is", "has", "uses"];

export function linksOf({ links = [] }: CodeType) {
  const found = new Map<string, (typeof links)[number]>();
  for (const link of links) {
    const key = `${link.package}/${link.to}`;
    const before = found.get(key);
    if (!before || STRENGTH.indexOf(link.how) < STRENGTH.indexOf(before.how)) found.set(key, link);
  }
  return [...found.values()];
}

/** 이 타입을 가리키는 타입들 */
export function usersOf({ packages }: CodeInside, home: string, id: string) {
  return packages.flatMap((one) =>
    one.types.flatMap((type) => {
      if (one.id === home && type.id === id) return [];
      const link = linksOf(type).find((link) => link.package === home && link.to === id);
      return link ? [{ package: one.id, id: type.id, how: link.how }] : [];
    }),
  );
}

function ofFlow(system: System, { title, note, lanes, at, seconds }: Flow): Facts {
  return {
    within: [],
    ...{ title, note },
    about: [
      `${whenOf(at)}에 실제로 오간 메시지입니다. 처음부터 끝까지 ${lasting(seconds)} 걸렸습니다.`,
    ],
    lists: some(
      "말을 주고받는 것",
      lanes.map((id) => ({ text: titlesOf(system)(id), to: toProgram(id) })),
    ),
  };
}

/** 2026년 12월 13일 03:25 */
export function whenOf(at: string): string {
  const when = new Date(at);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${when.getFullYear()}년 ${when.getMonth() + 1}월 ${when.getDate()}일 ${two(when.getHours())}:${two(when.getMinutes())}`;
}

/** 0.03초, 3.2초, 45초, 3분 29초 */
export function lasting(seconds: number): string {
  if (seconds < 0.095) return `${seconds.toFixed(2)}초`;
  if (seconds < 9.95) return `${seconds.toFixed(1)}초`;
  if (seconds < 59.5) return `${Math.round(seconds)}초`;
  const all = Math.round(seconds);
  return `${Math.floor(all / 60)}분${all % 60 ? ` ${all % 60}초` : ""}`;
}
