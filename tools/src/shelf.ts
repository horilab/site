// 묶음의 선반(bundles/)에 판을 놓는다. 검사와 지문과 표는 `site` 명령(server/)이 한다.
//
//     <선반>/index.json                          지금 판을 가리키는 표
//     <선반>/<로봇>/<model이나 가이드>/<지문>/      판
//     <선반>/map/<지문>/                         전체 지도의 판
//
// 지금 판은 설계가 가장 나중에 바뀐 것이다 (server/src/bundle/shelf.rs). 옮기고 치우는 일은 옆(<선반>.new)에서 하고 이름만
// 바꾸므로, 도중에 PC가 꺼져도 반만 놓인 판이 없다.

import { execFile } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";

import type { Index } from "../../web/src/contract/index.ts";

const ROOT = resolve(import.meta.dirname, "../..");
/** 자리마다 남기는 판 */
const KEEP = 10;

/** `site` 명령을 부른다. 막히면 까닭을 던진다 */
export async function site(...args: string[]): Promise<string> {
  try {
    const command = ["run", "-q", "--bin", "site", "--", ...args];
    const { stdout } = await promisify(execFile)("cargo", command, {
      ...{ cwd: ROOT, maxBuffer: 16 << 20, windowsHide: true },
    });
    return stdout.trim();
  } catch (error) {
    const { stderr } = error as { stderr?: string };
    throw new Error(stderr?.trim() || String(error), { cause: error });
  }
}

export const readIndex = (shelf: string) =>
  JSON.parse(readFileSync(join(shelf, "index.json"), "utf8")) as Index;

/** 표를 옆에 다 쓴 뒤 바꿔 끼운다. 그대로면 건드리지 않는다 */
export function writeIndex(shelf: string, index: Index): void {
  const path = join(shelf, "index.json");
  const text = `${JSON.stringify(index, null, 2)}\n`;
  if (existsSync(path) && readFileSync(path, "utf8") === text) return;
  writeFileSync(`${path}.new`, text);
  renameSync(`${path}.new`, path);
}

/** 자리의 이름은 `<로봇>/model`, `<로봇>/<가이드>`, `map`이다 */
export type Kind = "model" | "guide" | "map";
export const kindOf = (place: string): Kind =>
  place === "map" ? "map" : place.endsWith("/model") ? "model" : "guide";

/** 자리마다의 지금 판의 지문 */
export const editions = ({ robots, map }: Index): { place: string; print: string }[] => [
  ...robots.flatMap(({ id, model, guides }) => [
    { place: `${id}/model`, print: model.print },
    ...guides.map((guide) => ({ place: `${id}/${guide.id}`, print: guide.now.print })),
  ]),
  ...(map ? [{ place: "map", print: map.now.print }] : []),
];

/** 이 자리의 지금 판 폴더. 아직 없으면 null이다 */
export function nowIn(shelf: string, place: string): string | null {
  if (!existsSync(join(shelf, "index.json"))) return null;
  const now = editions(readIndex(shelf)).find((one) => one.place === place);
  return now ? join(shelf, place, now.print) : null;
}

/** 두 판이 같은가. 바뀐 때(지도면 본 커밋도)만 다른 것은 같은 판이다: 보이는 것에 닿지 않는 고침에 새 판을 내지 않는다 */
export function same(one: string, other: string): boolean {
  const names = readdirSync(one).sort();
  if (names.join() !== readdirSync(other).sort().join()) return false;
  const plain = (folder: string, name: string) => {
    const data = readFileSync(join(folder, name));
    if (!name.endsWith(".json")) return data;
    const told = JSON.parse(data.toString()) as Record<string, unknown>;
    return Buffer.from(JSON.stringify({ ...told, made_at: null, repos: null }));
  };
  return names.every((name) => plain(one, name).equals(plain(other, name)));
}

/** 판을 선반에 놓아 지금 판이 되게 한다. 설계가 바뀐 때가 이것과 같거나 나중인 판은 치운다: 고침을 되돌리면 앞의 설계가 지금 것이다 */
export function put(shelf: string, place: string, folder: string, print: string): void {
  const home = join(shelf, place);
  mkdirSync(home, { recursive: true });
  const time = madeAt(folder);
  const others = readdirSync(home)
    .filter((name) => name !== print)
    .map((name) => ({ name, time: madeAt(join(home, name)) }))
    .sort((a, b) => b.time - a.time);
  const late = others.filter((one) => one.time >= time);
  const old = others.filter((one) => one.time < time).slice(KEEP - 1);
  for (const { name } of [...late, ...old]) drop(shelf, join(home, name));
  if (existsSync(join(home, print))) return;
  const fresh = aside(shelf);
  cpSync(folder, fresh, { recursive: true });
  renameSync(fresh, join(home, print));
}

function drop(shelf: string, folder: string): void {
  const gone = aside(shelf);
  renameSync(folder, gone);
  rmSync(gone, { recursive: true, force: true });
}

/** 선반 옆의 빈 자리 하나 */
function aside(shelf: string): string {
  const folder = join(`${shelf}.new`, String(process.hrtime.bigint()));
  mkdirSync(dirname(folder), { recursive: true });
  return folder;
}

/** 이 판의 설계가 바뀐 때 [ms] */
function madeAt(folder: string): number {
  const file = ["guide.json", "model.json", "map.json"]
    .map((name) => join(folder, name))
    .find(existsSync);
  const { made_at } = JSON.parse(readFileSync(file!, "utf8")) as { made_at: string };
  return Date.parse(made_at);
}
