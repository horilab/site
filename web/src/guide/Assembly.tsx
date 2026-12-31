// 조립 화면: 왼쪽에 이번에 쓰는 것, 가운데에 3D, 아래에 넘기기와 완료. 장 이름을 누르면 차례가 나온다.
//
// "다음"은 넘겨 보기만 하고, 완료는 따로 누른 단계만 된다.

import { type MouseEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { useStore } from "zustand";

import type { GuideBundle } from "../data/bundle";
import { useLink } from "../data/link";
import {
  guideKey,
  look,
  mark,
  NOTHING,
  open,
  useProgress,
  wentOver,
  whereIn,
  write,
} from "../data/progress";
import { useReading } from "../data/reading";
import { chooseTheme, useTheme } from "../data/theme";
import { guideAt } from "../ui/address";
import { BACK, CHECK } from "../ui/glyphs";
import { Go } from "../ui/Go";
import { Header } from "../ui/Header";
import { Icon } from "../ui/Icon";
import { Answer } from "./Answer";
import { Bench } from "./bench";
import { Chapters } from "./Chapters";
import { useKeys } from "../ui/keys";
import { Line } from "./Line";
import { walkOf } from "./logic/walk";
import { Memo } from "./Memo";
import { Motion, Return } from "./Motion";
import { Restart } from "./Restart";
import { Scene } from "./Scene";
import { Words } from "./Words";

/** 완료를 누르고 다음 단계로 넘어가기까지 [ms]: 눌린 것이 보일 만큼 */
const LEAVE = 380;
/** 주소는 이만큼 머문 단계만 적는다 [ms]. 빨리 넘길 때마다 고치면 막는 브라우저가 있다 */
const SETTLED = 150;

interface AssemblyProps {
  bundle: GuideBundle;
  /** 판의 지문 */
  print: string;
  /** 주소에 적힌 단계 */
  first: string | undefined;
  /** 이 판이 지금 설계의 것이 아니면 그 말 */
  children: ReactNode;
}

export function Assembly({ bundle: { guide, shapes }, print, first, children }: AssemblyProps) {
  const { robot } = guide;
  const key = guideKey(robot, guide.guide);
  const walk = useMemo(() => walkOf(guide), [guide]);
  const [bench] = useState(() => new Bench(guide, walk, shapes));
  const kept = useProgress((all) => all[key]) ?? NOTHING;
  const steps = useMemo(() => walk.stops.map(({ step }) => step), [walk]);
  const went = useMemo(() => wentOver(steps, kept.done), [steps, kept.done]);
  const linked = useLink(({ on }) => on);
  const theme = useTheme();
  const reading = useReading(({ on }) => on);
  const peeled = useStore(bench.state, (seen) => seen.open);
  const [real, setReal] = useState(false);
  const [memo, setMemo] = useState(false);

  // 보는 단계와, 차례 화면이면 보고 있는 장
  const [at, setAt] = useState(() => {
    const named = steps.findIndex(({ id }) => id === first);
    return named < 0 ? whereIn(steps, kept).at : named;
  });
  const [section, setSection] = useState<number | null>(null);
  const { step, chapter } = walk.stops[at]!;

  const leaving = useRef(0);
  useEffect(() => () => clearTimeout(leaving.current), []);
  const go = (to: number) => {
    if (!walk.stops[to]) return;
    clearTimeout(leaving.current);
    setAt(to);
    setSection(null);
  };
  const finish = () => {
    clearTimeout(leaving.current);
    if (went.done.has(step.id)) {
      mark(key, { kind: "undone", step: step.id });
      return;
    }
    mark(key, { kind: "done", step: step.id, print: step.print });
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    leaving.current = window.setTimeout(() => go(at + 1), calm ? 0 : LEAVE);
  };
  const read = () => useReading.setState({ on: !reading });

  useEffect(() => bench.setTheme(theme), [bench, theme]);
  useEffect(() => bench.setReal(real), [bench, real]);
  useEffect(() => bench.show(at, section), [bench, at, section]);
  useEffect(() => open(key, print), [key, print]);
  useEffect(() => look(key, step.id), [key, step.id]);
  const [, navigate] = useLocation();
  useEffect(() => {
    const settled = setTimeout(
      () => navigate(guideAt(robot, guide.guide, step.id), { replace: true }),
      SETTLED,
    );
    return () => clearTimeout(settled);
  }, [navigate, robot, guide.guide, step.id]);

  const escape = () => {
    if (memo) setMemo(false);
    else if (section !== null) setSection(null);
    else if (bench.state.getState().motion !== "still") bench.rest();
    else setSection(chapter);
  };
  useKeys(
    section === null
      ? {
          ArrowRight: () => go(at + 1),
          Space: () => go(at + 1),
          ArrowLeft: () => go(at - 1),
          Enter: finish,
          NumpadEnter: finish,
          KeyP: () => bench.play(),
          KeyX: () => bench.peel(),
          KeyC: () => setReal(!real),
          KeyR: () => bench.reset(),
          KeyT: read,
          KeyM: () => setMemo(!memo),
          Escape: escape,
        }
      : { Escape: escape },
  );

  const ask = kept.asks.findLast((one) => one.step === step.id);
  return (
    <main
      data-scales
      onMouseDown={keepKeys}
      className="relative isolate h-dvh overflow-hidden px-(--pad) text-[1.0625rem]/[1.55] [--col:min(27vw,25.625rem)] [--low:calc(clamp(1.75rem,4vw,3.625rem)+env(safe-area-inset-bottom))] [--pad:clamp(1.375rem,3.6vw,3.75rem)] [--pic:min(5.5rem,10.6dvh)] tall:[--col:calc(100vw-2*var(--pad))] tall:[--low:calc(1.625rem+env(safe-area-inset-bottom))] tall:[--pic:min(4.125rem,8dvh)]"
    >
      <title>{`${guide.title} · horilab`}</title>
      <Scene bench={bench} toc={section !== null} />
      <div className="relative">
        <Header dark={theme === "dark"} onDark={(on) => chooseTheme(on ? "dark" : "light")}>
          {section === null ? (
            <>
              <Tool on={peeled} onPress={() => bench.peel()}>
                속 보기
              </Tool>
              <Tool on={real} onPress={() => setReal(!real)}>
                실제 색
              </Tool>
              <Tool on={reading} onPress={read}>
                설명
              </Tool>
              <Tool
                on={memo}
                dot={kept.notes.some((note) => note.step === step.id)}
                onPress={() => setMemo(!memo)}
              >
                메모
              </Tool>
            </>
          ) : (
            kept.done.length > 0 && <Restart onRestart={() => mark(key, { kind: "restart" })} />
          )}
        </Header>
      </div>
      {children}

      {section === null ? (
        <>
          <Words
            {...{ bench, walk, at, theme }}
            again={went.again.has(step.id)}
            onChapter={() => setSection(chapter)}
          >
            {ask && !memo && <Answer key={ask.id} ask={ask} />}
          </Words>
          <div className="absolute bottom-(--low) left-(--pad) flex min-h-14.5 items-center gap-3 tall:right-(--pad) tall:min-h-14">
            <button
              type="button"
              aria-label="이전"
              disabled={at === 0}
              onClick={() => go(at - 1)}
              className="grid size-14.5 shrink-0 place-items-center rounded-full border-[1.5px] border-faint hover:border-ink disabled:pointer-events-none disabled:opacity-35 tall:size-14"
            >
              <Icon of={BACK} />
            </button>
            <Go wide onGo={() => go(at + 1)} disabled={at === walk.stops.length - 1}>
              다음
            </Go>
            <button
              type="button"
              aria-pressed={went.done.has(step.id)}
              onClick={finish}
              className="inline-flex h-14.5 shrink-0 items-center gap-2.5 rounded-full border-[1.5px] border-faint pr-6 pl-5 text-lg font-[650] tracking-[-0.02em] hover:border-ink aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-white tall:h-14"
            >
              <Icon of={CHECK} className="size-4.5" />
              완료
            </button>
          </div>
          <Motion bench={bench} />
          <Return bench={bench} />
          <p className="pointer-events-none absolute right-(--pad) bottom-(--low) flex h-14.5 items-center gap-3 text-[0.9375rem] text-mute tabular-nums tall:hidden">
            {!linked && kept.waiting.length > 0 && <span>저장 대기 {kept.waiting.length}</span>}
            {went.again.size > 0 && (
              <span className="font-[550] text-accent">다시 볼 단계 {went.again.size}</span>
            )}
            <span>
              완료 {went.done.size} / {steps.length}
            </span>
          </p>
          {memo && (
            <Memo
              {...{ walk }}
              notes={kept.notes}
              step={step.id}
              onWrite={(text) => write(key, step.id, text)}
              onClose={() => setMemo(false)}
            />
          )}
        </>
      ) : (
        <Chapters {...{ walk, went, section }} onChoose={setSection} onGo={go} />
      )}
      <Line {...{ walk, went }} at={section === null ? at : null} onGo={go} />
    </main>
  );
}

/** 마우스로 누른 단추는 초점을 갖지 않는다: 글쇠가 그대로 단계를 넘긴다 */
function keepKeys(event: MouseEvent): void {
  if ((event.target as Element).closest("button")) event.preventDefault();
}

interface ToolProps {
  on: boolean;
  onPress: () => void;
  /** 적은 것이 있다 */
  dot?: boolean;
  children: ReactNode;
}

function Tool({ on, onPress, dot = false, children }: ToolProps) {
  return (
    <button
      type="button"
      aria-pressed={on}
      data-dot={dot || undefined}
      onClick={onPress}
      className="relative text-base font-[550] text-mute decoration-2 underline-offset-[0.4375rem] transition-colors duration-250 after:absolute after:top-1/2 after:-right-3 after:size-1.75 after:-translate-y-1/2 after:rounded-full hover:text-ink aria-pressed:text-ink aria-pressed:underline data-dot:after:bg-accent tall:text-[0.9375rem]"
    >
      {children}
    </button>
  );
}
