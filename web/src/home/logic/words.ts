// 메인의 글: 고른 것에서 지금 할 수 있는 일, 어디까지 했나, 3D와 가이드가 지금 설계의 것인가

import type { GuideEntry } from "../../contract/index";
import type { Item } from "./items";

/** 누르면 가는 단추와 그 옆의 글 */
export interface Act {
  label: string;
  /** 가이드의 한 단계나 전체 지도 */
  to: { robot: string; guide: string; step: string } | "map";
  title: string;
  note: string;
}

export interface Words {
  /** 단추. 할 수 있는 일이 없으면 그 까닭을 적은 글이다 */
  act: Act | string;
  /** 보던 단계의 차례 / 전체 */
  count: { at: number; all: number } | null;
  /** 완료한 몫 (0 ~ 1) */
  done: number;
}

/** 이 가이드에서 이어 할 자리와 아직 안 한 단계의 수 */
export interface Went {
  /** 몇 번째 단계 (0부터) */
  at: number;
  left: number;
}

/** went는 가이드를 연 적이 없으면 null이다 */
export function wordsOf({ id, guide }: Item, went: Went | null, hasMap: boolean): Words {
  const only = (act: Act | string): Words => ({ act, count: null, done: 0 });
  if (id === null)
    return only(
      hasMap
        ? { label: "지도 열기", to: "map", title: "기기와 프로그램이", note: "이어지는 모습" }
        : "전체 지도가 아직 없습니다",
    );
  if (!guide) return only("조립 가이드가 아직 없습니다");

  const { title, steps } = guide;
  const to = (at: number) => ({ robot: id, guide: guide.id, step: steps[at]!.id });
  if (!went) return only({ label: "조립 시작", to: to(0), title, note: `${steps.length}단계` });
  const { at, left } = went;
  return {
    act: left
      ? { label: "이어서 하기", to: to(at), title: steps[at]!.title, note: title }
      : { label: "다시 보기", to: to(0), title, note: "다 조립했습니다" },
    count: { at: at + 1, all: steps.length },
    done: 1 - left / steps.length,
  };
}

export interface Design {
  kind: "same" | "new" | "making" | "differs";
  text: string;
  /** 이 설계가 마지막으로 바뀐 때 (RFC 3339) */
  at: string | null;
}

/** 설계와 견준 상태. seen은 이 브라우저가 마지막으로 연 판의 지문이다 */
export function designOf({ now, state }: GuideEntry, seen: string | null): Design {
  if (state.kind === "making")
    return { kind: "making", text: "설계가 바뀌어 새로 만드는 중", at: null };
  if (state.kind === "differs")
    return { kind: "differs", text: "설계와 다름, 고치는 중", at: null };
  return seen === null || seen === now.print
    ? { kind: "same", text: "설계와 같음", at: now.made_at }
    : { kind: "new", text: "새 설계로 바뀜", at: now.made_at };
}

/** 12월 31일 05:51 */
export function day(at: string): string {
  const when = new Date(at);
  const two = (n: number) => String(n).padStart(2, "0");
  const time = `${two(when.getHours())}:${two(when.getMinutes())}`;
  return `${when.getMonth() + 1}월 ${when.getDate()}일 ${time}`;
}
