// NAS에 올린다. 새 파일을 다 올린 뒤 가리키는 파일 하나만 바꾸므로, 도중에 끊겨도 앞의 판이 그대로 열린다.
//
//     node tools/src/upload.ts web                              화면 (먼저 `corepack pnpm build`)
//     node tools/src/upload.ts bundles <선반> <정지 그림 폴더>     묶음: 정지 그림을 찍고, 올리고, 지금 판을 바꾼다
//
// 묶음은 설계가 바뀌면 follow.ts가 저절로 올린다. 되돌리기는 앞의 것을 다시 올리는 일이다: 화면은 앞 커밋을 만들어 올리고,
// 묶음은 선반에서 새 판을 빼고 올린다.
//
// 올리는 길은 이 PC의 rclone과 SSH 열쇠다 (horibot 0022). 자리는 레포 밖의 파일 ~/horilab-site.env에 둔다:
//     RCLONE=<실행 파일>  RCLONE_CONFIG=<설정>  SITE_NAS=<공유 폴더의 site 자리, 예: nas:horilab/site>

import { execFile } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { promisify } from "node:util";
import { brotliCompressSync, constants, gzipSync, zstdCompressSync } from "node:zlib";

import { readIndex } from "./shelf.ts";
import { stills } from "./stills.ts";

/** 이 PC에만 있는 설정 */
const SETTINGS = join(homedir(), "horilab-site.env");
const DIST = resolve(import.meta.dirname, "../../web/dist");
/** 정문이 미리 눌러 둔 것을 내는 파일 (nas/caddy). 글꼴과 그림은 이미 눌려 있다 */
const PRESSED = new Set([".html", ".js", ".css", ".json", ".svg", ".glb"]);
/** 자리마다 NAS에 남기는 판 */
const KEEP = 10;
/** 이름에 지문이 든 것: 이미 있으면 같은 것이다 */
const ONCE = "--ignore-existing";
/** 이름이 그대로인 것: 견주지 않고 늘 새로 쓴다. NAS의 SFTP로는 크기밖에 견줄 수 없는데, 크기가 같고 속이 다를 수 있다 */
const ALWAYS = "--ignore-times";

/** rclone에 시킨다. 다른 파일로 다 쓴 뒤 이름을 바꾸는 것은 rclone이 한다 */
async function rclone(...args: string[]): Promise<string> {
  const { RCLONE = "rclone", RCLONE_CONFIG } = process.env;
  const flags = RCLONE_CONFIG ? ["--config", RCLONE_CONFIG] : [];
  const { stdout } = await promisify(execFile)(RCLONE, [...args, ...flags], {
    ...{ maxBuffer: 16 << 20, windowsHide: true },
  });
  return stdout;
}

function nas(...path: string[]): string {
  const { SITE_NAS } = process.env;
  if (!SITE_NAS) throw new Error(`올릴 자리(SITE_NAS)가 없다. ${SETTINGS}에 적는다`);
  return [SITE_NAS, ...path].join("/");
}

/** 옆에 눌러 둔 것을 만든다: .br, .zst, .gz */
export function press(folder: string): void {
  for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !PRESSED.has(extname(entry.name))) continue;
    const path = join(entry.parentPath, entry.name);
    const data = readFileSync(path);
    const quality = { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } };
    const level = { params: { [constants.ZSTD_c_compressionLevel]: 19 } };
    writeFileSync(`${path}.br`, brotliCompressSync(data, quality));
    writeFileSync(`${path}.zst`, zstdCompressSync(data, level));
    writeFileSync(`${path}.gz`, gzipSync(data, { level: 9 }));
  }
}

/** 임시 폴더에서 일하고 치운다 */
async function aside(work: (folder: string) => Promise<void>): Promise<void> {
  const folder = mkdtempSync(join(tmpdir(), "site-upload-"));
  try {
    await work(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** 화면: 이름에 지문이 든 것을 먼저 올리고, 그것을 부르는 index.html을 맨 뒤에 바꾼다. 앞의 파일은 지우지 않는다:
 * 열려 있는 화면이 아직 부른다 */
export async function web(dist = DIST): Promise<void> {
  await aside(async (folder) => {
    cpSync(dist, folder, { recursive: true });
    press(folder);
    await rclone("copy", join(folder, "assets"), nas("web", "assets"), ONCE);
    await rclone("copy", folder, nas("web"), ALWAYS, "--exclude", "/assets/**");
  });
}

/** 묶음: 정지 그림과 새 판을 먼저 올리고, 지금 판을 가리키는 index.json을 맨 뒤에 바꾼다. sent의 판은 이미 올라가 있다. 다 올리면
 * 거기에 더한다 */
export async function bundles(
  shelf: string,
  pictures: string,
  sent = new Set<string>(),
): Promise<void> {
  const places = readIndex(shelf)
    .robots.flatMap(({ id, model, guides }) => [
      { place: `${id}/model`, print: model.print, guide: false },
      ...guides.map((guide) => ({
        place: `${id}/${guide.id}`,
        print: guide.now.print,
        guide: true,
      })),
    ])
    .filter(({ place, print }) => !sent.has(`${place}/${print}`));
  for (const { place, print, guide } of places) {
    if (guide) {
      const folder = await stills(shelf, place, join(pictures, place));
      await rclone("copy", folder, nas("stills", place, print), ONCE);
    }
    await aside(async (folder) => {
      cpSync(join(shelf, place, print), folder, { recursive: true });
      press(folder);
      await rclone("copy", folder, nas("bundles", place, print), ONCE);
    });
  }
  await rclone("copyto", join(shelf, "index.json"), nas("bundles", "index.json"), ALWAYS);
  for (const { place, print, guide } of places) {
    sent.add(`${place}/${print}`);
    await prune(nas("bundles", place), print);
    if (guide) await prune(nas("stills", place), print);
  }
}

/** 오래된 판을 치운다. 지금 판은 남긴다 */
async function prune(place: string, now: string): Promise<void> {
  const said = await rclone("lsjson", "--dirs-only", place);
  const found = JSON.parse(said) as { Name: string; ModTime: string }[];
  const old = found
    .filter(({ Name }) => Name !== now)
    .sort((a, b) => Date.parse(b.ModTime) - Date.parse(a.ModTime))
    .slice(KEEP - 1);
  for (const { Name } of old) await rclone("purge", `${place}/${Name}`);
}

/** 레포 밖에 적어 둔 자리들을 읽는다 */
export function settings(): void {
  process.loadEnvFile(SETTINGS);
}

if (import.meta.main) {
  settings();
  const [what, shelf, pictures] = process.argv.slice(2);
  if (what === "web") await web();
  else if (what === "bundles" && shelf && pictures)
    await bundles(resolve(shelf), resolve(pictures));
  else throw new Error("쓰는 법: node tools/src/upload.ts web | bundles <선반> <정지 그림 폴더>");
}
