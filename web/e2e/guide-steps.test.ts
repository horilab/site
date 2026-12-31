// 조립 가이드에서 하는 일: 넘기기, 완료, 차례, 글쇠, 메모, 설명, 답, 좁은 화면

import { describe, expect, it } from "vitest";

import type { Page } from "../../tools/src/chrome";
import type { Ask } from "../src/contract/api";
import { guide } from "../test/small";
import { kept, lead, lid, opens, screw, servo, steps, TITLE } from "./guide";
import { DRAWN, named, tap } from "./visit";

const open = opens();

const at = (page: Page, { title }: { title: string }) => page.until(`${TITLE} === "${title}"`);
const text = (page: Page) => page.run<string>(`document.querySelector("main").innerText`);
const isDone = `${named("완료")}.ariaPressed === "true"`;
const CHAPTER = `document.querySelector("nav[aria-label='차례'] [aria-current=true]")`;
const MEMO = `document.querySelector("textarea")`;
const done = (...of: { id: string; print: string }[]) =>
  of.map(({ id, print }) => ({ step: id, print, at: "2026-12-31T20:00:00+09:00" }));

describe("넘기기와 완료", () => {
  it("다음과 이전은 넘겨 보기만 하고, 주소가 따라간다", async () => {
    const page = await open(servo);
    expect(await page.run(`${named("이전")}.disabled`)).toBe(true);
    for (const step of steps.slice(1)) {
      await tap(page, "다음");
      await at(page, step);
    }
    expect(await page.run(`${named("다음")}.disabled`)).toBe(true);
    await page.until(`location.pathname.endsWith("/${lead.id}")`);
    await tap(page, "이전");
    await at(page, screw);
    expect(await text(page)).toContain("완료 0 / 4");
  });

  it("완료는 따로 누르고, 눌린 것을 보인 뒤 넘어간다. 다시 누르면 취소된다", async () => {
    const page = await open(servo);
    await tap(page, "완료");
    expect(await page.run(isDone)).toBe(true);
    await at(page, lid);
    expect(await text(page)).toContain("완료 1 / 4");
    // 저장 서버가 없는 동안에는 모두 보내지 못한 것이다
    expect(await text(page)).toContain("저장 대기 1");

    await tap(page, "이전");
    await at(page, servo);
    await tap(page, "완료");
    expect(await page.run(isDone)).toBe(false);
    expect(await text(page)).toContain("완료 0 / 4");
    expect(await page.run(TITLE)).toBe(servo.title);
  });

  it("맨 아래 줄은 완료한 단계만 채우고, 누르면 거기로 간다", async () => {
    const page = await open(servo, { stored: kept({ done: done(servo, screw) }) });
    const line = `[...document.querySelectorAll("nav[aria-label='단계'] button")]`;
    expect(await page.run(`${line}.map((one) => "done" in one.dataset)`)).toEqual([
      true,
      false,
      true,
      false,
    ]);
    await tap(page, `document.querySelector("nav[aria-label='단계'] button:nth-child(3)")`);
    await at(page, screw);
    expect(await page.run(`${line}.findIndex((one) => one.ariaCurrent === "true")`)).toBe(2);
  });

  it("움직임 줄이기를 켜면 완료하자마자 넘어간다", async () => {
    const page = await open(servo, { calm: true });
    const soon = `new Promise((go) => setTimeout(() => go(${TITLE}), 120))`;
    await tap(page, "완료");
    expect(await page.run(soon)).toBe(lid.title);
  });
});

describe("차례", () => {
  it("장 이름을 누르면 나오고, 고른 장으로 들어간다", async () => {
    const page = await open(servo, { stored: kept({ done: done(servo) }) });
    const [bottom, top] = guide.chapters;
    await tap(page, `document.querySelector("section button")`);
    await page.until(CHAPTER);
    expect(await page.run(`${CHAPTER}.innerText`)).toBe(`${bottom!.title}1 / 2`);
    // 하던 장이면 아직 안 한 첫 단계로 간다
    expect(await text(page)).toContain(lid.title);

    await page.press("ArrowDown");
    await page.until(`${CHAPTER}.innerText === "${top!.title}2"`);
    expect(await text(page)).toContain(top!.about);
    await tap(page, "여기부터");
    await at(page, screw);
  });

  it("처음부터는 두 번 눌러야 풀린다", async () => {
    const page = await open(servo, { stored: kept({ done: done(servo, lid) }) });
    await page.press("Escape");
    await tap(page, "처음부터");
    await tap(page, "한 번 더 누르면 완료를 모두 풉니다");
    await page.press("Escape");
    await at(page, servo);
    expect(await text(page)).toContain("완료 0 / 4");
  });
});

describe("글쇠와 글", () => {
  it("글쇠로 모두 할 수 있다", async () => {
    const page = await open(servo);
    const press = async (key: string, then: string) => {
      await page.press(key);
      await page.until(then);
    };
    const shows = ({ title }: { title: string }) => `${TITLE} === "${title}"`;
    const on = (name: string) => `${named(name)}.ariaPressed === "true"`;
    await press("ArrowRight", shows(lid));
    await press("Space", shows(screw));
    await press("ArrowLeft", shows(lid));
    await press("Enter", shows(screw));
    expect(await text(page)).toContain("완료 1 / 4");
    await press("KeyX", on("속 보기"));
    await press("KeyR", `!(${on("속 보기")})`);
    await press("KeyC", on("실제 색"));
    await press("KeyT", on("설명"));
    await press("KeyM", MEMO);
    // Esc는 메모, 움직임, 차례 순서로 하나씩 닫는다
    await press("Escape", `!${MEMO}`);
    await press("KeyP", named("멈추기"));
    await press("Escape", named("움직임 보기"));
    await press("Escape", CHAPTER);
    await press("Escape", shows(screw));
  });

  it("메모를 치는 동안 글쇠는 글이 된다. 적은 것은 남고, 모아서 복사한다", async () => {
    const page = await open(servo);
    await tap(page, "메모");
    await page.until(`document.activeElement === ${MEMO}`);
    await page.press("ArrowRight");
    await page.send("Input.insertText", { text: "홈이 빡빡함" });
    expect(await page.run(TITLE)).toBe(servo.title);
    await page.press("Escape");
    await page.until(`!${MEMO}`);

    await page.open(await page.run("location.href"), DRAWN);
    await tap(page, "메모");
    await page.until(`${MEMO}?.value === "홈이 빡빡함"`);
    await page.run(`navigator.clipboard.writeText = async (text) => { window.copied = text; }`);
    await tap(page, "메모 1개 모아서 복사");
    await page.until(named("복사했습니다"));
    const copied = await page.run<string>("copied");
    expect(copied).toContain(servo.title);
    expect(copied).toContain("홈이 빡빡함");
  });

  it("설명은 펼쳤을 때만 나오고, 다시 열어도 펼쳐져 있다", async () => {
    const page = await open(lid);
    expect(await text(page)).not.toContain(lid.todo);
    await tap(page, "설명");
    await page.open(await page.run("location.href"), DRAWN);
    expect(await text(page)).toContain(lid.todo);
    expect(await text(page)).toContain(lid.caution);
  });

  it("폰으로 보낸 물음의 답이 그 단계에만 뜨고, 접힌다", async () => {
    const ask = (id: number, step: string, answer: string): Ask => ({
      ...{ id, step, answer, question: "이렇게 하면 돼?", verdict: "fix" },
      at: "2026-12-31T20:00:00+09:00",
    });
    const asks = [ask(1, lid.id, "더 눌러 주세요"), ask(2, lid.id, "이제 맞습니다")];
    const page = await open(lid, { stored: kept({ asks }) });
    const card = `document.querySelector("aside[aria-label='답']")`;
    // 그 단계의 마지막 답이다
    expect(await page.run(`${card}.innerText`)).toMatch(/이렇게 하면 돼\?\s+이제 맞습니다/);
    await tap(page, "고칠 것이 있습니다");
    await page.until(`!${card}.innerText`);
    await tap(page, "다음");
    await page.until(`!${card}`);
  });
});

describe("오가기", () => {
  it("좁은 화면에서는 그림 아래에 글이 서고, 모두 화면 안에 있다", async () => {
    const page = await open(lid, { width: 390, height: 844 });
    const box = (of: string) => page.run<DOMRect>(`${of}.getBoundingClientRect().toJSON()`);
    const words = await box(`document.querySelector("h1")`);
    const next = await box(named("다음"));
    expect(words.top).toBeGreaterThan(844 * 0.48);
    expect(next.top).toBeGreaterThan(words.bottom);
    expect(next.bottom).toBeLessThan(844);
    const outside = `[...document.querySelectorAll("main button, main a, main canvas, main p")].filter((one) => {
      const { left, right, width } = one.getBoundingClientRect();
      return width && (left < 0 || right > 390);
    }).length`;
    expect(await page.run(outside)).toBe(0);
  });

  it("주소창 때문에 더 낮은 폰에서도 준비물이 단추나 가장자리에 잘리지 않는다", async () => {
    const page = await open(screw, { width: 390, height: 664 });
    // 작은 가이드에는 준비물이 둘뿐이라 한 번씩 더 놓아 넷으로, 띄어 쓴 데가 없는 긴 이름으로 본다
    const [low, right] = await page.run<[number, number]>(`(() => {
      const list = document.querySelector("[aria-label='이번에 쓰는 것']");
      list.append(...[...list.children].map((one) => one.cloneNode(true)));
      const names = [...list.querySelectorAll("p")];
      for (const name of names) name.firstChild.data = "일자십자드라이버";
      const section = list.closest("section").getBoundingClientRect();
      const all = [...list.children, ...names].map((one) => one.getBoundingClientRect());
      const most = (side) => Math.max(...all.map((one) => one[side])) - section[side];
      return [most("bottom"), most("right")];
    })()`);
    expect(low).toBeLessThanOrEqual(0);
    expect(right).toBeLessThanOrEqual(0.5);
  });

  it("메인에서 이어서 하기로 들어오고, 뒤로 가면 메인이다", async () => {
    const page = await open(screw);
    const home = await page.run<string>("location.origin");
    await page.until(`location.pathname.endsWith("/${screw.id}")`);
    await page.open(home, DRAWN);
    await tap(page, "이어서 하기");
    await at(page, screw);
    await tap(page, "다음");
    await at(page, lead);
    await page.until(`location.pathname.endsWith("/${lead.id}")`);
    await page.run("history.back()");
    await page.until(`location.pathname === "/" && ${named("이어서 하기")}`);
    expect(await text(page)).toContain(lead.title);
  });
});
