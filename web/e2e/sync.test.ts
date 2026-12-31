// 저장 서버와 화면: 한쪽에서 누른 것이 다른 쪽에 보이고, 서버가 꺼진 동안 누른 것도 남고, Claude의 답이 뜨고, 설계가 바뀐 것을 안다

import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { Page } from "../../tools/src/chrome";
import { nowIn, put, readIndex, site, writeIndex } from "../../tools/src/shelf";
import { openSite } from "../../tools/src/site";
import type { Event, GuideState } from "../src/contract/api";
import type { Guide } from "../src/contract/guide";
import type { DesignState } from "../src/contract/index";
import type { Map as Whole } from "../src/contract/map";
import { GUIDE, lead, lid, screw, servo, SIZE, steps, TITLE } from "./guide";
import { Server } from "./server";
import { DRAWN, named, tap, visits } from "./visit";

/** 서버에 가 닿기를 기다리는 시간 [ms]: 머문 단계와 메모는 1 ~ 2초 뒤에 보낸다 */
const SOON = { timeout: 5000 };

let server: Server;
beforeAll(async () => {
  server = await Server.open();
}, 300_000);
afterAll(() => server?.close());

const visit = visits(SIZE, () => openSite({ shelf: server.shelf, server: server.url }));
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

/** 지금 판을 고친 새 판을 선반에 놓는다 */
async function publish<T extends Guide | Whole>(
  place: string,
  name: string,
  change: (one: T) => void,
): Promise<void> {
  const fresh = mkdtempSync(join(tmpdir(), "site-edition-"));
  cpSync(nowIn(server.shelf, place)!, fresh, { recursive: true });
  const file = join(fresh, name);
  const one = JSON.parse(readFileSync(file, "utf8")) as T;
  change(one);
  writeFileSync(file, JSON.stringify({ ...one, made_at: new Date().toISOString() }));
  put(server.shelf, place, fresh, await site("print", fresh));
  await site("index", server.shelf);
  rmSync(fresh, { recursive: true });
}

describe("설계가 바뀌면", () => {
  const says = (state: DesignState) => {
    const index = readIndex(server.shelf);
    index.robots[0]!.guides[0]!.state = state;
    writeIndex(server.shelf, index);
  };

  it("조립하던 판은 그대로 두고, 누르면 같은 단계에서 새 판이 된다. 바뀐 단계는 다시 볼 것이다", async () => {
    clear();
    const page = await visit(`${GUIDE}/${servo.id}`);
    await tap(page, "완료");
    await at(page, lid);
    await tap(page, "완료");
    await at(page, screw);
    says({ kind: "making" });
    await shows(page, "설계가 바뀌어 새로 만드는 중", 6000);

    // 맨 앞에 단계 하나가 끼고, 이미 끝낸 뚜껑 누르기의 하는 일이 바뀌었다
    await publish<Guide>(GUIDE, "guide.json", ({ chapters: [bottom] }) => {
      const made = bottom!.steps.find(({ id }) => id === lid.id);
      if (made) made.print = "00000000000000aa";
      bottom!.steps.unshift({ ...bottom!.steps[0]!, id: "washer-in-base", title: "와셔 넣기" });
    });
    await page.until(named("새 설계로 바꾸기"), 6000);
    expect(await text(page)).toContain("완료 2 / 4");
    await tap(page, "새 설계로 바꾸기");
    await shows(page, "완료 1 / 5");
    await at(page, screw);
    expect(await text(page)).toContain("다시 볼 단계 1");
    expect(await page.run(`!!${named("새 설계로 바꾸기")}`)).toBe(false);

    await tap(page, "이전");
    await at(page, lid);
    await shows(page, "완료한 뒤 설계가 바뀐 단계입니다");
    await tap(page, "완료");
    await shows(page, "완료 2 / 5");
    expect(await text(page)).not.toContain("설계가 바뀐 단계");
    // 새 지문으로 적혔다: 다른 기기에서도 한 것이다
    await expect.poll(async () => (await state()).done.length, SOON).toBe(2);
    expect(await server.tool("notes", {})).not.toContain("다시 볼 단계");
  });

  it("새 판을 못 만들었으면 앞 판을 보이면서 다르다고 적는다", async () => {
    clear();
    const page = await visit(`${GUIDE}/${servo.id}`);
    says({ kind: "differs", reason: "SyntaxError: s2_j3.py 40줄" });
    await shows(page, "설계와 다름, 고치는 중", 6000);
    says({ kind: "same" });
    await page.until(`!document.querySelector("main").innerText.includes("설계와 다름")`, 6000);
  });
});

describe("코드가 바뀌면", () => {
  const says = (state: DesignState) => {
    const index = readIndex(server.shelf);
    index.map!.state = state;
    writeIndex(server.shelf, index);
  };
  const MAP_AT = "map/system/robot-module";

  it("보던 지도는 그대로 두고, 누르면 보던 곳에서 새 지도가 된다", async () => {
    const page = await visit("");
    const home = await page.run<string>("location.origin");
    await page.open(`${home}/${MAP_AT}`, `document.querySelector("article h2")`);
    says({ kind: "making" });
    await shows(page, "코드가 바뀌어 새로 그리는 중", 6000);
    await publish<Whole>("map", "map.json", ({ system }) => {
      for (const one of system.programs) if (one.id === "robot-module") one.note = "새로 적은 설명";
    });
    await page.until(named("새 지도로 바꾸기"), 6000);
    expect(await text(page)).not.toContain("새로 적은 설명");
    await tap(page, "새 지도로 바꾸기");
    await shows(page, "새로 적은 설명");
    expect(await page.run("location.pathname")).toBe(`/${MAP_AT}`);
    expect(await page.run(`!!${named("새 지도로 바꾸기")}`)).toBe(false);
    expect(await text(page)).toContain("지금 코드와 같음");
  });

  it("새로 그리지 못했으면 앞 지도를 보이면서 다르다고 적고, 메인에도 뜬다", async () => {
    const page = await visit("");
    says({ kind: "differs", reason: "SyntaxError: architecture.toml 3줄" });
    await page.run(`[...document.querySelectorAll("nav button")].at(-1).click()`);
    await shows(page, "지금 코드와 다름, 고치는 중", 6000);
    await tap(page, "지도 열기");
    await page.until(`document.querySelector("[data-id]")`);
    await shows(page, "지금 코드와 다름, 고치는 중");
    says({ kind: "same" });
    await page.until(`!document.querySelector("main").innerText.includes("코드와 다름")`, 6000);
  });
});
