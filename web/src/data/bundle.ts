// 묶음을 받아 온다. 서버와 묶음에 말하는 곳은 이 폴더뿐이다.

import type { Guide } from "../contract/guide";

/** 읽을 줄 아는 `guide.json`의 꼴 번호 (server/src/types/guide.rs의 GUIDE_FORMAT) */
const GUIDE_FORMAT = 1;

export interface GuideBundle {
  guide: Guide;
  /** `parts.glb` */
  shapes: ArrayBuffer;
}

/** 가이드 한 판을 받는다. folder는 `horibot/season-2/<지문>` */
export async function loadGuide(folder: string): Promise<GuideBundle> {
  const [guide, shapes] = await Promise.all([
    get(`/bundles/${folder}/guide.json`).then((r) => r.json() as Promise<Guide>),
    get(`/bundles/${folder}/parts.glb`).then((r) => r.arrayBuffer()),
  ]);
  if (guide.format !== GUIDE_FORMAT) {
    throw new Error(
      `${folder}의 꼴 번호가 ${guide.format}이다. 화면이 아는 것은 ${GUIDE_FORMAT}이다`,
    );
  }
  return { guide, shapes };
}

async function get(url: string): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response;
}
