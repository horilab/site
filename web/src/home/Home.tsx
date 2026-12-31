// 메인: 왼쪽에 이름이 메뉴로 서고, 오른쪽에 고른 로봇이 선다. 아래에는 지금 할 일과 어디까지 했나

import { useEffect, useEffectEvent, useMemo } from "react";

import type { Index } from "../contract/index";
import { guideKey, useProgress, whereIn } from "../data/progress";
import { chooseTheme, useTheme } from "../data/theme";
import { guideAt, MAP } from "../ui/address";
import { Go } from "../ui/Go";
import { Header } from "../ui/Header";
import { useChosen } from "./chosen";
import { type Item, itemsOf, latestOf } from "./logic/items";
import { type Act, day, designOf, wordsOf } from "./logic/words";
import { Showcase } from "./Showcase";

/** 휠은 이 시간에 한 번만 넘기고 [ms], 이보다 작게 굴린 것은 모른 척한다 */
const WHEEL_REST = 650;
const WHEEL_LEAST = 8;

export function Home({ index }: { index: Index }) {
  const items = useMemo(() => itemsOf(index), [index]);
  const progress = useProgress();
  const dark = useTheme((theme) => theme === "dark");
  const { at: chosen, way } = useChosen();
  const keptOf = ({ id, guide }: Item) => (guide && progress[guideKey(id!, guide.id)]) ?? null;
  const at = chosen ?? latestOf(items.map((item) => keptOf(item)?.here?.at));
  const item = items[at]!;

  const choose = (to: number) => {
    if (to !== at && items[to]) useChosen.setState({ at: to, way: Math.sign(to - at) });
  };
  useSteps((by) => choose(at + by));

  const kept = keptOf(item);
  const went = item.guide && kept?.here ? whereIn(item.guide.steps, kept) : null;
  const { act, count, done } = wordsOf(item, went, !!index.map);
  const design = item.guide && designOf(item.guide, kept?.seen ?? null);

  return (
    <main className="relative isolate h-dvh overflow-hidden px-(--pad) [--low:calc(clamp(30px,4.4vw,64px)+env(safe-area-inset-bottom))] [--name:min(6.1vw,10.6dvh)] [--pad:clamp(22px,3.6vw,60px)] tall:flex tall:flex-col tall:[--low:calc(30px+env(safe-area-inset-bottom))] tall:[--name:min(11.4vw,5.6dvh)]">
      <Header dark={dark} onDark={(on) => chooseTheme(on ? "dark" : "light")} />
      <Showcase robots={index.robots} shown={item.id} way={way} dark={dark} />

      <div className="contents tall:relative tall:mb-10.5 tall:block">
        <nav
          aria-label="로봇과 지도"
          className="absolute top-[46%] left-(--pad) -ml-[0.05em] flex -translate-y-1/2 flex-col items-start font-title text-(length:--name)/[1.17] font-[650] tracking-[-0.05em] tall:static tall:translate-y-0 tall:leading-[1.22]"
        >
          {items.map(({ id, title }, i) => (
            <button
              key={id ?? ""}
              type="button"
              aria-current={i === at}
              onClick={() => choose(i)}
              className="text-faint transition-colors duration-450 ease-out last:mt-[0.34em] hover:text-mute aria-current:text-ink"
            >
              {title}
            </button>
          ))}
        </nav>
        <div
          key={at}
          className="pointer-events-none absolute right-(--pad) bottom-(--low) animate-come text-right text-[15px]/[1.4] text-mute tall:top-0 tall:right-0 tall:bottom-auto tall:text-sm"
        >
          {count && (
            <b className="mb-3 block text-[clamp(34px,3.4vw,52px)]/none font-light tracking-[-0.04em] text-ink tabular-nums tall:mb-0 tall:text-[calc(var(--name)*0.8)]/[calc(var(--name)*1.22)]">
              {count.at}
              <span className="text-faint"> / {count.all}</span>
            </b>
          )}
          {design && (
            <span
              data-new={design.kind !== "same" || undefined}
              data-making={design.kind === "making" || undefined}
              className="block before:mr-2 before:inline-block before:size-2 before:rounded-full before:bg-current before:align-[0.08em] not-data-new:before:hidden data-making:before:animate-beat data-new:font-[550] data-new:text-ink tall:first:leading-[calc(var(--name)*1.22)]"
            >
              {design.text}
              {design.at && ` · ${day(design.at)}`}
            </span>
          )}
        </div>
      </div>

      <div
        aria-live="polite"
        className="absolute bottom-(--low) left-(--pad) tall:static tall:mb-(--low)"
      >
        <Doing key={at} act={act} />
      </div>
      <div className="absolute inset-x-0 bottom-0 h-[3px] bg-rule">
        <div
          role="progressbar"
          aria-label="완료한 단계"
          aria-valuenow={Math.round(done * 100)}
          className="h-full bg-ink transition-[width] duration-900 ease-out"
          style={{ width: `${done * 100}%` }}
        />
      </div>
    </main>
  );
}

/** 지금 할 수 있는 일. 없으면 그 까닭만 적는다 */
function Doing({ act }: { act: Act | string }) {
  return (
    <div className="flex min-h-14.5 animate-come items-center gap-5.5 leading-[1.45] font-[550] tall:min-h-14 tall:gap-4.5 tall:text-[15px]/[1.35]">
      {typeof act === "string" ? (
        act
      ) : (
        <>
          <Go to={act.to === "map" ? MAP : guideAt(act.to.robot, act.to.guide, act.to.step)}>
            {act.label}
          </Go>
          <p className="text-balance">
            {act.title}
            <small className="block text-[15px] font-[450] text-mute tall:text-sm">
              {act.note}
            </small>
          </p>
        </>
      )}
    </div>
  );
}

/** 위아래 글쇠와 휠로 하나씩 넘긴다 */
function useSteps(step: (by: number) => void): void {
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
