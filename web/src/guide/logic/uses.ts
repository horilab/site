// "이번에 쓰는 것" 한 줄의 글

import type { Use } from "../../contract/guide";

export interface UseWords {
  /** 크게 적는 것 */
  main: string;
  /** 그 밑에 작게 */
  sub: string | null;
  /** 둘 이상일 때만 센다 */
  count: number | null;
}

/** 나사, 너트, 공구는 규격이 앞에 크게 선다: 통에서 고를 때 보는 것이 규격이다 */
export function wordsOf({ kind, name, spec = null, count }: Use): UseWords {
  const [main, sub] = kind !== "part" && spec ? [spec, name] : [name, spec];
  return { main, sub, count: count > 1 ? count : null };
}
