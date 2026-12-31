// 3D 칸. 그림은 화면 전체에 깔리고, 물체는 비워 둔 자리(spot)에 선다. 그 위에 선과 이름표가 얹힌다.

import { useEffect, useRef } from "react";
import { useStore } from "zustand";

import type { Bench } from "./bench";

interface SceneProps {
  bench: Bench;
  /** 차례 화면이면 물체가 더 넓게 선다 */
  toc: boolean;
}

export function Scene({ bench, toc }: SceneProps) {
  const home = useRef<HTMLDivElement>(null);
  const spot = useRef<HTMLDivElement>(null);
  const over = useRef<HTMLDivElement>(null);
  const grab = useRef<HTMLDivElement>(null);
  const drawn = useStore(bench.state, (seen) => seen.drawn);
  const failed = useStore(bench.state, (seen) => seen.failed);
  useEffect(
    () =>
      bench.mount({
        home: home.current!,
        spot: spot.current!,
        over: over.current!,
        grab: grab.current!,
      }),
    [bench],
  );

  return (
    <>
      <div
        ref={home}
        data-drawn={drawn || undefined}
        className="pointer-events-none absolute inset-0 opacity-0 data-drawn:opacity-100 data-drawn:transition-opacity data-drawn:duration-200"
      />
      <div
        ref={spot}
        data-toc={toc || undefined}
        className="absolute top-[11.5%] right-[3.5%] bottom-[16.5%] left-[calc(var(--pad)+var(--col)+1.5vw)] grid place-items-center data-toc:left-[40%] tall:inset-x-[5%] tall:top-19.5 tall:bottom-[56%] tall:data-toc:left-[5%]"
      >
        {failed && <p className="text-mute">3D를 그리지 못했습니다</p>}
      </div>
      <div ref={over} className="pointer-events-none absolute inset-0 overflow-hidden" />
      <div
        ref={grab}
        className="absolute inset-y-0 right-0 left-[calc(var(--pad)+var(--col)+0.625rem)] cursor-grab touch-none active:cursor-grabbing tall:left-0 tall:bottom-[52%]"
      />
    </>
  );
}
