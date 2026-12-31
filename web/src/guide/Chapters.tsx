// 차례: 장의 이름이 곧 메뉴다 (메인과 같다). 고르면 그 장까지 조립한 모습이 서고, 아래 단추로 들어간다

import type { Went } from "../data/progress";
import { CHECK } from "../ui/glyphs";
import { Go } from "../ui/Go";
import { Icon } from "../ui/Icon";
import { useSteps } from "../ui/steps";
import { useKeys } from "../ui/keys";
import { countIn, type Walk } from "./logic/walk";

interface ChaptersProps {
  walk: Walk;
  went: Went;
  /** 보고 있는 장 */
  section: number;
  onChoose: (section: number) => void;
  /** 이 단계로 들어간다 */
  onGo: (at: number) => void;
}

export function Chapters({ walk, went: { done, again }, section, onChoose, onGo }: ChaptersProps) {
  const { stops, sections } = walk;
  const { title, about, first, last } = sections[section]!;
  const counts = countIn(walk, done);
  const agains = countIn(walk, again);
  // 하던 장이면 아직 안 했거나 다시 볼 첫 단계로, 아니면 그 장의 처음으로
  const next = stops.findIndex(({ step }) => !done.has(step.id));
  const doing = done.size + again.size > 0 && next >= first && next <= last;
  const enter = () => onGo(doing ? next : first);

  useSteps((by) => sections[section + by] && onChoose(section + by));
  useKeys({ Enter: enter, NumpadEnter: enter, ArrowRight: enter });

  return (
    <>
      <nav
        aria-label="차례"
        className="absolute top-[47%] left-(--pad) -ml-[0.05em] flex -translate-y-1/2 flex-col items-start font-title text-[min(4.5vw,7.6dvh)]/[1.2] font-[650] tracking-[-0.05em] tall:top-auto tall:bottom-[calc(7rem+env(safe-area-inset-bottom))] tall:translate-y-0 tall:text-[min(9vw,4.9dvh)]/[1.2]"
      >
        {sections.map((one, i) => (
          <button
            key={one.id}
            type="button"
            aria-current={i === section}
            onClick={() => (i === section ? enter() : onChoose(i))}
            className="whitespace-nowrap text-faint transition-colors duration-450 ease-out hover:text-mute aria-current:text-ink"
          >
            {one.title}
            <small className="ml-[0.7em] align-[0.18em] font-sans text-[1.0625rem]/none font-medium tracking-[-0.01em] tabular-nums">
              <Count done={counts[i]!} again={agains[i]!} all={one.last - one.first + 1} />
            </small>
          </button>
        ))}
      </nav>
      <div className="absolute bottom-(--low) left-(--pad) flex min-h-14.5 items-center gap-5.5 tall:right-(--pad) tall:min-h-14 tall:gap-4.5">
        <Go onGo={enter}>{doing ? "이어서 하기" : "여기부터"}</Go>
        <p key={section} className="animate-come leading-[1.4] font-[550] text-balance">
          {doing ? stops[next]!.step.title : about}
          <small className="block text-[0.9375rem] font-[450] text-mute">
            {doing ? `${title} ${next - first + 1}` : `${last - first + 1}단계`}
          </small>
        </p>
      </div>
    </>
  );
}

/** 다 했으면 표시 하나, 하는 중이면 몇 개 했는지, 아직이면 모두 몇 개인지. 다시 볼 것이 있으면 그 수도 */
function Count({ done, again, all }: { done: number; again: number; all: number }) {
  if (done === all) return <Icon of={CHECK} className="inline size-[1em]" />;
  return (
    <>
      {done || again ? `${done} / ${all}` : all}
      {again > 0 && <b className="ml-[0.7em] font-[650] text-accent">다시 볼 것 {again}</b>}
    </>
  );
}
