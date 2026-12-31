// 보고 있는 판이 지금 설계(지도면 지금 코드)의 것인가. 화면마다 같은 말을 쓴다

import type { GuideEntry } from "../contract/index";

export interface Design {
  kind: "same" | "new" | "making" | "differs";
  text: string;
  /** 이 설계가 마지막으로 바뀐 때 (RFC 3339) */
  at: string | null;
}

const WORDS = {
  guide: {
    same: "설계와 같음",
    new: "새 설계로 바뀜",
    making: "설계가 바뀌어 새로 만드는 중",
    differs: "설계와 다름, 고치는 중",
  },
  map: {
    same: "지금 코드와 같음",
    new: "새로 그림",
    making: "코드가 바뀌어 새로 그리는 중",
    differs: "지금 코드와 다름, 고치는 중",
  },
};

/** seen은 견줄 판의 지문이다: 메인에서는 이 브라우저가 마지막으로 연 판, 그 화면에서는 열어 둔 판. 연 적이 없으면 비어 있다 */
export function designOf(
  { now, state }: Pick<GuideEntry, "now" | "state">,
  seen: string,
  of: keyof typeof WORDS = "guide",
): Design {
  const say = (kind: Design["kind"], at: string | null) => ({ kind, text: WORDS[of][kind], at });
  if (state.kind !== "same") return say(state.kind, null);
  return say(!seen || seen === now.print ? "same" : "new", now.made_at);
}

/** 어긋나 있을 때 화면 위에 적을 말 */
export const toldOf = ({ kind, text }: Design) =>
  kind === "making" || kind === "differs" ? { text, making: kind === "making" } : null;
