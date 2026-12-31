// 레포 하나에서 지도에 쓸 것을 읽는다: 어느 커밋인가, 어떤 파일이 있나, 꾸러미가 무엇인가.
//
// 꾸러미의 이름과 설명과 의존은 저마다의 설정 파일(Cargo.toml, pyproject.toml, package.json)에 이미 있다. 어느 꾸러미에도
// 들지 않은 코드는 맨 위 폴더로 묶어, 지도에서 말없이 빠지는 코드가 없다.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, posix } from "node:path";

import { parse } from "smol-toml";

export type Language = "rust" | "python" | "typescript";

export interface Repo {
  id: string;
  title: string;
  /** 받아 둔 폴더 */
  folder: string;
  commit: string;
  /** 그 커밋의 때 (RFC 3339) */
  at: string;
  /** git이 아는 파일, 레포에서 본 자리로 */
  files: string[];
}

export interface Package {
  /** `<레포>/<폴더를 이은 이름>` (예: `horibot/crates-controller`) */
  id: string;
  repo: string;
  /** 짧은 이름 (예: `controller`) */
  title: string;
  note: string;
  language: Language;
  /** 레포에서 본 폴더 */
  folder: string;
  /** 설정 파일에 적힌 이름 (예: `horibot-controller`) */
  name: string;
  /** 설정 파일에 적힌 의존 */
  needs: string[];
  /** 코드 파일 (시험은 빼고) */
  files: string[];
}

const CODE: Record<string, Language> = {
  ".rs": "rust",
  ".py": "python",
  ".ts": "typescript",
  ".tsx": "typescript",
};
/** 도는 것이 아닌 것 */
export const SKIPPED =
  /(^|\/)(tests?|e2e|examples|benches|fixtures|rehearse|rnd|docs)\/|\.(test|config|d)\.[cm]?tsx?$/;

const git = (folder: string, ...args: string[]) =>
  execFileSync("git", ["-C", folder, ...args], { maxBuffer: 64 << 20, windowsHide: true })
    .toString()
    .trim();

export function readRepo(id: string, title: string, folder: string): Repo {
  const [commit = "", at = ""] = git(folder, "log", "-1", "--format=%h%n%cI").split("\n");
  return { id, title, folder, commit, at, files: git(folder, "ls-files", "-z").split("\0") };
}

export const languageOf = (file: string): Language | undefined => CODE[posix.extname(file)];

/** 레포의 꾸러미들. 코드가 없는 것은 뺀다 */
export function packagesOf(repo: Repo): Package[] {
  const found = repo.files.flatMap((file) => read(repo, file) ?? []);
  // 파일은 가장 깊은 꾸러미의 것이다
  found.sort((a, b) => b.folder.length - a.folder.length);
  for (const file of repo.files) {
    const language = languageOf(file);
    if (!language || SKIPPED.test(file)) continue;
    const home = found.find(
      (one) =>
        one.language === language && (one.folder === "" || file.startsWith(`${one.folder}/`)),
    );
    if (home) home.files.push(file);
    else found.push(loose(repo, file, language));
  }
  for (const one of found) if (one.folder === "") one.title = topOf(one.files) ?? repo.id;
  return found.filter(({ files }) => files.length).sort((a, b) => (a.id < b.id ? -1 : 1));
}

/** 맨 위 폴더가 하나뿐이면 그 이름 */
function topOf(files: string[]): string | null {
  const tops = new Set(files.map((file) => file.split("/")[0]!));
  return tops.size === 1 && files[0]!.includes("/") ? [...tops][0]! : null;
}

/** 설정 파일 하나를 읽는다. 꾸러미가 아니면 null이다 */
function read(repo: Repo, file: string): Package | null {
  const folder = posix.dirname(file) === "." ? "" : posix.dirname(file);
  const text = () => readFileSync(join(repo.folder, file), "utf8");
  const make = (language: Language, told: Told): Package | null =>
    told.name
      ? {
          ...{ id: idOf(repo, folder, told.name), repo: repo.id, language, folder, files: [] },
          ...{ title: short(repo.id, told.name), name: told.name },
          ...{ note: plain(told.description ?? ""), needs: told.needs },
        }
      : null;
  switch (posix.basename(file)) {
    case "Cargo.toml": {
      const { package: one, dependencies = {} } = parse(text()) as unknown as Cargo;
      return one ? make("rust", { ...one, needs: Object.keys(dependencies) }) : null;
    }
    case "pyproject.toml": {
      const { project } = parse(text()) as unknown as Pyproject;
      const needs = (project?.dependencies ?? []).map((need) => /^[\w.-]+/.exec(need)?.[0] ?? "");
      return project ? make("python", { ...project, needs }) : null;
    }
    case "package.json": {
      const one = JSON.parse(text()) as Npm;
      return make("typescript", { ...one, needs: Object.keys(one.dependencies ?? {}) });
    }
    default:
      return null;
  }
}

interface Told {
  name?: string;
  description?: string;
  needs: string[];
}
interface Cargo {
  package?: { name: string; description?: string };
  dependencies?: Record<string, unknown>;
}
interface Pyproject {
  project?: { name: string; description?: string; dependencies?: string[] };
}
interface Npm {
  name?: string;
  description?: string;
  dependencies?: Record<string, string>;
}

/** 어느 꾸러미에도 들지 않은 파일의 자리: 맨 위 폴더 */
function loose(repo: Repo, file: string, language: Language): Package {
  const folder = file.includes("/") ? file.slice(0, file.indexOf("/")) : "";
  return {
    ...{ id: `${idOf(repo, folder, "root")}-${language}`, repo: repo.id, language, folder },
    ...{ title: folder || repo.id, name: "", note: "", needs: [], files: [file] },
  };
}

/** 설정 파일의 이름에서 레포 이름을 뗀 것 (`horibot-controller` → `controller`, `@jenga/web` → `web`) */
const short = (repo: string, name: string) => {
  const plain = name.replace(/^@/, "").replace("/", "-");
  return plain.startsWith(`${repo}-`) ? plain.slice(repo.length + 1) : plain;
};

const idOf = (repo: Repo, folder: string, name: string) =>
  `${repo.id}/${(folder || name).replace(/^@/, "").replaceAll(/[/.]/g, "-")}`;

/** 설명에서 문서의 자리를 가리키는 괄호를 뺀다: 읽는 이에게는 뜻만 필요하다 */
const plain = (text: string) =>
  text
    .replaceAll(/\s*\([^()]*docs\/decisions[^()]*\)/g, "")
    .replaceAll(/\s*\(\d{4}[^()]*\)/g, "")
    .trim();
