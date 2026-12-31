// 묶음(3D와 단계)을 받아 온다. 서버와 묶음에 말하는 곳은 이 폴더뿐이다.

import type { Guide } from "../contract/guide";
import type { Index } from "../contract/index";
import type { Model } from "../contract/model";

/** 읽을 줄 아는 꼴의 번호 (server/src/types의 `…_FORMAT`) */
const INDEX_FORMAT = 1;
const MODEL_FORMAT = 1;
const GUIDE_FORMAT = 1;

export interface ModelBundle {
  model: Model;
  /** `model.glb` */
  shapes: ArrayBuffer;
}

export interface GuideBundle {
  guide: Guide;
  /** `parts.glb` */
  shapes: ArrayBuffer;
}

/** 지금 판을 가리키는 표 */
export const loadIndex = () => read<Index>("index.json", INDEX_FORMAT);

/** 메인에 세우는 로봇 하나. print는 판의 지문이다 */
export async function loadModel(robot: string, print: string): Promise<ModelBundle> {
  const folder = `${robot}/model/${print}`;
  const [model, shapes] = await Promise.all([
    read<Model>(`${folder}/model.json`, MODEL_FORMAT),
    bytes(`${folder}/model.glb`),
  ]);
  return { model, shapes };
}

/** 조립 가이드 하나. print는 판의 지문이다 */
export async function loadGuide(robot: string, id: string, print: string): Promise<GuideBundle> {
  const folder = `${robot}/${id}/${print}`;
  const [guide, shapes] = await Promise.all([
    read<Guide>(`${folder}/guide.json`, GUIDE_FORMAT),
    bytes(`${folder}/parts.glb`),
  ]);
  return { guide, shapes };
}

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
