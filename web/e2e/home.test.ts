// 메인을 진짜 크롬에서 연다: 보이는 것, 넘기기, 돌리기, 가만히 있기

import { setTimeout as sleep } from "node:timers/promises";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { Chrome, type Page } from "../../tools/src/chrome";
import { index } from "../test/small";
import { openSite, type Site } from "./shelf";

const SIZE = { width: 1200, height: 600 };
const DRAWN = `document.querySelector("[data-drawn] canvas")`;
const CURRENT = `document.querySelector("nav [aria-current=true]").textContent`;
const GO = `document.querySelector("main a[href*='boxes']")`;
/** 그래픽 카드에 맡긴 일과 다음 장을 부른 수를 센다 */
const COUNT = `
  window.busy = 0;
  const count = (home, name) => {
    const real = home[name];
    home[name] = function (...given) { window.busy++; return real.apply(this, given); };
  };
  count(window, "requestAnimationFrame");
  if (window.GPUQueue) count(GPUQueue.prototype, "submit");
`;

let site: Site;
let chrome: Chrome;
let page: Page;
beforeAll(async () => {
  [site, chrome] = await Promise.all([openSite(), Chrome.open()]);
});
afterAll(async () => {
  await Promise.all([site?.close(), chrome?.close()]);
});
beforeEach(async () => {
  await page?.close();
  page = await chrome.page({ ...SIZE, before: COUNT });
  await page.open(site.url, DRAWN);
});

/** 다 겹쳐 멎을 때까지 */
async function still(): Promise<void> {
  for (let before = -1, now = 0; before !== now;) {
    before = now;
    await sleep(200);
    now = await page.run("busy");
  }
}

describe("메인", () => {
  it("로봇과 지도가 목록에 서고, 다 그리면 아무 일도 하지 않는다", async () => {
    const names = await page.run(
      `[...document.querySelectorAll("nav button")].map((b) => b.textContent)`,
    );
    expect(names).toEqual([...index.robots.map(({ title }) => title), "전체 지도"]);
    expect(await page.run(CURRENT)).toBe(index.robots[0]!.title);

    await still();
    const before = await page.run("busy");
    await sleep(1000);
    expect(await page.run("busy")).toBe(before);
    expect(page.faults).toEqual([]);
  });

  it("글쇠, 휠, 누르기로 넘긴다", async () => {
    const titles = [...index.robots.map(({ title }) => title), "전체 지도"];
    await page.press("ArrowDown");
    expect(await page.run(CURRENT)).toBe(titles[1]);
    await page.mouse("wheel", 900, 300, 100);
    await page.until(`${CURRENT} === "${titles[2]}"`);
    // 맨 아래에서는 더 가지 않는다
    await page.press("ArrowDown");
    expect(await page.run(CURRENT)).toBe(titles[2]);
    await page.run(`document.querySelector("nav button").click()`);
    expect(await page.run(CURRENT)).toBe(titles[0]);
  });

  it("끌면 돌고, 손을 떼면 그 자리에 멎는다", async () => {
    // 가리키는 곳도 조금 따라가므로 같은 곳을 가리킨 그림끼리 견준다
    const pointing = async () => {
      await page.mouse("move", 1000, 300);
      await still();
      return page.shot();
    };
    const before = await pointing();
    expect((await pointing()).equals(before)).toBe(true);
    await page.mouse("down", 1000, 300);
    await page.mouse("move", 1060, 300);
    await page.mouse("up", 1060, 300);
    expect((await pointing()).equals(before)).toBe(false);
  });

  it("하던 가이드가 있으면 그 단계로 이어 간다", async () => {
    expect(await page.run(`${GO}.getAttribute("href")`)).toBe("/boxarm/boxes/servo-into-base");
    const [{ steps, now }] = index.robots[0]!.guides as [(typeof index.robots)[0]["guides"][0]];
    const kept = {
      seen: now.print,
      here: { step: steps[2]!.id, at: "2026-12-31T19:00:00+09:00" },
      done: [],
      notes: [],
      asks: [],
    };
    const state = JSON.stringify({ state: { "boxarm/boxes": kept }, version: 0 });
    await page.run(`localStorage.setItem("site.progress", ${JSON.stringify(state)})`);
    await page.open(site.url, DRAWN);
    expect(await page.run(`${GO}.getAttribute("href")`)).toBe(`/boxarm/boxes/${steps[2]!.id}`);
    expect(await page.run(`document.querySelector("main").innerText`)).toMatch(/3\s*\/\s*4/);
  });

  it("고른 밝기는 다시 열어도 남는다", async () => {
    const theme = `document.documentElement.dataset.theme`;
    const first = await page.run<string>(theme);
    await page.run(`document.querySelector("header button").click()`);
    const other = first === "dark" ? "light" : "dark";
    expect(await page.run(theme)).toBe(other);
    await page.open(site.url, DRAWN);
    expect(await page.run(theme)).toBe(other);
  });

  it("모르는 주소는 없다고 말하고 메인으로 데려간다", async () => {
    await page.open(`${site.url}nowhere/at/all/here`, `document.querySelector("h1")`);
    expect(await page.run(`document.querySelector("h1").textContent`)).toBe("아직 없는 화면입니다");
    await page.run(`document.querySelector("main a").click()`);
    await page.until(DRAWN);
  });
});
