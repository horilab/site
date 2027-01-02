// 메인을 진짜 크롬에서 연다: 보이는 것, 넘기기, 돌리기, 가만히 있기

import { setTimeout as sleep } from "node:timers/promises";

import { beforeEach, describe, expect, it } from "vitest";

import type { Page } from "../../tools/src/chrome";
import { index } from "../test/small";
import { DRAWN, picture, still, visits } from "./visit";

const CURRENT = `document.querySelector("nav [aria-current=true]").textContent`;
const GO = `document.querySelector("main a[href*='boxes']")`;

const visit = visits({ width: 1200, height: 600 });
let page: Page;
beforeEach(async () => {
  page = await visit("");
});

describe("메인", () => {
  it("로봇과 지도가 목록에 서고, 다 그리면 아무 일도 하지 않는다", async () => {
    const names = await page.run(
      `[...document.querySelectorAll("nav button")].map((b) => b.textContent)`,
    );
    expect(names).toEqual([...index.robots.map(({ title }) => title), "전체 지도"]);
    expect(await page.run(CURRENT)).toBe(index.robots[0]!.title);

    await still(page);
    const before = await page.run("busy");
    await sleep(1000);
    expect(await page.run("busy")).toBe(before);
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

  it("가리키는 곳을 따라가고, 마우스가 창을 나가면 제 모습으로 돌아간다", async () => {
    const standing = await picture(page);
    await page.mouse("move", 1000, 200);
    expect((await picture(page)) === standing).toBe(false);
    await page.run(`document.documentElement.dispatchEvent(new PointerEvent("pointerleave"))`);
    expect((await picture(page)) === standing).toBe(true);
  });

  it("손가락 하나는 따라가고 둘로 밀면 돈다", async () => {
    const standing = await picture(page);
    const touch = (type: "Start" | "Move" | "End", ...xs: number[]) =>
      page.send("Input.dispatchTouchEvent", {
        type: `touch${type}`,
        touchPoints: xs.map((x, id) => ({ x, y: 300, id })),
      });
    await touch("Start", 1000);
    expect((await picture(page)) === standing).toBe(false);
    await touch("End");
    expect((await picture(page)) === standing).toBe(true);
    await touch("Start", 700, 800);
    await touch("Move", 760, 860);
    await touch("End");
    expect((await picture(page)) === standing).toBe(false);
  });

  it("글 쓰는 막대는 글을 쓰는 칸에만 선다", async () => {
    // 브라우저의 커서 탐색이 켜져 있으면 누른 자리마다 막대가 서서 깜빡인다
    const seen = (target: string) => page.run(`getComputedStyle(${target}).caretColor`);
    for (const place of ["header a", "nav button", "canvas"])
      expect(await seen(`document.querySelector("${place}")`)).toBe("rgba(0, 0, 0, 0)");
    const box = `document.body.appendChild(document.createElement("textarea"))`;
    expect(await seen(box)).not.toBe("rgba(0, 0, 0, 0)");
  });

  it("끌면 돌고, 손을 떼면 그 자리에 멎는다", async () => {
    // 가리키는 곳도 따라가므로 같은 곳을 가리킨 그림끼리 견준다
    const pointing = async () => {
      await page.mouse("move", 1000, 300);
      return picture(page);
    };
    const before = await pointing();
    expect((await pointing()) === before).toBe(true);
    await page.mouse("down", 1000, 300);
    await page.mouse("move", 1060, 300);
    await page.mouse("up", 1060, 300);
    expect((await pointing()) === before).toBe(false);
  });

  it("다 그리고 나면 보이는 로봇의 가이드를 미리 받는다", async () => {
    const got = `performance.getEntriesByType("resource").filter(({ name }) => /boxes/.test(name)).length`;
    await page.until(`${got} === 2`);
  });

  it("고른 밝기는 다시 열어도 남는다", async () => {
    const theme = `document.documentElement.dataset.theme`;
    expect(await page.run(theme)).toBe("light");
    await page.run(`document.querySelector("header button").click()`);
    expect(await page.run(theme)).toBe("dark");
    await page.open(await page.run("location.href"), DRAWN);
    expect(await page.run(theme)).toBe("dark");
  });

  it("그래픽 카드를 놓치면 스스로 다시 연다", async () => {
    await page.run(`window.old = document.querySelector("canvas")`);
    await page.send("Browser.crashGpuProcess");
    await page.until(`${DRAWN} && !old.isConnected`);
  });

  it("모르는 주소는 없다고 말하고 메인으로 데려간다", async () => {
    const there = `${await page.run("location.origin")}/nowhere/at/all/here`;
    await page.open(there, `document.querySelector("h1")`);
    expect(await page.run(`document.querySelector("h1").textContent`)).toBe("아직 없는 화면입니다");
    await page.run(`document.querySelector("main a").click()`);
    await page.until(DRAWN);
  });
});

describe("하던 가이드", () => {
  it("연 적이 없으면 첫 단계로 간다", async () => {
    expect(await page.run(`${GO}.getAttribute("href")`)).toBe("/boxarm/boxes/servo-into-base");
  });

  it("있으면 보던 단계로 이어 간다", async () => {
    const { steps, now } = index.robots[0]!.guides[0]!;
    const here = { step: steps[2]!.id, at: "2026-12-31T19:00:00+09:00" };
    const kept = { seen: now.print, here, done: [], notes: [], asks: [], waiting: [] };
    const state = { state: { "boxarm/boxes": kept }, version: 0 };
    page = await visit("", { stored: { "site.progress": state } });
    expect(await page.run(`${GO}.getAttribute("href")`)).toBe(`/boxarm/boxes/${steps[2]!.id}`);
    expect(await page.run(`document.querySelector("main").innerText`)).toMatch(/3\s*\/\s*4/);
  });
});
