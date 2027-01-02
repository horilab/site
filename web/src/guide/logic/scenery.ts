// 무엇을 세우고 어떤 색으로 칠하나.
//
// - 이미 조립된 것은 제 색을 옅게(pale), 이번에 조립할 것은 한 색(hot)으로 칠한다. 글을 안 읽어도 무엇이 들어가는지 보인다.
// - 앞에서 만든 묶음을 올리는 단계는 이번 것이 커서, 한 색으로 칠하지 않고 제 색에 굵은 띠를 두른다.
// - "실제 색"을 누르면 모두 제 색(own)이다.
// - 차례 화면은 그 장까지 조립된 모습이고, 그 장에서 붙는 것만 제 색이다. 따로 선 장면의 장은 저만 보인다.

import type { Guide, Step } from "../../contract/guide";
import type { Tone } from "../../draw/palette";
import type { Scenery } from "../../draw/stage";
import type { Walk } from "./walk";

export function sceneryOf(step: Step, before: Step | null, real: boolean): Scenery {
  const placed = new Map<string, Tone>(step.placed.map((id) => [id, real ? "own" : "pale"]));
  const own = real || step.joins === true;
  return {
    placed,
    step,
    moving: own ? "own" : "hot",
    band: own ? 3 : 2,
    view: step.view,
    from: step.flips && before ? before.view : null,
  };
}

/** 차례 화면. at은 몇 번째 장인가 */
export function sectionScenery({ stops, sections }: Walk, at: number, guide: Guide): Scenery {
  const { first, last, scene } = sections[at]!;
  const shown = (chapter: number) => (scene ? chapter === at : !sections[chapter]!.scene);
  const passing = new Set(guide.parts.filter((part) => part.passing).map((part) => part.id));
  const placed = new Map<string, Tone>();
  const put = (ids: readonly string[], tone: Tone) => {
    for (const id of ids) if (!passing.has(id) && placed.get(id) !== "own") placed.set(id, tone);
  };
  stops.slice(0, last + 1).forEach(({ step, chapter }, i) => {
    if (!shown(chapter)) return;
    put(step.placed, "pale");
    const added = [...step.moves.flatMap((move) => move.parts), ...(step.wires ?? [])];
    put(added, i < first ? "pale" : "own");
  });
  return { placed, step: null, moving: "own", band: 0, view: scene ?? guide.overview, from: null };
}
