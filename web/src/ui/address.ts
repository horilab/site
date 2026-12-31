// 이 사이트의 주소. 거는 것도 읽는 것도 여기 하나다.

export const HOME = "/";
export const MAP = "/map";
/** 조립 가이드의 한 단계. 단계가 없으면 보던 단계나 처음이다 */
export const GUIDE = "/:robot/:guide/:step?";

export function guideAt(robot: string, guide: string, step: string | null = null): string {
  return `/${robot}/${guide}${step ? `/${step}` : ""}`;
}
