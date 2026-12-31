// 지도에서 보는 자리와 그 주소
//
//     /map                                    구조 전체
//     /map/system/<도는 것>                    구조에서 고른 것
//     /map/code                               코드 전체
//     /map/code/<레포>/<꾸러미>/<타입>            꾸러미나 타입
//     /map/flow/<흐름>                         흐름 하나

export type Spot =
  | { view: "system"; program: string | null }
  | { view: "code"; package: string | null; type: string | null }
  | { view: "flow"; flow: string | null };

export type View = Spot["view"];

/** path는 주소에서 `/map/` 뒤다 */
export function spotOf(path: string): Spot {
  const [view, a, b, c] = path.split("/").map(decodeURIComponent);
  if (view === "code") return { view, package: a && b ? `${a}/${b}` : null, type: c || null };
  if (view === "flow") return { view, flow: a || null };
  return { view: "system", program: a || null };
}

export function pathOf(spot: Spot): string {
  const parts = {
    system: () => (spot.view === "system" && spot.program ? ["system", spot.program] : []),
    code: () =>
      spot.view === "code"
        ? ["code", ...(spot.package?.split("/") ?? []), ...(spot.type ? [spot.type] : [])]
        : [],
    flow: () => (spot.view === "flow" ? ["flow", ...(spot.flow ? [spot.flow] : [])] : []),
  }[spot.view]();
  return ["/map", ...parts.map(encodeURIComponent)].join("/");
}

/** 한 단계 위. 맨 위면 null이다 */
export function above(spot: Spot): Spot | null {
  if (spot.view === "code") {
    if (spot.type) return { ...spot, type: null };
    return spot.package ? { ...spot, package: null } : null;
  }
  if (spot.view === "system") return spot.program ? { ...spot, program: null } : null;
  return null;
}
