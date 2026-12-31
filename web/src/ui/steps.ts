// 목록을 위아래 글쇠와 휠로 하나씩 넘긴다

import { useEffect, useEffectEvent } from "react";

/** 휠은 이 시간에 한 번만 넘기고 [ms], 이보다 작게 굴린 것은 모른 척한다 */
const WHEEL_REST = 650;
const WHEEL_LEAST = 8;

export function useSteps(step: (by: number) => void): void {
  const move = useEffectEvent(step);
  useEffect(() => {
    const left = new AbortController();
    const { signal } = left;
    let rested = 0;
    addEventListener(
      "keydown",
      ({ key, ctrlKey, altKey, metaKey }) => {
        if (ctrlKey || altKey || metaKey) return;
        if (key === "ArrowDown") move(1);
        if (key === "ArrowUp") move(-1);
      },
      { signal },
    );
    addEventListener(
      "wheel",
      ({ deltaY, ctrlKey, timeStamp }) => {
        if (ctrlKey || Math.abs(deltaY) < WHEEL_LEAST || timeStamp < rested) return;
        rested = timeStamp + WHEEL_REST;
        move(Math.sign(deltaY));
      },
      { signal, passive: true },
    );
    return () => left.abort();
  }, []);
}
