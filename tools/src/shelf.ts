// 묶음의 선반(bundles/)에 판을 놓는다. 검사와 지문과 표는 `site` 명령(server/)이 한다.
//
//     <선반>/index.json                          지금 판을 가리키는 표
//     <선반>/<로봇>/<model이나 가이드>/<지문>/      판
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

/** 이 자리의 지금 판 폴더. 아직 없으면 null이다. place는 `<로봇>/<model이나 가이드>` */
export function nowIn(shelf: string, place: string): string | null {
  if (!existsSync(join(shelf, "index.json"))) return null;
  const [id, name] = place.split("/");
  const robot = readIndex(shelf).robots.find((one) => one.id === id);
  const edition =
    name === "model" ? robot?.model : robot?.guides.find((guide) => guide.id === name)?.now;
  return edition ? join(shelf, place, edition.print) : null;
}

/** 두 판이 같은가. 설계가 바뀐 때만 다른 것은 같은 판이다: 형상에 닿지 않는 고침(주석, 만드는 코드)에 새 판을 내지 않는다 */
export function same(one: string, other: string): boolean {
  const names = readdirSync(one).sort();
  if (names.join() !== readdirSync(other).sort().join()) return false;
  const plain = (folder: string, name: string) => {
    const data = readFileSync(join(folder, name));
    if (!name.endsWith(".json")) return data;
    const told = JSON.parse(data.toString()) as Record<string, unknown>;
    return Buffer.from(JSON.stringify({ ...told, made_at: null }));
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
  const file = ["guide.json", "model.json"].map((name) => join(folder, name)).find(existsSync);
  const { made_at } = JSON.parse(readFileSync(file!, "utf8")) as { made_at: string };
  return Date.parse(made_at);
}
