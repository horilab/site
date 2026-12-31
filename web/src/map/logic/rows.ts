// 흐름의 줄마다 무엇을 적나

import type { Loop, Row } from "../../contract/map";

export interface Told {
  /** 때를 적는다 */
  time: boolean;
  /** 설명을 적는다 */
  note: boolean;
}

/** 때는 0.1초 넘게 지났을 때만, 설명은 그 이름이 처음 나올 때만 적는다: 같은 말을 되풀이하지 않는다 */
export function toldOf(rows: Row[]): Told[] {
  const seen = new Set<string>();
  let last = -Infinity;
  return rows.map(({ at, name, note }) => {
    const told = { time: at - last >= 0.1, note: !!note && !seen.has(name) };
    if (told.time) last = at;
    seen.add(name);
    return told;
  });
}

/** 이 되풀이를 싸고 있는 되풀이의 수 */
export const depthOf = (loop: Loop, loops: Loop[]) =>
  loops.filter((one) => one !== loop && one.first <= loop.first && one.last >= loop.last).length;
