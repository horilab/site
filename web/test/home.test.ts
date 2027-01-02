// 메인의 셈: 목록, 글, 움직임

import { describe, expect, it } from "vitest";

import type { Index } from "../src/contract/index";
import type { Stance } from "../src/contract/model";
import { designOf } from "../src/data/design";
import { type Item, itemsOf, latestOf } from "../src/home/logic/items";
import { approach, Body, type Motion } from "../src/home/logic/motion";
import { day, wordsOf } from "../src/home/logic/words";
import { index } from "./small";

const entry = index.robots[0]!.guides[0]!;
const [first, second] = entry.steps;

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

  it("시작 전에는 가이드의 이름과 단계 수를 보인다", () => {
    expect(wordsOf(robot, null, true)).toEqual({
      act: {
        label: "조립 시작",
        to: { robot: "boxarm", guide: "boxes", step: first!.id },
        title: "상자 다섯",
        note: "4단계",
      },
      count: null,
      done: 0,
    });
  });

  it("하던 중이면 보던 단계로 이어 간다", () => {
    expect(wordsOf(robot, { at: 1, left: 3 }, true)).toEqual({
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

  it("다 했으면 처음부터 다시 본다", () => {
    const words = wordsOf(robot, { at: 3, left: 0 }, true);
    expect(words).toMatchObject({ act: { label: "다시 보기", to: { step: first!.id } }, done: 1 });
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
    // 연 적이 없는 브라우저에는 앞 판이 없다
    [entry, "", { kind: "same", text: "설계와 같음", at: entry.now.made_at }],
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
  const start: Motion = { yaw: 0, night: 0, turned: 0 };
  const goal: Motion = { yaw: -2, night: 1, turned: 1 };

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

describe("로봇의 몸", () => {
  const start: Stance = { pose: [0, 0, 0] };
  const goal: Stance = { pose: [40, 30, -30], at: [40, 0, -10], turn: [0, 0, 20] };
  /** 장마다의 모습, 멎을 때까지 */
  const frames = (gap = 1 / 60): Stance[] => {
    const body = new Body(start, 3);
    const seen: Stance[] = [];
    while (body.step(goal, gap)) seen.push(body.stance);
    return seen;
  };
  const seen = frames();
  /** 첫 관절이 갈 길에서 간 만큼 */
  const gone = seen.map(({ pose }) => pose![0]! / goal.pose![0]!);

  it("장 사이가 길든 짧든 같은 때에 같은 자리에 있다", () => {
    const [once, often] = [new Body(start, 3), new Body(start, 3)];
    once.step(goal, 0.2);
    for (let i = 0; i < 20; i++) often.step(goal, 0.01);
    for (const key of ["pose", "at", "turn"] as const)
      often.stance[key]!.forEach((value, i) => expect(value).toBeCloseTo(once.stance[key]![i]!, 6));
  });

  it("관절이 저마다 흔들리지 않고 한 몸으로 간다", () => {
    for (const [k, { pose, at, turn }] of seen.slice(0, 120).entries())
      for (const [now, to] of [
        [pose![1]!, 30],
        [pose![2]!, -30],
        [at![0], 40],
        [turn![2], 20],
      ] as const)
        expect(now / to).toBeCloseTo(gone[k]!, 6);
  });

  it("천천히 떠나고, 지나치지 않고 멎는다", () => {
    const steps = gone.map((now, i) => now - (gone[i - 1] ?? 0));
    const most = Math.max(...steps);
    expect(steps[0]!).toBeLessThan(most / 4);
    expect(steps.every((step) => step >= 0)).toBe(true);
    expect(Math.max(...gone)).toBeLessThanOrEqual(1);
    expect(seen.at(-1)).toEqual(goal);
    expect(seen.length).toBeLessThan(180);
  });

  it("가다가 갈 곳이 바뀌어도 툭 꺾이지 않는다", () => {
    const body = new Body(start, 3);
    const at = () => body.stance.pose![0]!;
    for (let i = 0; i < 15; i++) body.step(goal, 1 / 60);
    const before = at();
    body.step(goal, 1 / 60);
    const speed = at() - before;
    const turned = at();
    body.step(start, 1 / 60);
    // 되돌아가라고 해도 가던 빠르기로 조금 더 가다 돌아선다
    expect(at() - turned).toBeGreaterThan(speed / 2);
  });

  it("움직임을 줄인 기기에서는 바로 선다", () => {
    const body = new Body(start, 3);
    body.step(goal, 0.1);
    body.rest(goal);
    expect(body.stance).toEqual(goal);
    expect(body.step(goal, 0.1)).toBe(false);
  });
});
