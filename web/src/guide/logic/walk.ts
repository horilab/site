// 가이드를 넘기는 차례: 장과 단계를 한 줄로 편다. 몇 번째인지는 적어 두지 않고 여기서 센다.

import type { Guide, Step, View } from "../../contract/guide";
import { startAtClearest } from "./sight";

/** 단계 하나와 그 자리 */
export interface Stop {
  step: Step;
  /** 몇 번째 장 (0부터) */
  chapter: number;
  /** 그 장에서 몇 번째 (1부터) */
  nth: number;
}

/** 장 하나. first번째 단계부터 last번째 단계까지다 (0부터) */
export interface Section {
  id: string;
  title: string;
  about: string;
  /** 앞의 장들과 이어지지 않는 장면이면 그것을 비추는 자리 */
  scene: View | null;
  first: number;
  last: number;
}

export interface Walk {
  stops: Stop[];
  sections: Section[];
}

export function walkOf({ chapters }: Guide): Walk {
  const stops: Stop[] = [];
  const sections = chapters.map(({ id, title, about, scene = null, steps }, chapter): Section => {
    const first = stops.length;
    steps.forEach((step, i) => stops.push({ step: startAtClearest(step), chapter, nth: i + 1 }));
    return { id, title, about, scene, first, last: stops.length - 1 };
  });
  return { stops, sections };
}

/** 장마다 이 가운데 몇이 들었나 (완료한 단계, 다시 볼 단계) */
export function countIn({ stops, sections }: Walk, ids: ReadonlySet<string>): number[] {
  return sections.map(
    ({ first, last }) => stops.slice(first, last + 1).filter(({ step }) => ids.has(step.id)).length,
  );
}
