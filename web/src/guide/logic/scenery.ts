// 단계 하나에서 무엇이 회색이고 무엇이 파랑인가.
//
// - 이미 조립된 것은 제 색을 옅게(pale), 이번에 조립할 것은 한 색(hot)으로 칠한다. 글을 안 읽어도 무엇이 들어가는지 보인다.
// - 앞에서 만든 묶음을 올리는 단계는 이번 것이 커서, 한 색으로 칠하지 않고 제 색에 굵은 띠를 두른다.
// - "실제 색"을 누르면 모두 제 색(own)이다.

import type { Step } from "../../contract/guide";
import type { Tone } from "../../draw/palette";
import type { Scenery } from "../../draw/stage";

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
