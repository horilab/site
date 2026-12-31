// 저장 서버와 화면: 한쪽에서 누른 것이 다른 쪽에 보이고, 서버가 꺼진 동안 누른 것도 남고, Claude의 답이 뜬다

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { Page } from "../../tools/src/chrome";
import type { Event, GuideState } from "../src/contract/api";
import { GUIDE, lead, lid, screw, servo, SIZE, steps, TITLE } from "./guide";
import { Server } from "./server";
import { openSite } from "../../tools/src/site";
import { DRAWN, tap, visits } from "./visit";

/** 서버에 가 닿기를 기다리는 시간 [ms]: 머문 단계와 메모는 1 ~ 2초 뒤에 보낸다 */
const SOON = { timeout: 5000 };

let server: Server;
beforeAll(async () => {
  server = await Server.open();
}, 300_000);
afterAll(() => server?.close());

const visit = visits(SIZE, () => openSite({ server: server.url }));
/** 주소의 이름이 다르면 브라우저에 저장하는 칸도 다르다: 다른 기기로 연 것과 같다 */
const elsewhere = async (path: string) => {
  const page = await visit("");
  const here = await page.run<string>("location.origin");
  await page.open(`${here.replace("127.0.0.1", "localhost")}/${path}`, DRAWN);
  return page;
};
const text = (page: Page) => page.run<string>(`document.querySelector("main").innerText`);
const shows = (page: Page, words: string, patience?: number) =>
  page.until(`document.querySelector("main").innerText.includes("${words}")`, patience);
const at = (page: Page, { title }: { title: string }) => page.until(`${TITLE} === "${title}"`);
const state = async (): Promise<GuideState> =>
  (await (await fetch(`${server.url}/api/state?guide=${GUIDE}`)).json()) as GuideState;
/** 시험마다 처음부터 */
const clear = () => server.query("TRUNCATE done_log, note_log, ask_log, here, photo");

describe("화면 둘", () => {
  it("한쪽에서 완료를 누르면 다른 쪽도 바로 바뀌고, 처음 연 기기는 하던 자리에서 열린다", async () => {
    clear();
    const one = await visit(`${GUIDE}/${servo.id}`);
    const two = await elsewhere(`${GUIDE}/${lid.id}`);
    expect(await text(two)).toContain("완료 0 / 4");
    await tap(one, "완료");
    await shows(two, "완료 1 / 4", 1000);
    // 서버가 받았으므로 보내지 못한 것이 없다
    expect(await text(one)).not.toContain("저장 대기");

    // 넘겨 간 단계(lid)에 2초를 머물면 그것이 보는 단계다
    await at(one, lid);
    await tap(one, "다음");
    await at(one, screw);
    await expect.poll(async () => (await state()).here?.step, SOON).toBe(screw.id);
    await two.run("localStorage.clear()");
    await two.open(`${await two.run("location.origin")}/${GUIDE}`, DRAWN);
    await at(two, screw);
    expect(await text(two)).toContain("완료 1 / 4");
  });

  it("훑어 넘긴 단계는 알리지 않는다", async () => {
    clear();
    const heard: (string | undefined)[] = [];
    const listening = new AbortController();
    const events = await fetch(`${server.url}/api/events`, { signal: listening.signal });
    const reading = (async () => {
      for await (const chunk of events.body!.pipeThrough(new TextDecoderStream())) {
        if (!chunk.startsWith("data: ")) continue;
        const event = JSON.parse(chunk.slice(6)) as Event;
        if (event.kind === "state") heard.push(event.state.here?.step);
      }
    })().catch(() => undefined);
    const page = await visit(`${GUIDE}/${servo.id}`);
    for (const step of steps.slice(1)) {
      await tap(page, "다음");
      await at(page, step);
    }
    await expect.poll(() => heard, SOON).toEqual([lead.id]);
    listening.abort();
    await reading;
  });
});

describe("서버가 꺼진 동안", () => {
  it("누른 것은 바로 보이고, 다시 켜지면 한 번씩만 적힌다", async () => {
    clear();
    const page = await visit(`${GUIDE}/${servo.id}`);
    await server.stop();
    for (const [i, step] of [servo, lid, screw].entries()) {
      await at(page, step);
      await tap(page, "완료");
      await shows(page, `완료 ${i + 1} / 4`);
    }
    await shows(page, "저장 대기 3");
    // 닫았다 다시 열어도 남아 있다
    await page.open(await page.run("location.href"), DRAWN);
    await shows(page, "저장 대기 3");
    await server.start();
    await page.until(`!document.querySelector("main").innerText.includes("저장 대기")`, 30_000);
    const done = async () => (await state()).done.map(({ step }) => step);
    await expect.poll(done, SOON).toEqual([servo.id, lid.id, screw.id]);
    expect(server.query("SELECT count(*) FROM done_log")).toBe("3");
    expect(await text(page)).toContain("완료 3 / 4");
  });

  it("치고 있는 메모는 멈춘 뒤 한 번만 적힌다", async () => {
    clear();
    const page = await visit(`${GUIDE}/${servo.id}`);
    await tap(page, "메모");
    for (const letter of ["홈이 ", "빡", "빡", "함"]) {
      await page.send("Input.insertText", { text: letter });
    }
    await expect.poll(async () => (await state()).notes[0]?.text, SOON).toBe("홈이 빡빡함");
    expect(server.query("SELECT count(*) FROM note_log")).toBe("1");
  });
});

describe("Claude", () => {
  it("보는 단계를 알고, 적은 답이 사진과 함께 그 단계에 뜬다", async () => {
    clear();
    const page = await visit(`${GUIDE}/${lid.id}`);
    await expect.poll(async () => (await state()).here?.step, SOON).toBe(lid.id);
    expect(await server.tool("now", {})).toContain(`\`${lid.id}\``);

    const sent = await fetch(`${server.url}/api/photo`, {
      method: "POST",
      body: Uint8Array.from(await page.shot({ x: 0, y: 0, width: 60, height: 40 })),
    });
    const { id } = (await sent.json()) as { id: number };
    const answer = "맞습니다\n이제 나사를 조이세요";
    const given = { step: lid.id, question: "이렇게 하면 돼?", answer, verdict: "right" };
    await server.tool("answer", { ...given, photos: [id] });
    const card = `document.querySelector("aside[aria-label='답']")`;
    await page.until(card, 1000);
    expect(await page.run(`${card}.innerText`)).toContain("이제 나사를 조이세요");
    await page.until(`${card}.querySelector("img").naturalWidth === 60`);
  });
});
