// 메인에서 고른 것. 가이드에 다녀와도 그대로 남는다.

import { create } from "zustand";

interface Chosen {
  /** 목록에서 몇 번째 (0부터). 아직 고르지 않았으면 null이다 */
  at: number | null;
  /** 넘긴 쪽: 아래로 1, 위로 -1 */
  way: number;
}

export const useChosen = create<Chosen>(() => ({ at: null, way: 0 }));
