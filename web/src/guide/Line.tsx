// 맨 아래 줄: 단계 하나가 한 칸이다. 완료한 칸만 채우고, 다시 볼 칸은 파랗고 높게, 보는 곳에는 점을 찍는다

import type { Went } from "../data/progress";
import type { Walk } from "./logic/walk";

interface LineProps {
  walk: Walk;
  went: Went;
  /** 보는 단계. 차례 화면이면 null이다 */
  at: number | null;
  onGo: (at: number) => void;
}

export function Line({ walk: { stops, sections }, went, at, onGo }: LineProps) {
  return (
    <nav
      aria-label="단계"
      className="absolute inset-x-0 bottom-0 flex h-4 items-end gap-0.5 px-0.5"
    >
      {stops.map(({ step, chapter, nth }, i) => (
        <button
          key={step.id}
          type="button"
          // Tab으로 백 칸 넘게 지나가지 않게 한다. 글쇠로는 → 와 ←, 차례가 있다
          tabIndex={-1}
          title={`${sections[chapter]!.title} · ${step.title}`}
          data-done={went.done.has(step.id) || undefined}
          data-again={went.again.has(step.id) || undefined}
          data-first={(nth === 1 && i > 0) || undefined}
          aria-current={i === at}
          onClick={() => onGo(i)}
          className="relative h-full flex-1 before:absolute before:inset-x-0 before:bottom-0 before:h-1 before:bg-rule before:transition-[height,background-color] before:duration-200 hover:before:h-2.25 hover:before:bg-faint data-again:before:h-2.25 data-again:before:bg-accent data-done:before:bg-ink data-first:ml-1.75 aria-current:after:absolute aria-current:after:bottom-1.75 aria-current:after:left-1/2 aria-current:after:size-2 aria-current:after:-translate-x-1/2 aria-current:after:rounded-full aria-current:after:bg-accent"
        />
      ))}
    </nav>
  );
}
