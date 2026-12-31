// 단계마다 정지 그림 한 장을 찍는다. Claude가 폰 사진과 견주는 "맞게 된 모습"이다.
//
//     node tools/src/stills.ts <선반> <로봇>/<가이드> <나갈 폴더>      지금 판을 <나갈 폴더>/<지문>/<단계>.webp로
//
// 화면이 그리는 것을 그대로 찍는다: 글과 부품과 3D가 사용자가 보는 것과 같다. 이미 찍은 판이면 아무것도 하지 않는다.

import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { Chrome, type Page } from "./chrome.ts";
import { readIndex } from "./shelf.ts";
import { DRAWN, openSite } from "./site.ts";

/** 창 없는 크롬을 이만큼 나란히 띄운다. 쪽을 한 크롬에 여럿 두면 뒤에 있는 쪽이 멈춘다. 셋이면 코어를 일곱까지 쓴다 */
const SIDE_BY_SIDE = 2;
const WINDOW = { width: 1280, height: 800 };
/** 머리와 단추를 뺀 자리 */
const CLIP = { x: 0, y: 84, width: 1280, height: 600 };
const QUALITY = 82;
/** 뒤에서 낮은 우선순위로 도는 일이라, PC가 바쁘면 모든 것이 열 배쯤 늦다. 그래도 이만큼은 기다린다 [ms] */
const PATIENCE = 180_000;
/** 막히면 새 크롬으로 이만큼까지 해 본다 */
const TRIES = 3;

/** 찍은 판의 폴더를 준다 */
export async function stills(shelf: string, guide: string, out: string): Promise<string> {
  const [robot, id] = guide.split("/");
  const found = readIndex(shelf)
    .robots.find((one) => one.id === robot)
    ?.guides.find((one) => one.id === id);
  if (!found) throw new Error(`${shelf}에 ${guide}가 없다`);
  const folder = join(out, found.now.print);
  if (existsSync(folder)) return folder;
  // 옆에 다 찍은 뒤 이름을 바꾼다: 폴더가 있으면 다 찍은 것이다
  const fresh = `${folder}.new`;
  rmSync(fresh, { recursive: true, force: true });
  mkdirSync(fresh, { recursive: true });
  const site = await openSite({ shelf });
  try {
    const ids = found.steps.map((step) => step.id);
    const share = Math.ceil(ids.length / SIDE_BY_SIDE);
    const parts = Array.from({ length: SIDE_BY_SIDE }, (_, i) =>
      album(`${site.url}${guide}`, ids.slice(i * share, (i + 1) * share), fresh),
    );
    // 하나가 막혀도 나머지가 끝난 뒤에 화면을 내린다
    for (const part of await Promise.allSettled(parts))
      if (part.status === "rejected")
        throw new Error(`단계의 그림을 찍지 못했다: ${(part.reason as Error).message}`);
  } finally {
    await site.close();
  }
  renameSync(fresh, folder);
  return folder;
}

/** 한 크롬이 단계를 넘기며 이어서 찍는다. 막히면 새 크롬이 막힌 단계부터 잇는다 */
async function album(guide: string, ids: string[], folder: string): Promise<void> {
  const left = [...ids];
  const sitting = async () => {
    const chrome = await Chrome.open();
    try {
      const before = `localStorage.setItem("site.theme", "light")`;
      const page = await chrome.page({ ...WINDOW, before });
      await page.open(`${guide}/${left[0]}`, DRAWN, PATIENCE);
      for (;;) {
        await settled(page);
        writeFileSync(join(folder, `${left[0]}.webp`), await page.shot(CLIP, QUALITY));
        if (page.faults.length) throw new Error(page.faults.join("\n"));
        left.shift();
        if (!left.length) return;
        await page.press("ArrowRight");
        await page.until(`location.pathname.endsWith("/${left[0]}")`, PATIENCE);
      }
    } finally {
      await chrome.close();
    }
  };
  for (let tries = 1; left.length; tries++)
    await sitting().catch((error: unknown) => {
      if (tries === TRIES) throw error;
    });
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
