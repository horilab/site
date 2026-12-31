// 메인의 목록: 묶음에 있는 로봇들과 전체 지도. 로봇을 더하는 일은 묶음 폴더를 더하는 일이고, 여기는 고치지 않는다.

import type { GuideEntry, Index, Robot } from "../../contract/index";

export interface Item {
  /** 로봇의 이름. 전체 지도는 null이다 */
  id: string | null;
  title: string;
  guide: GuideEntry | null;
}

export function itemsOf({ robots }: Index): Item[] {
  return [
    ...robots.map((robot) => ({ id: robot.id, title: robot.title, guide: guideOf(robot) })),
    { id: null, title: "전체 지도", guide: null },
  ];
}

/** 메인에 거는 가이드. 여럿이면 가장 새것 하나다 */
export const guideOf = ({ guides }: Robot): GuideEntry | null => guides[0] ?? null;

/** 처음에 보일 것: 가장 나중에 보던 것. seen은 목록의 차례대로 본 때 (RFC 3339)이고, 본 것이 없으면 맨 위다 */
export function latestOf(seen: (string | undefined)[]): number {
  const times = seen.map((at) => (at ? Date.parse(at) : 0));
  return times.indexOf(Math.max(...times));
}
