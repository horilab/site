// 가이드마다 어디까지 했나. 저장 서버가 생기기 전까지는 이 브라우저에만 적는다.

import { create } from "zustand";
import { persist } from "zustand/middleware";

import type { GuideState } from "../contract/api";

export interface Kept extends GuideState {
  /** 마지막으로 연 판의 지문 */
  seen: string;
}

/** `<로봇>/<가이드>`마다 하나. 연 적이 없으면 없다 */
export type Progress = Partial<Record<string, Kept>>;

export const useProgress = create<Progress>()(persist(() => ({}), { name: "site.progress" }));

export const guideKey = (robot: string, guide: string) => `${robot}/${guide}`;
