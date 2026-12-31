// 단계 그림 하나만 띄우는 시험용 쪽. 끝에서 끝까지 시험과 그림 견주기가 쓰고, 만든 화면(dist)에는 들어가지 않는다.
//
//     /e2e/step.html?bundle=<로봇>/<가이드>/<지문>
//     window.site.show({ at, room, theme, time, without }) → 다 그리면 끝나는 약속

import { StrictMode, useCallback, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";

import { type GuideBundle, loadGuide } from "../src/data/bundle";
import type { Room } from "../src/draw/moment";
import type { Theme } from "../src/draw/palette";
import { sceneryOf } from "../src/guide/logic/scenery";
import { startAtClearest } from "../src/guide/logic/sight";
import { momentAt, still, timetable } from "../src/guide/logic/time";
import { Picture } from "../src/guide/Picture";

interface Ask {
  /** 몇 번째 단계 (0부터) */
  at: number;
  room: Room;
  theme?: Theme;
  /** 움직임의 어디쯤 (0 ~ 1). 없으면 정지 그림 */
  time?: number;
  /** 빼고 그릴 부품 (그림이 이것을 알아채는지 볼 때) */
  without?: string;
  real?: boolean;
}

declare global {
  interface Window {
    site: { show(ask: Ask): Promise<void>; ready: boolean; steps: number };
  }
}

function Page({ guide, shapes }: GuideBundle) {
  const steps = useMemo(
    () => guide.chapters.flatMap((chapter) => chapter.steps).map(startAtClearest),
    [guide],
  );
  const [asked, setAsked] = useState<{ ask: Ask; done: () => void } | null>(null);
  useEffect(() => {
    window.site = {
      show: (ask) => new Promise((done) => setAsked({ ask, done })),
      ready: true,
      steps: steps.length,
    };
  }, [steps]);

  const scene = useMemo(() => {
    const step = asked && steps[asked.ask.at];
    if (!asked || !step) return null;
    const { ask } = asked;
    const scenery = sceneryOf(step, steps[ask.at - 1] ?? null, ask.real ?? false);
    if (ask.without)
      scenery.placed = new Map([...scenery.placed].filter(([id]) => id !== ask.without));
    const table = timetable(step);
    const t = table.apart + (ask.time ?? 0) * (table.end - table.apart);
    return { scenery, moment: ask.time === undefined ? still(step) : momentAt(step, table, t) };
  }, [asked, steps]);
  const finished = useCallback(() => asked?.done(), [asked]);

  if (!asked || !scene) return null;
  return (
    <Picture
      parts={guide.parts}
      shapes={shapes}
      scenery={scene.scenery}
      moment={scene.moment}
      room={asked.ask.room}
      theme={asked.ask.theme ?? "light"}
      whole
      onFinished={finished}
    />
  );
}

const [robot, id, print] = new URLSearchParams(location.search).get("bundle")!.split("/");
const bundle = await loadGuide(robot!, id!, print!);
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Page {...bundle} />
  </StrictMode>,
);
