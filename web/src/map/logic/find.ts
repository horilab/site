// 이름으로 찾기: 도는 것, 꾸러미, 타입, 흐름을 한 칸에서 찾는다

import type { Map as Whole } from "../../contract/map";
import type { Spot } from "./spot";

export interface Hit {
  title: string;
  /** 무엇이고 어디에 있나 */
  where: string;
  spot: Spot;
}

const MOST = 40;

/** 이름이 같은 것, 앞이 맞는 것, 속에 든 것의 차례. 그 안에서는 짧은 것부터 */
export function find(map: Whole, text: string): Hit[] {
  const word = text.trim().toLowerCase();
  if (!word) return [];
  const rank = (title: string) => {
    const at = title.toLowerCase().indexOf(word);
    return at < 0 ? -1 : (at ? 1e4 : title.length === word.length ? 0 : 1e3) + title.length;
  };
  const found: (Hit & { rank: number })[] = [];
  const add = (title: string, where: string, spot: Spot) => {
    const place = rank(title);
    if (place >= 0) found.push({ title, where, spot, rank: place });
  };
  const { places, programs } = map.system;
  for (const { id, title, place } of programs)
    add(title, places.find((one) => one.id === place)!.title, { view: "system", program: id });
  for (const { id, title } of map.flows) add(title, "흐름", { view: "flow", flow: id });
  for (const { id, repo, title, types = [] } of map.code.packages) {
    add(title, `${repo} 꾸러미`, { view: "code", package: id, type: null });
    for (const type of types) add(type, `${repo}의 ${title}`, { view: "code", package: id, type });
  }
  return found.sort((a, b) => a.rank - b.rank).slice(0, MOST);
}
