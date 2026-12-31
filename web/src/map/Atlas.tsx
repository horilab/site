// 전체 지도: 구조, 코드, 흐름을 한 자리에서 본다. 왼쪽에 보는 법과 고른 것의 설명, 오른쪽에 그림
//
// 연 판을 쥐고 있다가, 지도가 새로 그려지면 바꾸는 단추를 보인다 (조립 가이드와 같다).

import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useParams } from "wouter";

import type { CodeInside } from "../contract/code";
import type { Index, MapEntry } from "../contract/index";
import type { Map as Whole } from "../contract/map";
import { loadInside, loadMap } from "../data/bundle";
import { designOf, toldOf } from "../data/design";
import { chooseTheme, useTheme } from "../data/theme";
import { Fresh } from "../ui/Fresh";
import { Header } from "../ui/Header";
import { useKeys } from "../ui/keys";
import { Missing } from "../ui/Missing";
import { About } from "./About";
import { Code } from "./Code";
import { Detail } from "./Detail";
import { Finder, Hits } from "./Finder";
import { Flow } from "./Flow";
import type { Box } from "./logic/camera";
import { factsOf, whenOf } from "./logic/facts";
import { above, pathOf, type Spot, spotOf } from "./logic/spot";
import type { SheetHandle } from "./Sheet";
import { System } from "./System";

const VIEWS: { title: string; spot: Spot }[] = [
  { title: "구조", spot: { view: "system", program: null } },
  { title: "코드", spot: { view: "code", package: null, type: null } },
  { title: "흐름", spot: { view: "flow", flow: null } },
];

export function Atlas({ index: { map } }: { index: Index }) {
  return map ? <Held entry={map} /> : <Missing />;
}

interface Opened {
  print: string;
  map: Whole;
  inside: CodeInside | null;
}

function Held({ entry }: { entry: MapEntry }) {
  const { now } = entry;
  const [print, setPrint] = useState(now.print);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    let left = false;
    const fail = (why: unknown) => left || setError(why);
    loadMap(print).then((map) => {
      if (left) return;
      setOpened({ print, map, inside: null });
      // 꾸러미의 속은 커서 지도가 뜬 뒤에 받는다
      loadInside(print).then((inside) => left || setOpened({ print, map, inside }), fail);
    }, fail);
    return () => {
      left = true;
    };
  }, [print]);
  // 까닭과 다시 열기는 맨 바깥(app/Broken)이 보인다
  if (error !== null) throw error;
  const design = designOf(entry, print, "map");
  return (
    opened && (
      <Shown {...opened} told={design.text}>
        <Fresh
          change={
            now.print === print
              ? null
              : { label: "새 지도로 바꾸기", act: () => setPrint(now.print) }
          }
          told={toldOf(design)}
        />
      </Shown>
    )
  );
}

interface ShownProps extends Opened {
  /** 지금 코드와 같은가 */
  told: string;
  children: React.ReactNode;
}

function Shown({ map, inside, told, children }: ShownProps) {
  const path = useParams()["*"] ?? "";
  const [, navigate] = useLocation();
  const [text, setText] = useState("");
  const board = useRef<SheetHandle>(null);
  const field = useRef<HTMLInputElement>(null);
  const dark = useTheme((theme) => theme === "dark");

  const spot = useMemo((): Spot => {
    const asked = spotOf(path);
    // 흐름은 늘 하나가 펼쳐져 있다
    if (asked.view === "flow" && !map.flows.some(({ id }) => id === asked.flow))
      return { view: "flow", flow: map.flows[0]?.id ?? null };
    return asked;
  }, [path, map]);
  const facts = useMemo(() => factsOf(map, inside, spot), [map, inside, spot]);
  const look = (box: Box) => board.current?.look(box);

  useKeys({
    Slash: () => field.current?.focus(),
    Escape: () => {
      const up = above(spot);
      if (text || document.activeElement === field.current) {
        setText("");
        field.current?.blur();
      } else if (up) navigate(pathOf(up));
    },
  });

  const titles = useMemo(
    () => new Map(map.system.programs.map(({ id, title }) => [id, title])),
    [map],
  );
  /** 메시지의 이름 → 그 타입이 있는 자리 */
  const types = useMemo(() => {
    const found = new Map<string, Spot>();
    for (const { id, types = [] } of map.code.packages)
      for (const type of types)
        if (!found.has(type)) found.set(type, { view: "code", package: id, type });
    return found;
  }, [map]);
  const flow = spot.view === "flow" && map.flows.find(({ id }) => id === spot.flow);

  return (
    <main
      data-chosen={(facts && !flow) || undefined}
      className="relative isolate h-dvh overflow-hidden [--color-raised:light-dark(#eceeee,#1b1d1f)] [--name:min(3.4vw,6dvh)] [--pad:clamp(22px,2.6vw,44px)] [--side:calc(var(--pad)+clamp(250px,19vw,340px)+1.5rem)] [--top:clamp(4.5rem,6.6vw,6rem)] tall:[--name:1.625rem] tall:[--sheet:27dvh] tall:[--top:7.5rem] tall:data-chosen:[--sheet:42dvh]"
    >
      {spot.view === "system" && <System board={board} system={map.system} chosen={spot.program} />}
      {spot.view === "code" && (
        <Code {...{ board, inside }} code={map.code} repos={map.repos} chosen={spot} />
      )}
      {flow && (
        <div
          key={flow.id}
          className="absolute inset-y-0 right-0 left-(--side) overflow-y-auto pr-(--pad) tall:bottom-(--sheet) tall:left-0 tall:px-3"
        >
          <Flow
            flow={flow}
            titleOf={(id) => titles.get(id) ?? id}
            typeOf={(name) => types.get(name) ?? null}
          />
        </div>
      )}

      <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-(--side) bg-linear-to-r from-ground from-88% to-transparent tall:inset-x-0 tall:bottom-auto tall:h-(--top) tall:w-auto tall:bg-linear-to-b" />
      <div className="absolute inset-y-0 left-0 z-10 flex w-[calc(var(--side)-1.5rem)] flex-col pt-(--top) pl-(--pad) tall:bottom-auto tall:w-full tall:flex-row tall:items-center tall:gap-4 tall:px-(--pad) tall:pt-15">
        <nav
          aria-label="지도"
          className="-ml-[0.05em] flex flex-col items-start font-title text-(length:--name)/[1.17] font-[650] tracking-[-0.05em] tall:flex-row tall:gap-3.5"
        >
          {VIEWS.map((one) => (
            <Link
              key={one.title}
              to={pathOf(one.spot)}
              aria-current={one.spot.view === spot.view || undefined}
              className="text-faint transition-colors duration-450 ease-out hover:text-mute aria-current:text-ink"
            >
              {one.title}
            </Link>
          ))}
        </nav>
        <div className="mt-5 mb-4 shrink-0 tall:m-0 tall:min-w-0 tall:flex-1">
          <Finder {...{ field, map, text }} onText={setText} />
        </div>
        <div
          data-finding={!!text.trim() || undefined}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-10 [mask-image:linear-gradient(to_bottom,black_calc(100%-3rem),transparent)] [scrollbar-width:none] tall:fixed tall:inset-x-0 tall:bottom-0 tall:h-(--sheet) tall:rounded-t-3xl tall:bg-ground tall:px-(--pad) tall:pt-5 tall:shadow-[0_-1rem_2.5rem_rgb(0_0_0/0.09)] tall:transition-[height] tall:duration-300 tall:ease-out tall:[mask-image:none] tall:data-finding:top-(--top) tall:data-finding:h-auto tall:data-finding:rounded-none tall:data-finding:shadow-none"
        >
          {text.trim() ? (
            <Hits {...{ map, text }} onChosen={() => setText("")} />
          ) : (
            <div key={pathOf(spot)} className="animate-come">
              {flow && (
                <nav aria-label="흐름" className="mb-3 grid gap-1">
                  {map.flows.map(({ id, title }) => (
                    <Link
                      key={id}
                      to={pathOf({ view: "flow", flow: id })}
                      aria-current={id === flow.id || undefined}
                      className="py-0.5 text-[1.0625rem]/[1.35] font-[650] tracking-[-0.02em] text-faint transition-colors hover:text-mute aria-current:text-ink"
                    >
                      {title}
                    </Link>
                  ))}
                </nav>
              )}
              {facts ? (
                <Detail facts={facts} named={!!flow} onLook={look} />
              ) : (
                <About map={map} view={spot.view} onLook={look} />
              )}
            </div>
          )}
        </div>
        <p className="shrink-0 pb-7 text-[0.8125rem] text-mute tall:hidden">
          {told} · {whenOf(map.made_at)}
        </p>
      </div>

      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 px-(--pad) [&_:is(a,button)]:pointer-events-auto">
        <Header dark={dark} onDark={(on) => chooseTheme(on ? "dark" : "light")} />
      </div>
      {children}
    </main>
  );
}
