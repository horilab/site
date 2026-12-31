// 창의 어디에 그리나: 화면에 비워 둔 자리(spot)를 그림판(home)에서 잰 자리로 바꾼다.

import type { Area } from "./moment";

/** 아직 펼쳐지지 않은 자리면 null이다 */
export function areaOf(home: Element, spot: Element): Area | null {
  const { width, height, x, y } = home.getBoundingClientRect();
  const { left, right, top, bottom } = spot.getBoundingClientRect();
  if (right <= left || bottom <= top) return null;
  return { width, height, left: left - x, right: right - x, top: top - y, bottom: bottom - y };
}
