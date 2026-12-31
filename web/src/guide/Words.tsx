// 왼쪽 칸: 어느 장의 몇 번째인지, 무엇을 하는지, 이번에 쓰는 것, 틀리기 쉬운 모습. 글보다 그림이 크다

import type { ReactNode } from "react";

import type { Use } from "../contract/guide";
import { useReading } from "../data/reading";
import type { Theme } from "../data/theme";
import { CHECK, CROSS } from "../ui/glyphs";
import { Icon } from "../ui/Icon";
import { type Bench, SIDES } from "./bench";
import { wordsOf } from "./logic/uses";
import type { Walk } from "./logic/walk";
import { Shot } from "./Shot";

interface WordsProps {
  bench: Bench;
  walk: Walk;
  /** 몇 번째 단계 */
  at: number;
  /** 완료한 뒤 설계가 바뀐 단계다 */
  again: boolean;
  theme: Theme;
  /** 장 이름을 눌렀다: 차례를 연다 */
  onChapter: () => void;
  /** 글 아래에 붙는 것 */
  children: ReactNode;
}

export function Words({ bench, walk, at, again, theme, onChapter, children }: WordsProps) {
  const reading = useReading(({ on }) => on);
  const { step, chapter, nth } = walk.stops[at]!;
  const { title, first, last } = walk.sections[chapter]!;
  return (
    <section className="absolute top-[clamp(5.5rem,14dvh,9.375rem)] left-(--pad) w-(--col) tall:top-[calc(48dvh+1.625rem)] tall:bottom-[calc(6rem+env(safe-area-inset-bottom))] tall:overflow-y-auto tall:[scrollbar-width:none]">
      <button
        type="button"
        onClick={onChapter}
        className="group inline-flex items-baseline gap-2.5 text-lg/[1.55] font-[650] tracking-[-0.02em]"
      >
        {title}
        <span className="font-medium text-mute tabular-nums group-hover:text-ink">
          {nth} / {last - first + 1}
        </span>
      </button>
      <div key={step.id} className="animate-come">
        <h1 className="mt-[0.3em] font-title text-[clamp(1.75rem,2.75vw,2.625rem)]/[1.18] font-[650] tracking-[-0.05em] text-balance tall:mt-[0.15em] tall:text-[min(7.4vw,2rem)]">
          {step.title}
        </h1>
        {again && (
          <p className="mt-[0.5em] font-[650] text-accent">완료한 뒤 설계가 바뀐 단계입니다</p>
        )}
        {reading && (
          <>
            {step.todo && (
              <p className="mt-[0.8em] text-[1.0625rem]/[1.55] text-pretty">{step.todo}</p>
            )}
            {step.caution && (
              <p className="relative mt-[0.6em] pl-4.5 font-[550] text-pretty before:absolute before:top-[0.5em] before:left-0 before:size-2 before:rounded-full before:bg-bad">
                {step.caution}
              </p>
            )}
          </>
        )}
        <ul
          aria-label="이번에 쓰는 것"
          // 폰은 낮아서 셋부터는 조금 작게 둘씩 나란히 놓는다
          className="mt-[clamp(0.875rem,2.6dvh,1.75rem)] grid gap-0.5 text-[1.3125rem]/[1.3] tall:mt-2.5 tall:has-[>:nth-child(3)]:grid-cols-2 tall:has-[>:nth-child(3)]:gap-x-3 tall:has-[>:nth-child(3)]:text-lg/[1.3] tall:has-[>:nth-child(3)]:[--pic:min(3.25rem,7dvh)]"
        >
          {step.uses.map((use, i) => (
            <Using key={i} use={use}>
              <Shot
                {...{ bench, step, theme }}
                small={i}
                className="h-(--pic) w-[calc(1.16*var(--pic))]"
              />
            </Using>
          ))}
        </ul>
        {step.compare && (
          <div className="mt-[clamp(0.875rem,2.4dvh,1.625rem)] flex gap-4.5 tall:absolute tall:top-0 tall:right-0 tall:mt-0 tall:gap-2">
            {SIDES.map((side) => (
              <Side key={side} right={side === "right"}>
                <Shot
                  {...{ bench, step, theme }}
                  small={side}
                  className="size-full rounded-full bg-raised"
                />
              </Side>
            ))}
          </div>
        )}
      </div>
      {children}
    </section>
  );
}

/** 이번에 쓰는 것 하나: 그림, 이름이나 규격, 몇 개 */
function Using({ use, children }: { use: Use; children: ReactNode }) {
  const { main, sub, count } = wordsOf(use);
  return (
    <li className="grid grid-cols-[auto_1fr] items-center gap-4.5 tall:gap-3">
      {children}
      <p className="font-[650] tracking-[-0.025em] wrap-anywhere">
        {main}
        {count && (
          <b className="ml-[0.32em] align-[-0.06em] text-[1.62em]/none font-bold tracking-[-0.04em] tabular-nums">
            ×{count}
          </b>
        )}
        {sub && (
          <small className="block text-base/[1.35] font-medium text-balance text-mute">{sub}</small>
        )}
      </p>
    </li>
  );
}

/** 맞는 모습이나 틀린 모습 하나 */
function Side({ right, children }: { right: boolean; children: ReactNode }) {
  return (
    <figure
      aria-label={right ? "맞는 모습" : "틀린 모습"}
      data-right={right || undefined}
      className="relative isolate size-[calc(1.45*var(--pic))] rounded-full text-bad after:absolute after:inset-0 after:rounded-full after:border-3 after:border-current data-right:text-accent tall:size-(--pic)"
    >
      {children}
      <b className="absolute right-0.5 bottom-0.5 z-1 grid size-9 place-items-center rounded-full bg-current tall:size-5.5">
        <Icon of={right ? CHECK : CROSS} className="size-5 text-white tall:size-3.5" />
      </b>
    </figure>
  );
}
