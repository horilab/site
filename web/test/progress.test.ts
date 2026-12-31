// @vitest-environment happy-dom
// 진행: 완료, 메모, 보는 단계, 아직 보내지 못한 것, 이어 할 자리

import { beforeEach, describe, expect, it } from "vitest";

import {
  applied,
  guideKey,
  type Kept,
  look,
  mark,
  open,
  useProgress,
  wentOver,
  whereIn,
  write,
} from "../src/data/progress";

const GUIDE = guideKey("boxarm", "boxes");
const OTHER = guideKey("boxarm", "other");
const kept = (guide = GUIDE): Kept => useProgress.getState()[guide]!;
const done = () => kept().done.map(({ step }) => step);
const finish = (step: string) => mark(GUIDE, { kind: "done", step, print: `print-${step}` });

beforeEach(() => useProgress.setState({}, true));

describe("완료", () => {
  it("누르면 완료이고, 다시 누르면 취소다", () => {
    finish("a");
    finish("b");
    expect(done()).toEqual(["a", "b"]);
    expect(kept().done[0]).toMatchObject({ print: "print-a" });
    mark(GUIDE, { kind: "undone", step: "a" });
    expect(done()).toEqual(["b"]);
  });

  it("전부 풀어도 메모와 보던 단계는 남는다", () => {
    finish("a");
    write(GUIDE, "a", "글");
    look(GUIDE, "b");
    mark(GUIDE, { kind: "restart" });
    expect(kept()).toMatchObject({
      done: [],
      notes: [{ step: "a", text: "글" }],
      here: { step: "b" },
    });
  });

  it("두 번 완료해도 하나다", () => {
    finish("a");
    finish("a");
    expect(done()).toEqual(["a"]);
  });
});

describe("메모", () => {
  it("단계마다 하나이고, 비우면 없어진다", () => {
    write(GUIDE, "a", "처음");
    write(GUIDE, "b", "다른 단계");
    write(GUIDE, "a", "고침");
    expect(kept().notes.map(({ step, text }) => [step, text])).toEqual([
      ["b", "다른 단계"],
      ["a", "고침"],
    ]);
    write(GUIDE, "a", "");
    expect(kept().notes.map(({ step }) => step)).toEqual(["b"]);
  });
});

describe("아직 보내지 못한 것", () => {
  it("누른 차례대로 모이고, 번호가 모두 다르다", () => {
    finish("a");
    mark(GUIDE, { kind: "undone", step: "a" });
    finish("a");
    const { waiting } = kept();
    expect(waiting.map(({ sent }) => ("change" in sent ? sent.change.kind : "note"))).toEqual([
      "done",
      "undone",
      "done",
    ]);
    expect(new Set(waiting.map(({ sent }) => sent.key)).size).toBe(3);
    expect(waiting.every(({ sent }) => sent.guide === GUIDE && Date.parse(sent.at) > 0)).toBe(true);
  });

  it("글자를 칠 때마다 쌓이지 않고 단계마다 마지막 글만 남는다", () => {
    for (const text of ["나", "나사", "나사가"]) write(GUIDE, "a", text);
    write(GUIDE, "b", "다른 단계");
    expect(kept().waiting.map(({ sent }) => "text" in sent && sent.text)).toEqual([
      "나사가",
      "다른 단계",
    ]);
  });

  it("다시 처음부터 적용하면 지금 모습이 된다: 서버가 받을 것과 화면이 같다", () => {
    finish("a");
    write(GUIDE, "a", "글");
    finish("b");
    mark(GUIDE, { kind: "undone", step: "a" });
    write(GUIDE, "c", "또");
    const { waiting, done, notes } = kept();
    const empty = { done: [], notes: [], asks: [] };
    const replayed = waiting.reduce((state, change) => ({ ...state, ...applied(state, change) }), {
      ...empty,
    } as Parameters<typeof applied>[0]);
    expect(replayed).toEqual({ ...empty, done, notes });
  });

  it("가이드끼리 섞이지 않는다", () => {
    finish("a");
    open(OTHER, "bbbb");
    expect(kept(OTHER)).toMatchObject({ seen: "bbbb", done: [], waiting: [] });
    expect(done()).toEqual(["a"]);
  });
});

describe("브라우저에 남기", () => {
  it("적은 것은 이 브라우저에 남고, 다른 창에서 적은 것을 따라간다", async () => {
    finish("a");
    const saved = JSON.parse(localStorage.getItem("site.progress")!) as { state: object };
    expect(saved.state).toMatchObject({ [GUIDE]: { done: [{ step: "a" }] } });

    const theirs = { state: { [GUIDE]: { ...kept(), done: [] } }, version: 0 };
    localStorage.setItem("site.progress", JSON.stringify(theirs));
    dispatchEvent(new StorageEvent("storage", { key: "site.progress" }));
    await Promise.resolve();
    expect(done()).toEqual([]);
  });
});

describe("이어 할 자리", () => {
  const steps = ["a", "b", "c"].map((id) => ({ id, print: `print-${id}` }));
  const at = "2026-12-31T19:00:00+09:00";
  const did = (...ids: string[]) => ids.map((step) => ({ step, print: `print-${step}`, at }));

  it("보던 단계이고, 연 적이 없으면 처음이다", () => {
    const here = { step: "c", at };
    expect(whereIn(steps, { here, done: did("a") })).toEqual({ at: 2, left: 2, again: 0 });
    expect(whereIn(steps, { done: [] })).toEqual({ at: 0, left: 3, again: 0 });
  });

  it("보던 단계가 이 판에서 없어졌으면 아직 안 한 첫 단계다", () => {
    const here = { step: "gone", at };
    expect(whereIn(steps, { here, done: did("gone", "a") })).toMatchObject({ at: 1, left: 2 });
    expect(whereIn(steps, { here, done: did("a", "b", "c") })).toMatchObject({ at: 2, left: 0 });
  });

  it("완료한 뒤 설계가 바뀐 단계는 한 것이 아니라 다시 볼 것이다", () => {
    const done = [...did("a", "gone"), { step: "b", print: "앞 판의 지문", at }];
    expect(wentOver(steps, done)).toEqual({ done: new Set(["a"]), again: new Set(["b"]) });
    expect(whereIn(steps, { done })).toEqual({ at: 0, left: 2, again: 1 });
    // 다시 완료하면 한 것이다
    expect(wentOver(steps, did("a", "b"))).toEqual({
      done: new Set(["a", "b"]),
      again: new Set(),
    });
  });
});
