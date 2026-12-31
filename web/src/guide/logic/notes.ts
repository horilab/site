// 메모를 한 번에 옮길 글로 모은다

import type { Note } from "../../contract/api";
import type { Walk } from "./walk";

/** 가이드의 차례대로 장, 제목, 단계의 이름과 메모. 이 판에서 없어진 단계의 메모는 이름만 적어 뒤에 둔다 */
export function gathered({ stops, sections }: Walk, notes: readonly Note[]): string {
  const at = (step: string) => stops.findIndex((stop) => stop.step.id === step);
  const place = (step: string) => (at(step) < 0 ? stops.length : at(step));
  return notes
    .toSorted((a, b) => place(a.step) - place(b.step))
    .map(({ step, text }) => {
      const stop = stops[at(step)];
      const where = stop ? `${sections[stop.chapter]!.title} · ${stop.step.title} (${step})` : step;
      return `${where}\n${text}`;
    })
    .join("\n\n");
}
