// 그릴 레포를 이 PC에 받아 둔다. 고치는 중인 폴더가 아니라 올린(push) 코드를 그린다.
//
//     %LOCALAPPDATA%/horilab/repos/<레포>     마지막 커밋만 (고치지 않는다)

import { execFile } from "node:child_process";
import { existsSync, mkdirSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

export const OWN = join(process.env.LOCALAPPDATA ?? homedir(), "horilab");
const FOLDER = join(OWN, "repos");
const GITHUB = "https://github.com/horilab";
/** GitHub을 이보다 자주 보지 않는다 [ms] */
const EVERY = 5 * 60_000;

/** 물어보는 창을 띄우지 않는다: 화면이 없는 곳에서 돈다 */
const QUIET = { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" };

export async function git(folder: string, ...args: string[]): Promise<string> {
  const { stdout } = await promisify(execFile)("git", ["-C", folder, ...args], {
    ...{ windowsHide: true, env: QUIET, maxBuffer: 64 << 20, timeout: 5 * 60_000 },
  });
  return stdout.trim();
}

/** 마지막으로 본 뒤 충분히 지났으면 본 것으로 적고 true. what마다 따로 센다 */
export function due(what: string): boolean {
  mkdirSync(OWN, { recursive: true });
  const mark = join(OWN, `${what}.seen`);
  if (existsSync(mark) && Date.now() - statSync(mark).mtimeMs < EVERY) return false;
  if (existsSync(mark)) utimesSync(mark, new Date(), new Date());
  else writeFileSync(mark, "");
  return true;
}

/** 이 커밋의 코드를 볼 수 있는 주소 */
export const pageOf = (id: string, commit: string) => `${GITHUB}/${id}/blob/${commit}`;

/** 레포마다의 폴더. 볼 때가 됐으면 새 커밋을 받는다. 못 받으면 가진 것으로 그린다 */
export async function pull(ids: string[]): Promise<Map<string, string>> {
  mkdirSync(FOLDER, { recursive: true });
  const look = due("repos");
  const folders = ids.map((id) => [id, join(FOLDER, id)] as const);
  await Promise.all(
    folders.map(async ([id, folder]) => {
      if (!existsSync(join(folder, ".git"))) {
        const from = `${GITHUB}/${id}.git`;
        await git(FOLDER, "clone", "--quiet", "--depth", "1", "--branch", "main", from, id);
      } else if (look) {
        try {
          await git(folder, "fetch", "--quiet", "--depth", "1", "origin", "main");
          await git(folder, "reset", "--quiet", "--hard", "FETCH_HEAD");
        } catch (error) {
          console.error(`${id}를 새로 받지 못했다: ${String(error)}`);
        }
      }
    }),
  );
  return new Map(folders);
}
