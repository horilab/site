// 메인의 셈: 목록, 글, 움직임

import { describe, expect, it } from "vitest";

import type { Index } from "../src/contract/index";
import { type Item, itemsOf, latestOf } from "../src/home/logic/items";
import { approach, type Motion } from "../src/home/logic/motion";
import { day, designOf, wordsOf } from "../src/home/logic/words";
import { index } from "./small";

const entry = index.robots[0]!.guides[0]!;
const [first, second] = entry.steps;
const at = "2026-12-31T19:00:00+09:00";
/** 이 단계들을 완료했다 */
const did = (...steps: string[]) => steps.map((step) => ({ step, print: "", at }));

describe("목록", () => {
  it("로봇을 적힌 차례대로 놓고 맨 뒤에 전체 지도를 둔다", () => {
    expect(itemsOf(index).map(({ title }) => title)).toEqual(["상자 팔", "상자 차", "전체 지도"]);
  });

  it("묶음에 로봇이 하나 늘면 목록도 는다", () => {
    const more: Index = { ...index, robots: [...index.robots, index.robots[0]!] };
    expect(itemsOf(more)).toHaveLength(itemsOf(index).length + 1);
  });

  it("가이드가 여럿이면 맨 앞의 것(가장 새것) 하나만 건다", () => {
    const [arm] = itemsOf(index);
    expect(arm!.guide).toBe(index.robots[0]!.guides[0]);
  });

  it("가장 나중에 보던 것부터 보이고, 본 것이 없으면 맨 위부터 보인다", () => {
    expect(latestOf([undefined, undefined, undefined])).toBe(0);
    // 앞의 것은 한국 시각으로 1월 1일 새벽 1시다
    const seen = ["2026-12-31T16:00:00Z", "2026-12-31T23:00:00+09:00", undefined];
    expect(latestOf(seen)).toBe(0);
    expect(latestOf([undefined, ...seen.slice(1)])).toBe(1);
  });
});

describe("글", () => {
  const [robot] = itemsOf(index) as [Item];
  const here = (step: string) => ({ step, at });

  it("시작 전에는 가이드의 이름과 단계 수를 보인다", () => {
    expect(wordsOf(robot, null, true)).toEqual({
      act: {
        label: "조립 시작",
        to: { robot: "boxarm", guide: "boxes", step: null },
        title: "상자 다섯",
        note: "4단계",
      },
      count: null,
      done: 0,
    });
  });

  it("하던 중이면 보던 단계로 이어 간다", () => {
    expect(wordsOf(robot, { here: here(second!.id), done: did(first!.id) }, true)).toEqual({
      act: {
        label: "이어서 하기",
        to: { robot: "boxarm", guide: "boxes", step: second!.id },
        title: second!.title,
        note: "상자 다섯",
      },
      count: { at: 2, all: 4 },
      done: 1 / 4,
    });
  });

  it("보던 단계가 없어진 판이면 아직 안 한 첫 단계로 간다", () => {
    const words = wordsOf(robot, { here: here("gone"), done: did("gone", first!.id) }, true);
    expect(words.act).toMatchObject({ to: { step: second!.id } });
    expect(words).toMatchObject({ count: { at: 2 }, done: 1 / 4 });
  });

  it("다 했으면 처음부터 다시 본다", () => {
    const done = did(...entry.steps.map(({ id }) => id));
    const words = wordsOf(robot, { here: here(entry.steps.at(-1)!.id), done }, true);
    expect(words).toMatchObject({ act: { label: "다시 보기", to: { step: null } }, done: 1 });
    expect(words.count).toEqual({ at: 4, all: 4 });
  });

  it("가이드가 없는 로봇과 아직 없는 지도는 없다고만 말한다", () => {
    expect(wordsOf({ ...robot, guide: null }, null, true).act).toBe("조립 가이드가 아직 없습니다");
    const map = { id: null, title: "전체 지도", guide: null };
    expect(wordsOf(map, null, false).act).toBe("전체 지도가 아직 없습니다");
    expect(wordsOf(map, null, true).act).toMatchObject({ label: "지도 열기", to: "map" });
  });
});

describe("설계와 견준 상태", () => {
  it.each([
    [entry, null, { kind: "same", text: "설계와 같음", at: entry.now.made_at }],
    [entry, entry.now.print, { kind: "same", text: "설계와 같음", at: entry.now.made_at }],
    [entry, "bbbb", { kind: "new", text: "새 설계로 바뀜", at: entry.now.made_at }],
    [
      { ...entry, state: { kind: "making" } },
      "bbbb",
      { kind: "making", text: "설계가 바뀌어 새로 만드는 중", at: null },
    ],
    [
      { ...entry, state: { kind: "differs", reason: "" } },
      entry.now.print,
      { kind: "differs", text: "설계와 다름, 고치는 중", at: null },
    ],
  ] as const)("%#", (guide, seen, said) => {
    expect(designOf(guide, seen)).toEqual(said);
  });

  it("때는 달, 날, 시각만 적는다", () => {
    const local = new Date(2026, 11, 31, 5, 51);
    expect(day(local.toISOString())).toBe("12월 31일 05:51");
  });
});

describe("움직임", () => {
  const start: Motion = { entered: 0, across: 0, down: 0, yaw: 0, night: 0, turned: 0 };
  const goal: Motion = { entered: 1, across: 0.4, down: -0.2, yaw: 1, night: 1, turned: 1 };

  it("장 사이가 길든 짧든 같은 때에 같은 자리에 있다", () => {
    const once = approach(start, goal, 0.2);
    let steps = start;
    for (let i = 0; i < 20; i++) steps = approach(steps, goal, 0.01) ?? goal;
    for (const key of Object.keys(goal) as (keyof Motion)[])
      expect(steps[key]).toBeCloseTo(once![key], 6);
  });

  it("다 오면 정확히 그 자리에 서고, 더 움직일 것이 없다고 알린다", () => {
    let [now, frames]: [Motion, number] = [start, 0];
    for (let next = approach(now, goal, 1 / 60); next; next = approach(now, goal, 1 / 60)) {
      now = next;
      frames++;
    }
    expect(now).toEqual(goal);
    // 3초 안에 멎는다. 멎지 않으면 가만히 있어도 계속 그린다
    expect(frames).toBeLessThan(180);
  });
});
