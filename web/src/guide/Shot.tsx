// 글 옆의 작은 그림 하나. 3D를 그리는 틈에 그려 준 것을 받아 올린다

import { useEffect, useRef } from "react";

import type { Step } from "../contract/guide";
import type { Theme } from "../data/theme";
import type { Bench, Small } from "./bench";

interface ShotProps {
  bench: Bench;
  step: Step;
  small: Small;
  theme: Theme;
  className: string;
}

export function Shot({ bench, step, small, theme, className }: ShotProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const left = new AbortController();
    bench.take(step, small, theme, left.signal).then(
      (picture) => {
        if (left.signal.aborted || !canvas.current) return;
        const { width, height } = picture;
        Object.assign(canvas.current, { width, height });
        canvas.current.getContext("2d")!.putImageData(picture, 0, 0);
      },
      (error: unknown) => {
        if (!left.signal.aborted) console.error(error);
      },
    );
    return () => left.abort();
  }, [bench, step, small, theme]);
  return <canvas ref={canvas} className={`block ${className}`} />;
}
