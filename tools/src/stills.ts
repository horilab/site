// 단계마다 정지 그림 한 장을 찍는다. Claude가 폰 사진과 견주는 "맞게 된 모습"이다.
//
//     node tools/src/stills.ts <선반> <로봇>/<가이드> <나갈 폴더>      지금 판을 <나갈 폴더>/<지문>/<단계>.webp로
//
// 화면이 그리는 것을 그대로 찍는다: 글과 부품과 3D가 사용자가 보는 것과 같다. 이미 찍은 판이면 아무것도 하지 않는다.

import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import type { Index } from "../../web/src/contract/index.ts";
import { Chrome, type Page } from "./chrome.ts";
import { DRAWN, openSite } from "./site.ts";

/** 창 없는 크롬을 이만큼 나란히 띄운다. 쪽을 한 크롬에 여럿 두면 뒤에 있는 쪽이 멈춘다 */
const SIDE_BY_SIDE = 3;
const WINDOW = { width: 1280, height: 800 };
/** 머리와 단추를 뺀 자리 */
const CLIP = { x: 0, y: 84, width: 1280, height: 600 };
const QUALITY = 82;

/** 찍은 판의 폴더를 준다 */
export async function stills(shelf: string, guide: string, out: string): Promise<string> {
  const index = JSON.parse(readFileSync(join(shelf, "index.json"), "utf8")) as Index;
  const [robot, id] = guide.split("/");
  const found = index.robots.find((one) => one.id === robot)?.guides.find((one) => one.id === id);
  if (!found) throw new Error(`${shelf}에 ${guide}가 없다`);
  const folder = join(out, found.now.print);
  if (existsSync(folder)) return folder;
  // 옆에 다 찍은 뒤 이름을 바꾼다: 폴더가 있으면 다 찍은 것이다
  const fresh = `${folder}.new`;
  rmSync(fresh, { recursive: true, force: true });
  mkdirSync(fresh, { recursive: true });
  const site = await openSite({ shelf });
  try {
    const { steps } = found;
    const share = Math.ceil(steps.length / SIDE_BY_SIDE);
    const parts = Array.from({ length: SIDE_BY_SIDE }, (_, i) =>
      steps.slice(i * share, (i + 1) * share),
    );
    await Promise.all(
      parts.map(async ([first, ...rest]) => {
        if (!first) return;
        const chrome = await Chrome.open();
        try {
          const before = `localStorage.setItem("site.theme", "light")`;
          const page = await chrome.page({ ...WINDOW, before });
          const take = async ({ id }: { id: string }) => {
            await settled(page);
            writeFileSync(join(fresh, `${id}.webp`), await page.shot(CLIP, QUALITY));
          };
          await page.open(`${site.url}${guide}/${first.id}`, DRAWN);
          await take(first);
          for (const step of rest) {
            await page.press("ArrowRight");
            await page.until(`location.pathname.endsWith("/${step.id}")`);
            await take(step);
          }
          if (page.faults.length) throw new Error(page.faults.join("\n"));
        } finally {
          await chrome.close();
        }
      }),
    );
  } finally {
    await site.close();
  }
  renameSync(fresh, folder);
  return folder;
}

/** 가장자리를 다듬는 것까지 끝나 두 번 찍어도 같을 때까지 */
async function settled(page: Page): Promise<void> {
  for (let before = "", now = "-"; before !== now;) {
    before = now;
    await sleep(150);
    now = (await page.shot(CLIP)).toString("base64");
  }
}

if (import.meta.main) {
  const [shelf, guide, out] = process.argv.slice(2);
  if (!shelf || !guide || !out)
    throw new Error("쓰는 법: node tools/src/stills.ts <선반> <로봇>/<가이드> <나갈 폴더>");
  console.log(await stills(resolve(shelf), guide, resolve(out)));
}
