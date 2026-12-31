// 가이드마다 어디까지 했나: 완료, 보는 단계, 메모, 물음과 답.
//
// 원본은 저장 서버에 있고, 브라우저는 그것을 베낀 것과 아직 보내지 못한 것(waiting)을 갖는다. 서버가 꺼져 있어도 누른 것은
// 바로 보이고, 보내는 일은 link가 한다.

import { create } from "zustand";
import { persist } from "zustand/middleware";

import type { Done, DoneChange, DoneKind, GuideState, NoteChange } from "../contract/api";
import type { StepName } from "../contract/index";

/** 서버에 보낼 것 하나. door는 그것을 받는 문(`POST /api/…`)이다 */
export type Change = { door: "done"; sent: DoneChange } | { door: "note"; sent: NoteChange };

export interface Kept extends GuideState {
  /** 마지막으로 연 판의 지문. 연 적이 없으면 비어 있다 */
  seen: string;
  /** 아직 보내지 못한 것, 먼저 한 것부터 */
  waiting: Change[];
}

/** `<로봇>/<가이드>`마다 하나. 연 적이 없으면 없다 */
export type Progress = Partial<Record<string, Kept>>;

const KEY = "site.progress";
export const useProgress = create<Progress>()(persist(() => ({}), { name: KEY }));
// 다른 창에서 적은 것을 따라간다. 따라가지 않으면 이 창이 다음에 적을 때 그것을 지운다
addEventListener("storage", ({ key }) => {
  if (key === KEY) void useProgress.persist.rehydrate();
});

export const guideKey = (robot: string, guide: string) => `${robot}/${guide}`;

/** 연 적이 없는 가이드 */
export const NOTHING: Kept = { seen: "", done: [], notes: [], asks: [], waiting: [] };

function keep(guide: string, change: (kept: Kept) => Partial<Kept>): void {
  useProgress.setState((all) => {
    const kept = all[guide] ?? NOTHING;
    return { [guide]: { ...kept, ...change(kept) } };
  });
}

/** 이 판을 열었다 */
export const open = (guide: string, print: string) => keep(guide, () => ({ seen: print }));

/** 이 단계를 본다 */
export const look = (guide: string, step: string) =>
  keep(guide, () => ({ here: { step, at: now() } }));

/** 완료하거나, 취소하거나, 전부 풀고 처음부터 한다 */
export const mark = (guide: string, change: DoneKind) =>
  send(guide, { door: "done", sent: { key: crypto.randomUUID(), guide, change, at: now() } });

/** 단계에 메모를 적는다. 빈 글은 지운 것이다 */
export const write = (guide: string, step: string, text: string) =>
  send(guide, { door: "note", sent: { key: crypto.randomUUID(), guide, step, text, at: now() } });

function send(guide: string, change: Change): void {
  keep(guide, (kept) => ({
    ...applied(kept, change),
    waiting: [...kept.waiting.filter((other) => !replaces(change, other)), change],
  }));
}

/** 서버에 적힌 것이 왔다. 아직 보내지 못한 것은 그 위에 다시 얹고, 보는 단계는 나중 것이 맞다 */
export const arrive = (guide: string, state: GuideState) =>
  keep(guide, ({ waiting, here }) => {
    const { done, notes } = waiting.reduce<Pick<GuideState, "done" | "notes">>(
      (now, change) => applied(now, change),
      state,
    );
    const mine = here && (!state.here || Date.parse(here.at) > Date.parse(state.here.at));
    return { asks: state.asks, done, notes, here: mine ? here : state.here };
  });

/** 이 번호의 것을 서버가 받았다 */
export const sent = (guide: string, key: string) =>
  keep(guide, ({ waiting }) => ({ waiting: waiting.filter((one) => one.sent.key !== key) }));

/** 같은 단계의 메모를 이어 적는 동안에는 마지막 글만 남긴다 */
function replaces(change: Change, other: Change): boolean {
  return change.door === "note" && other.door === "note" && change.sent.step === other.sent.step;
}

/** 보낼 것 하나가 적힌 뒤의 모습 */
export function applied(
  state: Pick<GuideState, "done" | "notes">,
  change: Change,
): Pick<GuideState, "done" | "notes"> {
  const { done, notes } = state;
  const { at } = change.sent;
  if (change.door === "note") {
    const { step, text } = change.sent;
    const others = notes.filter((note) => note.step !== step);
    return { done, notes: text ? [...others, { step, text, at }] : others };
  }
  const { change: how } = change.sent;
  if (how.kind === "restart") return { done: [], notes };
  const others = done.filter(({ step }) => step !== how.step);
  return {
    done: how.kind === "done" ? [...others, { step: how.step, print: how.print, at }] : others,
    notes,
  };
}

type Named = Pick<StepName, "id" | "print">;

/** 이 판의 단계 가운데 한 것과 다시 볼 것 */
export interface Went {
  done: ReadonlySet<string>;
  /** 완료한 뒤 설계가 바뀌어 하는 일이 달라진 단계. 한 것으로 세지 않는다 */
  again: ReadonlySet<string>;
}

/** 완료한 때의 지문이 이 판의 것과 같아야 한 것이다 (서버의 work::changed와 같은 규칙) */
export function wentOver(steps: readonly Named[], done: readonly Done[]): Went {
  const prints = new Map(steps.map(({ id, print }) => [id, print]));
  const known = done.filter(({ step }) => prints.has(step));
  const [same, other] = [true, false].map(
    (is) =>
      new Set(
        known.filter(({ step, print }) => (print === prints.get(step)) === is).map((x) => x.step),
      ),
  );
  return { done: same!, again: other! };
}

/** 이어 할 자리와 남은 단계의 수 */
export interface Where {
  /** 몇 번째 단계 (0부터) */
  at: number;
  /** 아직 안 한 것과 다시 볼 것 */
  left: number;
  /** 그 가운데 다시 볼 것 */
  again: number;
}

/** 이어 할 자리는 보던 단계다. 그것이 이 판에서 없어졌으면 아직 안 한 첫 단계이고, 다 했으면 마지막 단계다 */
export function whereIn(
  steps: readonly Named[],
  { here, done }: Pick<GuideState, "here" | "done">,
): Where {
  const went = wentOver(steps, done);
  const left = steps.flatMap(({ id }, i) => (went.done.has(id) ? [] : [i]));
  const seen = here ? steps.findIndex(({ id }) => id === here.step) : 0;
  return {
    at: seen >= 0 ? seen : (left[0] ?? steps.length - 1),
    left: left.length,
    again: went.again.size,
  };
}

const now = () => new Date().toISOString();
