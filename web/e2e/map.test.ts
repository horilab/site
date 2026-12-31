// 전체 지도를 진짜 크롬에서 연다: 구조, 코드, 흐름, 찾기, 끌고 키우기, 폰

import { setTimeout as sleep } from "node:timers/promises";

import { describe, expect, it } from "vitest";

import type { Page } from "../../tools/src/chrome";
import { inside, map } from "../test/small";
import { openSite } from "../../tools/src/site";
import { DRAWN, still, tap, visits } from "./visit";

/** 지도가 섰다: 도는 것이나 꾸러미의 상자, 흐름의 때 */
const READY = `document.querySelector("main [data-id], main time")`;
const PATH = `decodeURIComponent(location.pathname)`;
/** 설명 칸의 제목 */
const TITLE = `document.querySelector("article h2")?.textContent`;
const card = (id: string) => `document.querySelector("[data-id='${id}']")`;
const type = (id: string) => `document.querySelector("[data-type='${id}']")`;

const visit = visits({ width: 1400, height: 800 }, () => openSite(), READY);
const words = (page: Page) => page.run<string>(`document.querySelector("main").innerText`);
/** 판을 놓은 자리와 크기 */
const placed = (page: Page) =>
  page.run<number[]>(`(() => {
    const { left, top, width } = document.querySelector("section").getBoundingClientRect();
    return [left, top, width].map(Math.round);
  })()`);

describe("구조", () => {
  it("도는 것이 모두 서고, 다 그리면 아무 일도 하지 않는다", async () => {
    const page = await visit("map");
    const text = await words(page);
    for (const { title } of [...map.system.places, ...map.system.programs])
      expect(text).toContain(title);
    expect(text).toContain("지금 코드와 같음");
    await still(page);
    const before = await page.run("busy");
    await sleep(1000);
    expect(await page.run("busy")).toBe(before);
  });

  it("고르면 이어진 것만 또렷하고, 다시 누르거나 Esc를 누르면 풀린다", async () => {
    const page = await visit("map");
    await tap(page, card("robot-module"));
    await page.until(`${TITLE} === "로봇 모듈"`);
    expect(await page.run(PATH)).toBe("/map/system/robot-module");
    const off = `[...document.querySelectorAll("a[data-off]")].map((one) => one.dataset.id).sort()`;
    expect(await page.run(off)).toEqual(["arm", "chooser", "game", "screen"]);
    // 설명의 줄을 누르면 거기로 간다
    await tap(page, `document.querySelector("article a[href$='/controller']")`);
    await page.until(`${TITLE} === "컨트롤러"`);
    await page.press("Escape");
    await page.until(`${PATH} === "/map"`);
    expect(await page.run(off)).toEqual([]);
  });

  it("상자의 글은 넘치지 않는다", async () => {
    const page = await visit("map");
    const spilt = `[...document.querySelectorAll("a[data-id]")].filter((one) => one.scrollHeight > one.clientHeight + 1 || one.scrollWidth > one.clientWidth + 1).map((one) => one.dataset.id)`;
    expect(await page.run(spilt)).toEqual([]);
  });
});

describe("코드", () => {
  it("꾸러미를 누르면 다가가 타입의 속이 보이고, 타입을 누르면 이어진 것이 또렷하다", async () => {
    const page = await visit("map/code");
    await tap(page, `${card("boxgame/modules-game")}.querySelector("a")`);
    await page.until(`${TITLE} === "game"`);
    await page.until(type("Match"));
    await still(page);
    await tap(page, type("Match"));
    await page.until(`${TITLE} === "Match"`);
    expect(await page.run(PATH)).toBe("/map/code/boxgame/modules-game/Match");
    await page.until(`${type("QuietMatch")}?.matches("[data-lit]")`);
    const source = `document.querySelector("article a[target]").href`;
    expect(await page.run(source)).toBe(
      `${map.repos[1]!.page}/modules/game/src/boxgame_game/match.py#L6`,
    );
    await page.press("Escape");
    await page.until(`${PATH} === "/map/code/boxgame/modules-game"`);
    await page.press("Escape");
    await page.until(`${PATH} === "/map/code"`);
  });

  it("주소로 바로 열어도 그 타입이 보인다", async () => {
    const page = await visit("map/code/boxarm/crates-robot-module/Bridge");
    await page.until(`${TITLE} === "Bridge"`);
    await page.until(`${type("Bridge")}?.matches("[data-chosen]")`);
    const [x, y] = await page.run<[number, number]>(`(() => {
      const { left, top, width, height } = ${type("Bridge")}.getBoundingClientRect();
      return [left + width / 2, top + height / 2];
    })()`);
    // 왼쪽 칸에 가리지 않고 화면 안에 있다
    expect(x).toBeGreaterThan(330);
    expect(x).toBeLessThan(1400);
    expect(y).toBeGreaterThan(0);
    expect(y).toBeLessThan(800);
  });

  it("타입 상자의 글은 넘치거나 잘리지 않는다", async () => {
    for (const { id, types } of inside.packages.filter(({ types }) => types.length)) {
      const page = await visit(`map/code/${id}`);
      await page.until(type(types[0]!.id));
      await still(page);
      const spilt = `[...document.querySelectorAll("[data-type]")].filter((one) => one.scrollHeight > one.clientHeight + 1 || [...one.querySelectorAll("b")].some((name) => name.scrollWidth > name.clientWidth + 1)).map((one) => one.dataset.type)`;
      expect(await page.run(spilt), id).toEqual([]);
    }
  });
});

describe("흐름", () => {
  it("오간 것이 위에서 아래로 서고, 되풀이는 몇 번인지 적는다", async () => {
    const page = await visit("map/flow");
    const text = await words(page);
    const [flow] = map.flows;
    for (const { name } of flow!.rows) expect(text.replaceAll("\n", "")).toContain(name);
    expect(text).toContain("3번");
    expect(text).toContain("6번");
    // 줄기의 이름을 누르면 구조의 그것으로 간다
    await tap(page, "고르기");
    await page.until(`${PATH} === "/map/system/chooser"`);
  });
});

describe("찾기", () => {
  it("빗금으로 열고, 치면 목록이, 엔터를 치면 첫 것이 열린다", async () => {
    const page = await visit("map");
    await page.press("Slash");
    await page.until(`document.activeElement === document.querySelector("input")`);
    await page.send("Input.insertText", { text: "match" });
    await page.until(`document.querySelectorAll("li a[href*='Match']").length === 2`);
    await page.press("Enter");
    await page.until(`${TITLE} === "Match"`);
    expect(await page.run(`document.querySelector("input").value`)).toBe("");
  });

  it("Esc는 찾던 것부터 지운다", async () => {
    const page = await visit("map/system/game");
    await page.press("Slash");
    await page.send("Input.insertText", { text: "없는 이름" });
    await page.until(`document.querySelector("main").innerText.includes("그런 이름이 없습니다")`);
    await page.press("Escape");
    await page.until(`${TITLE} === "놀이"`);
    expect(await page.run(PATH)).toBe("/map/system/game");
  });
});

describe("끌고 키우기", () => {
  it("끌면 판이 손을 따라오고, 놓은 자리의 것을 누른 것으로 치지 않는다", async () => {
    const page = await visit("map");
    await still(page);
    const [left, top, wide] = await placed(page);
    const [x, y] = await page.run<[number, number]>(`(() => {
      const { left, top } = ${card("game")}.getBoundingClientRect();
      return [left + 20, top + 20];
    })()`);
    await page.mouse("move", x, y);
    await page.mouse("down", x, y);
    for (const step of [20, 60, 90]) await page.mouse("move", x + step, y + step / 2);
    await page.mouse("up", x + 90, y + 45);
    await still(page);
    const after = await placed(page);
    expect(Math.abs(after[0]! - left! - 90)).toBeLessThanOrEqual(6);
    expect(Math.abs(after[1]! - top! - 45)).toBeLessThanOrEqual(6);
    expect(after[2]).toBe(wide);
    expect(await page.run(PATH)).toBe("/map");
  });

  it("굴리면 가리킨 곳을 두고 커지고, 전체를 누르면 돌아온다", async () => {
    const page = await visit("map");
    await still(page);
    const before = await placed(page);
    await page.mouse("wheel", 900, 400, -400);
    await still(page);
    expect((await placed(page))[2]!).toBeGreaterThan(before[2]! * 1.5);
    await tap(page, "전체");
    await still(page);
    expect(await placed(page)).toEqual(before);
  });
});

describe("폰", () => {
  it("판은 위에, 설명은 아래에 서고 옆으로 넘치지 않는다", async () => {
    const page = await visit("map/system/robot-module", { width: 390, height: 844 });
    await page.until(`${TITLE} === "로봇 모듈"`);
    expect(await page.run(`document.documentElement.scrollWidth`)).toBe(390);
    const at = `${card("robot-module")}.getBoundingClientRect()`;
    const [low, title] = await page.run<[number, number]>(
      `[${at}.bottom, document.querySelector("article h2").getBoundingClientRect().top]`,
    );
    expect(low).toBeLessThan(title);
  });
});

describe("메인과 오가기", () => {
  it("메인에서 지도를 열고 이름을 눌러 돌아온다. 3D는 남기지 않는다", async () => {
    const page = await visit("map");
    await page.run(`document.querySelector("header a").click()`);
    await page.until(DRAWN);
    await page.run(`[...document.querySelectorAll("nav button")].at(-1).click()`);
    await tap(page, "지도 열기");
    await page.until(READY);
    await page.until(`!document.querySelector("canvas")`);
    expect(await page.run("window.alive ?? 0")).toBe(0);
  });
});
