// 조립 가이드의 시험들이 같이 쓰는 것: 작은 묶음의 단계들과 그것을 여는 법

import type { Page } from "../../tools/src/chrome";
import type { GuideState } from "../src/contract/api";
import type { Step } from "../src/contract/guide";
import { guide, index } from "../test/small";
import { type Visit, visits } from "./visit";

export const SIZE = { width: 1200, height: 700 };
/** 그 크기에서 그림이 서는 자리 */
export const PICTURE = { x: 400, y: 90, width: 750, height: 480 };
export const TITLE = `document.querySelector("h1")?.textContent`;

export const GUIDE = `${guide.robot}/${guide.guide}`;
export const steps = guide.chapters.flatMap((chapter) => chapter.steps);
/** 단계 넷: 묶음 넣기, 누르고 견주기, 조이기, 뒤집어 선 잇기 */
export const [servo, lid, screw, lead] = steps as [Step, Step, Step, Step];

/** 하던 것이 있는 브라우저 */
export const kept = (state: Partial<GuideState>) => ({
  "site.progress": {
    state: {
      [GUIDE]: {
        seen: index.robots[0]!.guides[0]!.now.print,
        ...{ done: [], notes: [], asks: [], waiting: [] },
        ...state,
      },
    },
    version: 0,
  },
});

/** 시험마다 새 창에서 단계 하나를 연다 */
export function opens(): (step: Step, visit?: Visit) => Promise<Page> {
  const visit = visits(SIZE);
  return ({ id }, how) => visit(`${GUIDE}/${id}`, how);
}
