// 시험이 화면을 여는 법과 들여다보는 법. 시험 파일마다 화면 하나와 크롬 하나를 띄우고, 시험마다 새 창을 연다.

import { setTimeout as sleep } from "node:timers/promises";

import { afterAll, afterEach, beforeAll, expect } from "vitest";

import { Chrome, type Clip, type Page, type Window } from "../../tools/src/chrome";
import { DRAWN, openSite, type Site } from "../../tools/src/site";

export { DRAWN };

/**
 * 쪽마다 맨 먼저 돈다. busy는 그래픽 카드에 맡긴 일과 다음 장을 부른 수, owed는 불러 놓고 아직 그리지 않은 장, alive는 그래픽
 * 카드에 만들어 두고 치우지 않은 자료의 수다
 */
const COUNT = `
  window.busy = 0;
  const watch = (home, name, before) => {
    const real = home[name];
    home[name] = function (...given) { return before.call(this, () => real.apply(this, given), ...given); };
  };
  const work = function (go) { window.busy++; return go(); };
  window.owed = new Set();
  const next = window.requestAnimationFrame;
  window.requestAnimationFrame = function (draw) {
    window.busy++;
    const at = next.call(window, (now) => { owed.delete(at); draw(now); });
    owed.add(at);
    return at;
  };
  watch(window, "cancelAnimationFrame", function (go, at) { owed.delete(at); return go(); });
  if (window.GPUDevice) {
    const kept = new Map();
    watch(GPUQueue.prototype, "submit", work);
    for (const name of ["createBuffer", "createTexture"])
      watch(GPUDevice.prototype, name, function (go) {
        const made = go();
        kept.set(this, (kept.get(this) ?? new Set()).add(made));
        return made;
      });
    for (const kind of [GPUBuffer, GPUTexture])
      watch(kind.prototype, "destroy", function (go) {
        for (const made of kept.values()) made.delete(this);
        go();
      });
    watch(GPUDevice.prototype, "destroy", function (go) { kept.delete(this); go(); });
    Object.defineProperty(window, "alive", {
      get: () => [...kept.values()].reduce((sum, { size }) => sum + size, 0),
    });
  }
`;

export interface Visit extends Partial<Window> {
  /** 처음 열 때 브라우저에 저장되어 있던 것. 같은 창에서 다시 열면 그대로 이어진다 */
  stored?: Record<string, unknown>;
  /** 움직임 줄이기를 켠 기기 */
  calm?: boolean;
}

/** 시험 파일의 맨 위에서 한 번 부른다. 돌려준 것으로 시험마다 새 창을 연다. drawn은 화면이 다 나왔는지를 보는 식이다 */
export function visits(
  size: Window,
  opening: () => Promise<Site> = () => openSite(),
  drawn = DRAWN,
): (path: string, visit?: Visit) => Promise<Page> {
  let site: Site;
  let chrome: Chrome;
  let pages: Page[] = [];
  beforeAll(async () => {
    [site, chrome] = await Promise.all([opening(), Chrome.open()]);
  });
  afterAll(async () => {
    await Promise.all([site?.close(), chrome?.close()]);
  });
  afterEach(async () => {
    const faults = pages.flatMap((page) => page.faults);
    await Promise.all(pages.map((page) => page.close()));
    pages = [];
    expect(faults).toEqual([]);
  });
  return async (path, { stored = {}, calm = false, ...window } = {}) => {
    const entries = Object.entries({ "site.theme": "light", ...stored }).map(([key, value]) => {
      return [key, typeof value === "string" ? value : JSON.stringify(value)];
    });
    const before = `${COUNT}
      if (!sessionStorage.length) {
        sessionStorage.setItem("opened", "1");
        localStorage.clear();
        for (const [key, value] of ${JSON.stringify(entries)}) localStorage.setItem(key, value);
      }`;
    const page = await chrome.page({ ...size, ...window, before });
    pages.push(page);
    if (calm) {
      const features = [{ name: "prefers-reduced-motion", value: "reduce" }];
      await page.send("Emulation.setEmulatedMedia", { features });
    }
    await page.open(site.url + path, drawn);
    return page;
  };
}

/** 다 겹쳐 멎을 때까지. PC가 바쁘면 장 사이가 벌어지므로, 불러 놓은 장이 남아 있으면 멎은 것이 아니다 */
export async function still(page: Page): Promise<void> {
  for (let before = -1; ;) {
    await sleep(200);
    const now: { left: number; busy: number } = await page.run("({ left: owed.size, busy })");
    if (!now.left && now.busy === before) return;
    before = now.busy;
  }
}

/** 다 그린 그림 */
export async function picture(page: Page, clip?: Clip): Promise<string> {
  await still(page);
  return (await page.shot(clip)).toString("base64");
}

/** 다 그린 그림에서 이 색인 점의 몫. is는 r, g, b로 적은 식이다 */
export async function share(page: Page, clip: Clip, is: string): Promise<number> {
  return page.run(`(async () => {
    const png = await fetch("data:image/png;base64,${await picture(page, clip)}");
    const seen = await createImageBitmap(await png.blob());
    const pen = new OffscreenCanvas(seen.width, seen.height).getContext("2d");
    pen.drawImage(seen, 0, 0);
    const { data } = pen.getImageData(0, 0, seen.width, seen.height);
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      const [r, g, b] = data.subarray(i, i + 3);
      if (${is}) count++;
    }
    return count / (data.length / 4);
  })()`);
}

/** 이름(글이나 aria-label)으로 단추를 찾는 식 */
export const named = (name: string) =>
  `[...document.querySelectorAll("button, a")].find((one) => (one.ariaLabel ?? one.textContent) === ${JSON.stringify(name)})`;

/** 단추나 식이 가리키는 것의 가운데를 마우스로 누른다 */
export async function tap(page: Page, target: string): Promise<void> {
  const element = target.startsWith("document") ? target : named(target);
  await page.until(element);
  const [x, y] = await page.run<[number, number]>(`(() => {
    const { left, top, width, height } = ${element}.getBoundingClientRect();
    return [left + width / 2, top + height / 2];
  })()`);
  await page.click(x, y);
}
