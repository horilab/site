// 조립 가이드의 그림: 색과 외곽선, 화살과 이름표, 움직임, 손으로 돌려 보기, 투명, 작은 그림

import { setTimeout as sleep } from "node:timers/promises";

import { describe, expect, it } from "vitest";

import type { Page } from "../../tools/src/chrome";
import { lead, lid, opens, PICTURE, screw, servo, SIZE } from "./guide";
import { named, picture, share, still, tap } from "./visit";

const open = opens();

const BLUE = "b > 150 && b - r > 90";
const RED = "r > 180 && r - b > 90";
const DARK = "r < 60 && g < 60 && b < 60";
const MIDDLE = [PICTURE.x + PICTURE.width / 2, PICTURE.y + PICTURE.height / 2] as const;

/** 그림 위에 그은 선과 화살촉마다 점의 수 */
const STROKES = `[...document.querySelectorAll("svg g:last-child path")].map((path) => path.getAttribute("d").split("L").length)`;
const TRACK = `document.querySelector("input[type=range]")`;
const NAME = `document.querySelector("main > div > span:not([hidden])")?.textContent`;

/** 넷째 단계에서 선이 지나는 자리 */
const WIRE = { x: 800, y: 150, width: 250, height: 200 };

const pressed = (name: string) => `${named(name)}.ariaPressed === "true"`;

/** 누른 채 끈다. modifiers: 8이면 Shift를 같이 누른다 */
async function drag(page: Page, [x, y]: readonly [number, number], by: number, modifiers = 0) {
  for (const [type, to, buttons] of [
    ["mousePressed", 0, 1],
    ["mouseMoved", by / 2, 1],
    ["mouseMoved", by, 1],
    ["mouseReleased", by, 0],
  ] as const) {
    const at = { x: x + to, y: y + to / 2, button: "left", clickCount: 1 };
    await page.send("Input.dispatchMouseEvent", { type, buttons, modifiers, ...at });
  }
}

describe("그림", () => {
  it("다 그리면 아무 일도 하지 않는다", async () => {
    const page = await open(screw);
    await still(page);
    const before = await page.run("busy");
    await sleep(1000);
    expect(await page.run("busy")).toBe(before);
  });

  it("이미 조립된 것은 회색, 이번 것은 파랑이고 외곽선이 있다. 실제 색으로도 본다", async () => {
    const page = await open(lid);
    const blue = await share(page, PICTURE, BLUE);
    const dark = await share(page, PICTURE, DARK);
    expect(blue).toBeGreaterThan(0.03);
    expect(dark).toBeGreaterThan(0.002);
    expect(dark).toBeLessThan(0.04);

    await tap(page, "실제 색");
    expect(await page.run(pressed("실제 색"))).toBe(true);
    // 이번 것은 파란 띠만 남고, 검은 받침이 제 색으로 나온다
    expect(await share(page, PICTURE, BLUE)).toBeLessThan(blue / 2);
    expect(await share(page, PICTURE, DARK)).toBeGreaterThan(dark * 2);
  });

  it("들어가는 길은 곧은 화살로, 렌치가 도는 쪽은 둥근 화살로 긋는다", async () => {
    // 화살 하나는 선과 화살촉(세 점)이다
    expect(await (await open(servo)).run(STROKES)).toEqual([2, 3]);
    expect(await (await open(screw)).run(STROKES)).toEqual([41, 3]);
  });

  it("이름표가 화면 안에 겹치지 않고 뜬다", async () => {
    const page = await open(lid);
    const labels = () =>
      page.run<{ kind: string; text: string; box: number[] }[]>(`
        [...document.querySelectorAll("[data-kind]")].map((label) => {
          const { left, top, right, bottom } = label.getBoundingClientRect();
          const { kind } = label.dataset;
          return { kind, text: label.textContent, box: [left, top, right, bottom] };
        })`);
    const seen: string[][] = [];
    for (const step of [lid, screw, lead]) {
      await page.until(
        `document.title && ${`document.querySelector("h1")`}.textContent === "${step.title}"`,
      );
      const all = await labels();
      seen.push(all.map(({ kind, text }) => `${kind} ${text}`.trim()));
      for (const [i, { box }] of all.entries()) {
        expect(Math.min(box[0]!, box[1]!)).toBeGreaterThan(0);
        expect(box[2]).toBeLessThan(SIZE.width);
        expect(box[3]).toBeLessThan(SIZE.height);
        for (const { box: other } of all.slice(0, i)) {
          const apart = [0, 1].some((k) => box[k]! >= other[k + 2]! || other[k]! >= box[k + 2]!);
          expect(apart).toBe(true);
        }
      }
      await page.press("ArrowRight");
    }
    expect(seen).toEqual([["avoid"], ["word 살짝만"], ["flip 뒤집기", "to 전원으로"]]);
  });
});

describe("움직임", () => {
  it("눌러야 움직이고, 멈추고, 끌어 보고, 정지 그림으로 돌아간다", async () => {
    const page = await open(screw);
    const rested = await picture(page, PICTURE);
    expect(await page.run(`!!${TRACK}`)).toBe(false);

    await tap(page, "움직임 보기");
    await page.until(`${TRACK}?.value > 0.1`);
    await tap(page, "멈추기");
    const at = await page.run(`${TRACK}.value`);
    await sleep(300);
    expect(await page.run(`${TRACK}.value`)).toBe(at);

    await tap(page, `document.querySelector("input[type=range]")`);
    expect(Number(await page.run(`${TRACK}.value`))).toBeCloseTo(0.5, 1);
    expect((await picture(page, PICTURE)) === rested).toBe(false);

    await tap(page, "정지 그림으로");
    await page.until(named("움직임 보기"));
    expect((await picture(page, PICTURE)) === rested).toBe(true);
  });

  it("끝까지 돌면 저절로 정지 그림으로 돌아간다", async () => {
    const page = await open(servo);
    await tap(page, "움직임 보기");
    await page.until(TRACK);
    await page.until(named("움직임 보기"));
  });

  it("선은 자라며 지나간다", async () => {
    const page = await open(lead);
    await tap(page, "움직임 보기");
    await page.until(TRACK);
    const { left, right, top } = await page.run<DOMRect>(
      `${TRACK}.getBoundingClientRect().toJSON()`,
    );
    const grown = async (x: number) => {
      await page.click(x, top + 14);
      return share(page, WIRE, BLUE);
    };
    const [none, half, all] = [
      await grown(left + 7),
      await grown((left + right) / 2),
      await grown(right - 7),
    ];
    expect(none).toBeLessThan(half);
    expect(half).toBeLessThan(all);
  });

  it("도는 막대를 쥐기만 해도 멈춘다", async () => {
    const page = await open(servo);
    await tap(page, "움직임 보기");
    await page.until(`${TRACK}?.value > 0.1`);
    // 손잡이를 바로 쥐면 값이 바뀌지 않는다
    await page.run(`${TRACK}.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }))`);
    await page.until(named("이어 보기"));
  });
});

describe("손", () => {
  it("돌리고, 옮기고, 키운 뒤 처음대로 돌아간다", async () => {
    const page = await open(lid);
    const first = await picture(page, PICTURE);
    const seen = new Set([first]);
    const changed = async () => {
      const now = await picture(page, PICTURE);
      expect(seen.has(now)).toBe(false);
      seen.add(now);
    };
    expect(await page.run(`!!${named("처음대로")}`)).toBe(false);
    await drag(page, MIDDLE, 60);
    await changed();
    await drag(page, MIDDLE, 60, 8);
    await changed();
    await page.mouse("wheel", ...MIDDLE, -240);
    await changed();

    await tap(page, "처음대로");
    expect((await picture(page, PICTURE)) === first).toBe(true);
    expect(await page.run(`!!${named("처음대로")}`)).toBe(false);
  });

  it("누른 부품은 이름이 뜨고 투명해진다. 빈 곳을 누르면 돌아온다", async () => {
    const page = await open(screw);
    const first = await picture(page, PICTURE);
    await page.click(...MIDDLE);
    await page.until(`${NAME} === "뚜껑"`);
    expect(await page.run(pressed("속 보기"))).toBe(true);
    expect((await picture(page, PICTURE)) === first).toBe(false);

    await page.click(PICTURE.x + 5, PICTURE.y + 5);
    await page.until(`!${NAME}`);
    expect((await picture(page, PICTURE)) === first).toBe(true);
  });

  it("속 보기는 이번 것을 가리는 것을 투명하게 하고, 다시 누르면 되돌린다", async () => {
    const page = await open(screw);
    const first = await picture(page, PICTURE);
    const blue = await share(page, PICTURE, BLUE);
    await tap(page, "속 보기");
    expect(await page.run(pressed("속 보기"))).toBe(true);
    // 가려져 옅게 비치던 나사가 제 색으로 나온다
    expect(await share(page, PICTURE, BLUE)).toBeGreaterThan(blue);
    await tap(page, "속 보기");
    expect(await page.run(pressed("속 보기"))).toBe(false);
    expect((await picture(page, PICTURE)) === first).toBe(true);
  });
});

describe("글 옆의 작은 그림", () => {
  /** 캔버스에서 이 색인 점의 수 */
  const colored = (canvas: string, is: string) => `(() => {
    const { width, height } = ${canvas};
    const { data } = ${canvas}.getContext("2d").getImageData(0, 0, width, height);
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      const [r, g, b, a] = data.subarray(i, i + 4);
      if (a > 128 && ${is}) count++;
    }
    return count;
  })()`;

  it("이번에 쓰는 것이 그림과 규격으로 나온다", async () => {
    const page = await open(screw);
    const list = `document.querySelector("[aria-label='이번에 쓰는 것']")`;
    expect(await page.run(`${list}.innerText.split("\\n").filter(Boolean)`)).toEqual([
      "M3 × 8",
      "볼트",
      "2 mm",
      "육각렌치",
    ]);
    for (const i of [0, 1])
      await page.until(`${colored(`${list}.querySelectorAll("canvas")[${i}]`, "true")} > 300`);
  });

  it("맞는 모습은 파랑, 틀린 모습은 빨강으로 나란히 보인다", async () => {
    const page = await open(lid);
    for (const [name, is] of [
      ["맞는 모습", BLUE],
      ["틀린 모습", RED],
    ] as const) {
      const canvas = `document.querySelector("[aria-label='${name}'] canvas")`;
      await page.until(`${colored(canvas, is)} > 300`);
    }
  });
});
