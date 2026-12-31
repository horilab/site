// 보고 있는 판이 지금 설계의 것인가. 메인과 가이드가 같은 말을 쓴다

import type { GuideEntry } from "../contract/index";

export interface Design {
  kind: "same" | "new" | "making" | "differs";
  text: string;
  /** 이 설계가 마지막으로 바뀐 때 (RFC 3339) */
  at: string | null;
}

/** seen은 견줄 판의 지문이다: 메인에서는 이 브라우저가 마지막으로 연 판, 가이드에서는 열어 둔 판. 연 적이 없으면 비어 있다 */
export function designOf({ now, state }: GuideEntry, seen: string): Design {
  if (state.kind === "making")
    return { kind: "making", text: "설계가 바뀌어 새로 만드는 중", at: null };
  if (state.kind === "differs")
    return { kind: "differs", text: "설계와 다름, 고치는 중", at: null };
  return !seen || seen === now.print
    ? { kind: "same", text: "설계와 같음", at: now.made_at }
    : { kind: "new", text: "새 설계로 바뀜", at: now.made_at };
}
