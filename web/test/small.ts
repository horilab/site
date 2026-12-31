// 시험이 쓰는 작은 선반 (fixtures/small, `corepack pnpm small`로 만든다)

import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import type { CodeInside } from "../src/contract/code";
import type { Guide, Step } from "../src/contract/guide";
import type { Index } from "../src/contract/index";
import type { Map as Whole } from "../src/contract/map";
import type { Model } from "../src/contract/model";

const SHELF = resolve(import.meta.dirname, "../../fixtures/small");

const json = (path: string): unknown => JSON.parse(readFileSync(join(SHELF, path), "utf8"));
const bytes = (path: string) => new Uint8Array(readFileSync(join(SHELF, path))).buffer;

export const index = json("index.json") as Index;
const [arm, car] = index.robots;
const GUIDE = `boxarm/boxes/${arm!.guides[0]!.now.print}`;

export const guide = json(`${GUIDE}/guide.json`) as Guide;
export const shapes = (): ArrayBuffer => bytes(`${GUIDE}/parts.glb`);

/** 메인에 세우는 상자 팔(관절 둘)과 상자 차(관절 없음) */
export const models = {
  arm: {
    model: json(`boxarm/model/${arm!.model.print}/model.json`) as Model,
    shapes: () => bytes(`boxarm/model/${arm!.model.print}/model.glb`),
  },
  car: {
    model: json(`boxcar/model/${car!.model.print}/model.json`) as Model,
    shapes: () => bytes(`boxcar/model/${car!.model.print}/model.glb`),
  },
};

/** 전체 지도: 작은 레포 둘 */
const MAP = `map/${index.map!.now.print}`;
export const map = json(`${MAP}/map.json`) as Whole;
export const inside = json(`${MAP}/code.json`) as CodeInside;

export function step(id: string): Step {
  const found = guide.chapters.flatMap((chapter) => chapter.steps).find((one) => one.id === id);
  if (!found) throw new Error(`작은 묶음에 단계 ${id}가 없다`);
  return found;
}
