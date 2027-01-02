// 넘기는 차례와 글: 장과 단계 세기, 차례 화면의 장면, 쓰는 것과 메모의 글

import { describe, expect, it } from "vitest";

import type { Step } from "../src/contract/guide";
import { gathered } from "../src/guide/logic/notes";
import { sectionScenery } from "../src/guide/logic/scenery";
import { wordsOf } from "../src/guide/logic/uses";
import { countIn, walkOf } from "../src/guide/logic/walk";
import { guide } from "./small";

const walk = walkOf(guide);
const ids = walk.stops.map(({ step }) => step.id);

describe("차례", () => {
  it("장을 이어 한 줄로 펴고, 장마다 처음과 끝을 안다", () => {
    expect(ids).toEqual(["servo-into-base", "lid-on-servo", "lid-screw", "lead-to-base"]);
    expect(walk.sections.map(({ title, first, last }) => [title, first, last])).toEqual([
      ["아래", 0, 1],
      ["위", 2, 3],
    ]);
    expect(walk.stops.map(({ chapter, nth }) => [chapter, nth])).toEqual([
      [0, 1],
      [0, 2],
      [1, 1],
      [1, 2],
    ]);
  });

  it("장마다 완료한 수를 센다", () => {
    expect(countIn(walk, new Set())).toEqual([0, 0]);
    expect(countIn(walk, new Set([ids[0]!, ids[1]!, ids[3]!, "gone"]))).toEqual([2, 1]);
  });
});

describe("차례 화면의 장면", () => {
  it("그 장까지 조립된 모습이고, 그 장에서 붙는 것만 제 색이다", () => {
    expect([...sectionScenery(walk, 0, guide).placed]).toEqual([
      ["base", "pale"],
      ["servo", "own"],
      ["lid", "own"],
    ]);
    const { placed, step, view } = sectionScenery(walk, 1, guide);
    expect(Object.fromEntries(placed)).toEqual({
      base: "pale",
      servo: "pale",
      lid: "pale",
      screw: "own",
      lead: "own",
    });
    expect(step).toBeNull();
    expect(view).toBe(guide.overview);
  });

  it("따로 선 장면의 장은 저만 제 자리에서 보이고, 다른 장의 그림에는 들지 않는다", () => {
    const [bottom, top] = guide.chapters;
    const scene = { ...guide.overview, width: 10 };
    const bare = { ...top!, steps: top!.steps.map((step) => ({ ...step, placed: [] })) };
    const apart = walkOf({ ...guide, chapters: [{ ...bottom!, scene }, bare] });
    const first = sectionScenery(apart, 0, guide);
    expect(first.view).toBe(scene);
    expect([...first.placed.keys()]).toEqual(["base", "servo", "lid"]);
    const second = sectionScenery(apart, 1, guide);
    expect(second.view).toBe(guide.overview);
    expect([...second.placed.keys()]).toEqual(["screw", "lead"]);
  });

  it("어느 단계에서만 잠깐 보이는 것은 넣지 않는다", () => {
    const parts = guide.parts.map((part) => ({ ...part, passing: part.id === "lid" }));
    expect(sectionScenery(walk, 1, { ...guide, parts }).placed.has("lid")).toBe(false);
  });
});

describe("글", () => {
  it("나사와 공구는 규격을 크게, 부품은 이름을 크게 적는다", () => {
    const uses = walk.stops[2]!.step.uses;
    expect(uses.map(wordsOf)).toEqual([
      { main: "M3 × 8", sub: "볼트", count: null },
      { main: "2 mm", sub: "육각렌치", count: null },
    ]);
    const part = { kind: "part", name: "베어링", spec: "안쪽 60", count: 2 } as const;
    expect(wordsOf(part)).toEqual({ main: "베어링", sub: "안쪽 60", count: 2 });
    expect(wordsOf({ kind: "nut", name: "너트", count: 4 })).toMatchObject({
      main: "너트",
      sub: null,
    });
  });

  it("메모는 적은 차례와 상관없이 가이드의 차례로 모으고, 없어진 단계의 것은 뒤에 남긴다", () => {
    const note = (step: string, text: string) => ({ step, text, at: "" });
    const notes = [note("gone", "다"), note("lid-screw", "나"), note("servo-into-base", "가")];
    expect(gathered(walk, notes)).toBe(
      "아래 · 서보 넣기 (servo-into-base)\n가\n\n위 · 뚜껑 조이기 (lid-screw)\n나\n\ngone\n다",
    );
  });
});

describe("정지 그림에서 꽂을 나사", () => {
  it("차례를 펼 때 이미 골라 둔다: 화면마다 따로 고르지 않는다", () => {
    const screw = guide.chapters[1]!.steps[0]!;
    const turns = [-10, 10].map((x, moves) => ({
      ...screw.tool!.turns[0]!,
      at: [x, 0, 25] as [number, number, number],
      moves,
    }));
    const two: Step = {
      ...screw,
      moves: [screw.moves[0]!, screw.moves[0]!],
      tool: { ...screw.tool!, turns },
    };
    const [first] = walkOf({
      ...guide,
      chapters: [{ ...guide.chapters[1]!, steps: [two] }],
    }).stops[0]!.step.tool!.turns;
    // 팔은 오른쪽으로 뻗는다
    expect(first!.at[0]).toBe(10);
  });
});
