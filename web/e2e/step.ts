// 단계 그림 하나만 띄우는 시험용 쪽. 끝에서 끝까지 시험과 그림 견주기가 쓰고, 만든 화면(dist)에는 들어가지 않는다.
//
//     /e2e/step.html?bundle=<로봇>/<가이드>/<지문>
//     window.site.show({ at, room, theme, time, without }) → 다 그리면 끝나는 약속

import { loadGuide } from "../src/data/bundle";
import { Frame } from "../src/draw/frame";
import type { Room } from "../src/draw/moment";
import type { Theme } from "../src/draw/palette";
import { Stage } from "../src/draw/stage";
import { sceneryOf } from "../src/guide/logic/scenery";
import { momentAt, still, timetable } from "../src/guide/logic/time";
import { walkOf } from "../src/guide/logic/walk";

interface Ask {
  /** 몇 번째 단계 (0부터) */
  at: number;
  room: Room;
  theme?: Theme;
  /** 움직임의 어디쯤 (0 ~ 1). 없으면 정지 그림 */
  time?: number;
  /** 빼고 그릴 부품 (그림이 이것을 알아채는지 볼 때). "*"면 서 있는 것을 모두 뺀다 (이번 것이 얼마나 가려지는지 볼 때) */
  without?: string;
  real?: boolean;
}

declare global {
  interface Window {
    site: { show(ask: Ask): Promise<void>; ready: boolean; steps: number };
  }
}

const [robot, id, print] = new URLSearchParams(location.search).get("bundle")!.split("/");
const { guide, shapes } = await loadGuide(robot!, id!, print!);
const { stops } = walkOf(guide);
const frame = new Frame(document.getElementById("root")!);
const [stage] = await Promise.all([
  Stage.open(frame.renderer, await shapes, guide.parts),
  frame.ready,
]);
stage.setWhole(true);

async function show({ at, room, theme = "light", time, without, real = false }: Ask) {
  const { step } = stops[at]!;
  const scenery = sceneryOf(step, stops[at - 1]?.step ?? null, real);
  if (without)
    scenery.placed = new Map([...scenery.placed].filter(([id]) => ![id, "*"].includes(without)));
  const table = timetable(step);
  const t = table.apart + (time ?? 0) * (table.end - table.apart);
  stage.setTheme(theme);
  stage.resize(room, frame.ratio);
  stage.set(scenery);
  stage.place(time === undefined ? still(step) : momentAt(step, table, t));
  await new Promise<void>((done) => {
    frame.onFinished = done;
    frame.show(stage);
  });
}
window.site = { show, ready: true, steps: stops.length };
