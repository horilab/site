// 묶음(3D와 단계)을 받아 온다. 서버와 묶음에 말하는 곳은 이 폴더뿐이다.

import { create } from "zustand";

import type { CodeInside } from "../contract/code";
import type { Guide } from "../contract/guide";
import type { Index } from "../contract/index";
import type { Map as Whole } from "../contract/map";
import type { Model } from "../contract/model";

/** 읽을 줄 아는 꼴의 번호 (server/src/types의 `…_FORMAT`) */
const INDEX_FORMAT = 1;
const MODEL_FORMAT = 1;
const GUIDE_FORMAT = 1;
const MAP_FORMAT = 1;

export interface ModelBundle {
  model: Model;
  /** `model.glb` */
  shapes: ArrayBuffer;
}

export interface GuideBundle {
  guide: Guide;
  /** `parts.glb`. 글이 먼저 보이게 다 받기를 기다리지 않고 건넨다 */
  shapes: Promise<ArrayBuffer>;
}

/** 지금 판을 가리키는 표 */
export const useIndex = create<{ index: Index | null }>(() => ({ index: null }));

export async function loadIndex(): Promise<void> {
  const index = await read<Index>("index.json", INDEX_FORMAT);
  // 그대로면 화면을 다시 그리지 않는다
  if (JSON.stringify(index) !== JSON.stringify(useIndex.getState().index))
    useIndex.setState({ index });
}

/** 표가 바뀌었다는 말을 듣고 다시 읽는다. 못 읽으면 앞의 것을 그대로 쓴다 */
export const refreshIndex = () => loadIndex().catch((error: unknown) => console.warn(error));

/** 메인에 세우는 로봇 하나. print는 판의 지문이다 */
export async function loadModel(robot: string, print: string): Promise<ModelBundle> {
  const folder = `${robot}/model/${print}`;
  const [model, shapes] = await Promise.all([
    read<Model>(`${folder}/model.json`, MODEL_FORMAT),
    bytes(`${folder}/model.glb`),
  ]);
  return { model, shapes };
}

/** 마지막에 받은 가이드. 메인이 한가할 때 받아 둔 것을 가이드가 그대로 쓴다 */
let last: { folder: string; bundle: Promise<GuideBundle> } | null = null;

/** 조립 가이드 하나. print는 판의 지문이다 */
export function loadGuide(robot: string, id: string, print: string): Promise<GuideBundle> {
  const folder = `${robot}/${id}/${print}`;
  if (last?.folder === folder) return last.bundle;
  const shapes = bytes(`${folder}/parts.glb`);
  const guide = read<Guide>(`${folder}/guide.json`, GUIDE_FORMAT);
  const made = (last = { folder, bundle: guide.then((guide) => ({ guide, shapes })) });
  // 받지 못한 것은 잊는다: 다시 열면 다시 받는다
  Promise.all([guide, shapes]).catch(() => {
    if (last === made) last = null;
  });
  return made.bundle;
}

/** 전체 지도: 구조, 코드의 전체 그림, 흐름 */
export const loadMap = (print: string) => read<Whole>(`map/${print}/map.json`, MAP_FORMAT);

/** 꾸러미마다의 속. 커서 따로 받는다 */
export const loadInside = (print: string) => read<CodeInside>(`map/${print}/code.json`, MAP_FORMAT);

async function read<T extends { format: number }>(path: string, format: number): Promise<T> {
  const found = (await (await get(path)).json()) as T;
  if (found.format !== format)
    throw new Error(`${path}의 꼴 번호가 ${found.format}이다. 화면이 아는 것은 ${format}이다`);
  return found;
}

const bytes = async (path: string) => (await get(path)).arrayBuffer();

async function get(path: string): Promise<Response> {
  const response = await fetch(`/bundles/${path}`);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response;
}
