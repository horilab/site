// 그림이 글 쪽으로 사라지는 자리. 물체를 돌리거나 키워도 글과 단추를 가리지 않게 한다.

import type { Area, Room } from "../../draw/moment";

/** 글이 그림의 왼쪽에 있는 배치에서는 그림이 이만큼은 오른쪽에서 시작한다 (화면 폭의 몫) */
const BESIDE = 0.1;
/** 사라지지 않는 쪽 */
const NEVER = [-2, -1] as const;

/** open: 글이 그림과 겹쳐도 되는 화면 (차례) */
export function roomOf(area: Area, scale: number, open: boolean): Room {
  const left = area.left / area.width;
  const under = 1 - area.bottom / area.height;
  return {
    ...area,
    scale,
    fadeLeft: !open && left > BESIDE ? [left - 0.05, left - 0.005] : NEVER,
    fadeBottom: open ? NEVER : [under - 0.035, under],
    fadeTop: open ? [0, 0.001] : [0.066, 0.125],
  };
}
