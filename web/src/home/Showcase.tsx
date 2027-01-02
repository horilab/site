// 메인의 3D 칸. 그림은 화면 전체에 깔리고, 로봇은 비워 둔 자리에 선다. 그 자리를 끌면 로봇이 돈다. 커서의 모양은 바꾸지 않는다:
// 칸을 드나들 때마다 바뀌면 깜빡이는 것으로 보인다.

import { useEffect, useEffectEvent, useReducer, useRef, useState } from "react";

import { type Opening, Showroom } from "./showroom";

interface ShowcaseProps extends Opening {
  /** 아래로 넘기면 1, 위로 넘기면 -1 */
  way: number;
}

export function Showcase({ robots, shown, way, dark }: ShowcaseProps) {
  const home = useRef<HTMLDivElement>(null);
  const spot = useRef<HTMLDivElement>(null);
  const room = useRef<Showroom | null>(null);
  const [state, setState] = useState<"opening" | "drawn" | "failed">("opening");
  const [round, again] = useReducer((n: number) => n + 1, 0);

  const open = useEffectEvent(() => {
    const made = new Showroom(home.current!, spot.current!, { robots, shown, dark });
    made.frame.onDrawn = () => {
      performance.mark("site:drawn");
      setState("drawn");
    };
    made.onFailed = (error) => {
      console.error(error);
      setState("failed");
    };
    made.frame.onLost = again;
    return made;
  });
  useEffect(() => {
    const made = (room.current = open());
    return () => {
      made.dispose();
      setState("opening");
    };
  }, [robots, round]);
  useEffect(() => room.current?.choose(shown, way), [shown, way]);
  useEffect(() => room.current?.darken(dark), [dark]);

  return (
    <>
      <div
        ref={home}
        data-drawn={state === "drawn" || undefined}
        className="pointer-events-none absolute inset-0 -z-10 opacity-0 data-drawn:opacity-100 data-drawn:transition-opacity data-drawn:duration-500"
      />
      <div
        ref={spot}
        data-all={shown === null || undefined}
        className="absolute inset-y-[7.5%] right-[3.5%] left-[40%] grid touch-none place-items-center select-none data-all:bottom-[14%] data-all:left-[34%] tall:static tall:mb-[3.5dvh] tall:min-h-0 tall:flex-1"
      >
        {state === "failed" && <p className="text-mute">3D를 그리지 못했습니다</p>}
      </div>
    </>
  );
}
