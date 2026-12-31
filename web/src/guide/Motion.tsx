// 움직임: 기본은 정지 그림이다. 누르면 한 번 돌고, 도는 동안에만 멈추고 끌어 보는 막대가 나온다

import type { CSSProperties } from "react";
import { useStore } from "zustand";

import { CLOSE, PAUSE, PLAY, RETURN } from "../ui/glyphs";
import { Icon } from "../ui/Icon";
import type { Bench } from "./bench";

const PILL =
  "inline-flex h-11 items-center gap-2.5 rounded-full bg-card text-base font-semibold tall:h-10";

export function Motion({ bench }: { bench: Bench }) {
  const motion = useStore(bench.state, (seen) => seen.motion);
  const playing = motion === "playing";
  return (
    <div className="absolute bottom-(--low) left-[calc((var(--pad)+var(--col)+100vw)/2)] flex h-14.5 -translate-x-1/2 items-center gap-3.5 tall:top-[calc(48dvh-1.625rem)] tall:bottom-auto tall:left-1/2 tall:h-10">
      {motion === "still" ? (
        <button type="button" onClick={() => bench.play()} className={`${PILL} pr-5 pl-4`}>
          <Icon of={PLAY} className="size-4.5" />
          움직임 보기
        </button>
      ) : (
        <>
          <button
            type="button"
            aria-label={playing ? "멈추기" : "이어 보기"}
            onClick={() => bench.play()}
            className={`${PILL} px-3.5`}
          >
            <Icon of={playing ? PAUSE : PLAY} className="size-4.5" />
          </button>
          <Track bench={bench} />
          <button type="button" aria-label="정지 그림으로" onClick={() => bench.rest()}>
            <Icon of={CLOSE} className="block size-4" />
          </button>
        </>
      )}
    </div>
  );
}

/** 움직임의 어디쯤인지 보이고, 쥐면 멈추고, 끌면 거기를 보인다 */
function Track({ bench }: { bench: Bench }) {
  const share = useStore(bench.state, (seen) => seen.share);
  return (
    <input
      type="range"
      aria-label="움직임 끌어 보기"
      min={0}
      max={1}
      step={0.001}
      value={share}
      onPointerDown={() => bench.seek(share)}
      onChange={({ target }) => bench.seek(Number(target.value))}
      // 놓으면 글쇠가 다시 단계를 넘긴다
      onPointerUp={({ currentTarget }) => currentTarget.blur()}
      style={{ "--past": `${share * 100}%` } as CSSProperties}
      className="track w-[clamp(7.5rem,13vw,12.5rem)] tall:w-[44vw]"
    />
  );
}

/** 돌리거나 키우거나 투명하게 한 뒤에만 나온다 */
export function Return({ bench }: { bench: Bench }) {
  const changed = useStore(bench.state, ({ strayed, open }) => strayed || open);
  if (!changed) return null;
  return (
    <button
      type="button"
      aria-label="처음대로"
      onClick={() => bench.reset()}
      className={`${PILL} absolute right-[calc(var(--pad)+8.125rem)] bottom-[calc(var(--low)+0.4375rem)] pr-5 pl-4 tall:top-[calc(48dvh-1.625rem)] tall:right-(--pad) tall:bottom-auto tall:w-10 tall:justify-center tall:p-0`}
    >
      <Icon of={RETURN} className="size-4.5" />
      <span className="tall:hidden">처음대로</span>
    </button>
  );
}
