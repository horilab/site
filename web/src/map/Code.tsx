// 코드: 레포마다의 꾸러미와 그 사이의 의존. 다가가면 꾸러미의 상자 안에서 파일이, 더 다가가면 타입의 속이 보인다

import {
  type MouseEvent,
  type PointerEvent,
  type RefObject,
  startTransition,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Link, useLocation } from "wouter";

import type { CodeInside } from "../contract/code";
import type { Code as Whole, Package, Repo } from "../contract/map";
import { Inside } from "./Inside";
import { type Box, seat, touches } from "./logic/camera";
import { linksOf, placed, usersOf } from "./logic/facts";
import { across, bent } from "./logic/lines";
import { type Level, levelOf } from "./logic/near";
import { PACKAGE } from "./logic/sizes";
import { pathOf, type Spot } from "./logic/spot";
import { Sheet, type SheetHandle } from "./Sheet";

/** 처음에 가장 크게 보는 배율 */
const CLOSE = 1.3;
/** 속의 글자가 제 크기보다 이만큼 클 때까지 다가간다 */
const CLOSEST = 1.25;
/** 고른 타입이 이보다 작게 보이면 다가간다 (속의 글자의 배율) */
const READABLE = 0.62;
/** 꾸러미의 설명을 적기 시작하는 배율 */
const NOTED = 1.6;

/** 화면에서 늘 같은 굵기 */
const steady = (pixels: number) => `calc(${pixels}px / var(--zoom))`;

/** 화면에서 늘 같은 크기의 화살촉. from에서 to로 가던 선의 끝에 선다 */
function Head({
  from: [ax, ay],
  to: [bx, by],
}: {
  from: readonly number[];
  to: readonly number[];
}) {
  const turn = Math.atan2(by! - ay!, bx! - ax!);
  return (
    <path
      d="M0 0L-8 -3.6L-8 3.6Z"
      stroke="none"
      style={{
        transform: `translate(${bx}px,${by}px) rotate(${turn}rad) scale(calc(1 / var(--zoom)))`,
      }}
    />
  );
}

const spotOf = (id: string | null, type: string | null = null): Spot => ({
  ...{ view: "code", package: id, type },
});

interface CodeProps {
  board: RefObject<SheetHandle | null>;
  code: Whole;
  repos: Repo[];
  inside: CodeInside | null;
  chosen: { package: string | null; type: string | null };
}

export function Code({ board, code, repos, inside, chosen }: CodeProps) {
  const { size, areas, packages, uses } = code;
  const [, navigate] = useLocation();
  const [{ zoom, seen }, setView] = useState<{ zoom: number; seen: Box }>({ zoom: 0, seen: [] });
  const [pointed, setPointed] = useState<string | null>(null);
  const insides = useMemo(
    () => new Map((inside?.packages ?? []).map((one) => [one.id, one])),
    [inside],
  );
  const byId = useMemo(() => new Map(packages.map((one) => [one.id, one])), [packages]);
  const most = useMemo(() => CLOSEST / Math.min(...packages.map(({ scale }) => scale)), [packages]);

  const home = (chosen.package && byId.get(chosen.package)) || null;
  const type = insides.get(home?.id ?? "")?.types.find(({ id }) => id === chosen.type) ?? null;

  /** 고른 타입과 이어진 타입들 */
  const kin = useMemo(() => {
    if (!inside || !home || !type) return null;
    const out = linksOf(type).map((one) => ({ ...one, id: one.to, out: true }));
    const all = [
      ...out,
      ...usersOf(inside, home.id, type.id).map((one) => ({ ...one, out: false })),
    ];
    const ids = new Map([[home.id, new Set([type.id])]]);
    for (const one of all) ids.set(one.package, (ids.get(one.package) ?? new Set()).add(one.id));
    const boxOf = (from: string, id: string) => {
      const { view, scale } = byId.get(from)!;
      const found = insides.get(from)!.types.find((other) => other.id === id)!;
      return placed(found.box, view, scale);
    };
    const own = boxOf(home.id, type.id);
    const lines = all.map((one) => {
      const other = boxOf(one.package, one.id);
      return { how: one.how, ...(one.out ? across(own, other) : across(other, own)) };
    });
    return { ids, lines };
  }, [inside, insides, byId, home, type]);

  useEffect(() => {
    const sheet = board.current;
    if (!sheet) return;
    if (!home) sheet.look([0, 0, ...size], { least: PACKAGE.legible, most: CLOSE });
    // 이름과 설명은 왼쪽 칸에 있다: 속 그림에 꽉 맞춘다
    else if (!type) sheet.look(home.view);
    else
      sheet.look(placed(type.box, home.view, home.scale), {
        ...{ least: READABLE / home.scale, most: 1 / home.scale, keep: true },
      });
  }, [board, size, home, type]);

  const point = ({ target, pointerType }: PointerEvent) => {
    const card = pointerType === "mouse" && (target as Element).closest<HTMLElement>("[data-id]");
    setPointed(card ? card.dataset.id! : null);
  };
  /** 속의 상자는 수백 개라 저마다 듣지 않고 여기서 한 번에 듣는다 */
  const press = ({ target }: MouseEvent) => {
    const hit = (target as Element).closest<HTMLElement>("[data-type],[data-file]");
    const own = byId.get(hit?.closest<HTMLElement>("[data-id]")?.dataset.id ?? "");
    if (!hit || !own) return;
    const { type: id, file } = hit.dataset;
    if (id !== undefined) navigate(pathOf(spotOf(own.id, id === chosen.type ? null : id)));
    else {
      const { box } = insides.get(own.id)!.files[Number(file)]!;
      board.current?.look(placed(box, own.view, own.scale));
    }
  };

  // 타입을 골랐으면 그 관계가, 아니면 가리키거나 고른 꾸러미의 의존이 또렷하다
  const lit = type ? null : (pointed ?? home?.id ?? null);
  const near = useMemo(() => {
    if (!lit) return null;
    const { uses = [] } = byId.get(lit)!;
    const users = packages.filter((one) => one.uses?.includes(lit)).map(({ id }) => id);
    return new Set([lit, ...uses, ...users]);
  }, [lit, byId, packages]);

  return (
    <Sheet
      ref={board}
      {...{ size, most }}
      // 끄는 손을 붙잡지 않게 틈틈이 그린다
      onView={(zoom, seen) => startTransition(() => setView({ zoom, seen }))}
      onWhole={() => {
        board.current?.look([0, 0, ...size], { most: CLOSE });
        if (home) navigate(pathOf(spotOf(null)));
      }}
    >
      <div
        onClick={press}
        onPointerOver={point}
        onPointerLeave={() => setPointed(null)}
        className="absolute inset-0 [text-rendering:geometricPrecision]"
      >
        {areas.map(({ repo, box }) => (
          <section
            key={repo}
            style={{
              ...{ ...seat(box), paddingInline: PACKAGE.pad },
              borderRadius: "min(20px, 28px / var(--zoom))",
            }}
            className="absolute bg-raised pt-3.5"
          >
            <h2
              style={{
                fontSize: `min(34px, max(17px / var(--zoom), min(${PACKAGE.repo}px, 40px / var(--zoom))))`,
              }}
              className="font-title leading-[1.2] font-[650] tracking-[-0.04em]"
            >
              {repos.find(({ id }) => id === repo)?.title ?? repo}
            </h2>
          </section>
        ))}
        <svg
          viewBox={`0 0 ${size.join(" ")}`}
          fill="none"
          aria-hidden
          className="absolute inset-0 size-full overflow-visible"
        >
          {uses.map(({ from, to, path }) => (
            <g
              key={`${from} ${to}`}
              data-mine={(!!lit && (from === lit || to === lit)) || undefined}
              data-off={(!!near && from !== lit && to !== lit) || !!type || undefined}
              className="fill-mute stroke-mute transition-opacity duration-250 data-mine:fill-accent data-mine:stroke-accent data-off:opacity-20"
            >
              <path d={bent(path, 7)} fill="none" style={{ strokeWidth: steady(1.2) }} />
              <Head from={path.at(-2)!} to={path.at(-1)!} />
            </g>
          ))}
        </svg>
        {packages.map((one) => (
          <Parcel
            key={one.id}
            {...{ one, seen, zoom }}
            inside={insides.get(one.id)}
            most={inside?.most}
            chosen={one.id === home?.id}
            type={one.id === home?.id ? (type?.id ?? null) : null}
            kin={kin?.ids.get(one.id) ?? null}
            off={kin ? !kin.ids.has(one.id) : !!near && !near.has(one.id)}
          />
        ))}
        {kin && (
          <svg
            viewBox={`0 0 ${size.join(" ")}`}
            fill="none"
            aria-hidden
            className="pointer-events-none absolute inset-0 size-full overflow-visible fill-accent stroke-accent"
          >
            {kin.lines.map(({ how, path, tip: [from, to] }, i) => (
              <g key={i} className={how === "uses" ? "opacity-35" : undefined}>
                <path d={path} fill="none" style={{ strokeWidth: steady(1.8) }} />
                <Head from={from} to={to} />
              </g>
            ))}
          </svg>
        )}
      </div>
    </Sheet>
  );
}

interface ParcelProps {
  one: Package;
  /** 창에 보이는 판의 상자와 배율 */
  seen: Box;
  zoom: number;
  inside: CodeInside["packages"][number] | undefined;
  most: CodeInside["most"] | undefined;
  chosen: boolean;
  /** 이 안에서 고른 타입 */
  type: string | null;
  /** 이 안에서 또렷해야 하는 타입들 */
  kin: Set<string> | null;
  off: boolean;
}

function Parcel({ one, seen, zoom, inside, most, chosen, type, kin, off }: ParcelProps) {
  const { id, title, note, box, view, scale } = one;
  const [x, y] = box;
  const near = touches(seen, box);
  const level: Level = near ? levelOf(zoom * scale) : "far";
  // 보이는 파일의 차례. 글자로 넘기면 그대로일 때 속을 다시 그리지 않는다
  const files =
    level !== "far" && inside
      ? inside.files
          .flatMap((file, i) => (touches(seen, placed(file.box, view, scale)) ? [i] : []))
          .join()
      : "";
  return (
    <div
      data-id={id}
      data-off={off || undefined}
      style={seat(box)}
      className="absolute transition-opacity duration-250 data-off:opacity-35"
    >
      <Link
        to={pathOf(spotOf(id))}
        draggable={false}
        data-chosen={chosen || undefined}
        style={{ borderRadius: "min(9px, 14px / var(--zoom))" }}
        aria-label={title}
        className="absolute inset-0 bg-card transition-shadow duration-250 hover:shadow-[0_0_0_calc(2px/var(--zoom))_var(--color-accent)] data-chosen:shadow-[0_0_0_calc(2px/var(--zoom))_var(--color-accent)]"
      />
      {inside && most && (
        <Inside
          {...{ inside, level, files, most, type, kin, scale }}
          size={level === "files" ? Math.round(zoom * scale * 100) / 100 : 0}
          folder={one.folder}
          at={[view[0] - x, view[1] - y, view[2] / scale, view[3] / scale].join()}
        />
      )}
      <span
        style={{
          // 화면의 픽셀로 놓고 배율만큼 줄인다: 글자의 크기가 1 ~ 2 px이면 브라우저가 줄의 높이를 반올림해 글이 잘린다
          width: `calc(${box[2] - PACKAGE.side * 2}px * var(--zoom))`,
          translate: `${PACKAGE.side}px ${PACKAGE.above}px`,
          scale: "calc(1 / var(--zoom))",
        }}
        className="pointer-events-none absolute top-0 left-0 block origin-top-left"
      >
        <b
          data-far={level === "far" || undefined}
          style={{
            fontSize: `min(28px, max(${PACKAGE.least}px, ${PACKAGE.name}px * var(--zoom)))`,
            lineHeight: PACKAGE.line,
          }}
          // 멀리서는 이름이 상자에 견주어 커서 속의 점들 위에 선다
          className="block font-[650] tracking-[-0.03em] data-far:-mx-1 data-far:bg-card data-far:px-1"
        >
          {title}
        </b>
        {near && zoom > NOTED && (
          <span className="mt-1 line-clamp-2 text-[0.8125rem]/[1.35] text-mute">{note}</span>
        )}
      </span>
    </div>
  );
}
