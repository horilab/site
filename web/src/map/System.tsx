// 구조: 어느 기기에서 무엇이 돌고 무엇과 이어지나. 고르거나 가리키면 그것과 이어진 것만 또렷하다

import { type PointerEvent, type RefObject, useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";

import type { ProgramKind, System as Whole } from "../contract/map";
import { around, seat } from "./logic/camera";
import { bent, DASH, head, THICK } from "./logic/lines";
import { SYSTEM } from "./logic/sizes";
import { pathOf, type Spot } from "./logic/spot";
import { Sheet, type SheetHandle } from "./Sheet";

/** 글이 읽히는 가장 작은 배율과 가장 크게 보는 배율 */
const LEGIBLE = 0.62;
const CLOSE = 1.5;
const CLOSEST = 3;

const LOOKS: Record<ProgramKind, string> = {
  program: "bg-card",
  screen: "bg-card",
  bus: "bg-ink text-on-ink",
  store: "bg-card rounded-b-[1.4em]",
  thing: "bg-transparent border border-faint",
};

const spotOf = (program: string | null): Spot => ({ view: "system", program });

interface SystemProps {
  board: RefObject<SheetHandle | null>;
  system: Whole;
  chosen: string | null;
}

export function System({ board, system, chosen }: SystemProps) {
  const { size, places, programs, links } = system;
  const [, navigate] = useLocation();
  const [pointed, setPointed] = useState<string | null>(null);

  const near = useMemo(() => {
    const all = new Map(programs.map(({ id }) => [id, new Set([id])]));
    for (const { from, to } of links) {
      all.get(from)!.add(to);
      all.get(to)!.add(from);
    }
    return all;
  }, [programs, links]);

  useEffect(() => {
    const main = programs.find(({ id }) => id === chosen)?.box;
    if (!main) {
      board.current?.look([0, 0, ...size], { least: LEGIBLE, most: CLOSE });
      return;
    }
    const boxes = programs.filter(({ id }) => near.get(chosen!)!.has(id)).map(({ box }) => box);
    board.current?.look(around(boxes), { least: LEGIBLE, most: CLOSE, main, keep: true });
  }, [board, chosen, near, programs, size]);

  const point = ({ target, pointerType }: PointerEvent) => {
    const card = pointerType === "mouse" && (target as Element).closest<HTMLElement>("[data-id]");
    setPointed(card ? card.dataset.id! : null);
  };
  const lit = pointed ?? chosen;
  const kin = (lit && near.get(lit)) || null;

  return (
    <Sheet
      ref={board}
      size={size}
      most={CLOSEST}
      onWhole={() => {
        board.current?.look([0, 0, ...size], { least: 0, most: CLOSE });
        if (chosen) navigate(pathOf(spotOf(null)));
      }}
    >
      <div
        onPointerOver={point}
        onPointerLeave={() => setPointed(null)}
        className="absolute inset-0"
        style={{ fontSize: SYSTEM.note, lineHeight: `${SYSTEM.row}px` }}
      >
        {places.map(({ id, title, note, box }) => (
          <section
            key={id}
            aria-label={title}
            style={{ ...seat(box), paddingInline: SYSTEM.edge }}
            className="absolute rounded-[1.25rem] bg-raised pt-3.5"
          >
            <h2 className="font-title text-lg/[1.3] font-[650] tracking-[-0.04em]">{title}</h2>
            <p className="truncate text-mute">{note}</p>
          </section>
        ))}
        <svg
          viewBox={`0 0 ${size.join(" ")}`}
          fill="none"
          aria-hidden
          className="absolute inset-0 size-full overflow-visible"
        >
          {links.map(({ from, to, kind, path }, i) => {
            const mine = lit !== null && (from === lit || to === lit);
            return (
              <g
                key={i}
                data-mine={mine || undefined}
                data-off={(kin && !mine) || undefined}
                className="fill-mute stroke-mute transition-opacity duration-250 data-mine:fill-accent data-mine:stroke-accent data-off:opacity-15"
              >
                <path
                  d={bent(path, 9, kind === "wire" ? 0 : 5)}
                  fill="none"
                  strokeWidth={THICK[kind] + (mine ? 0.6 : 0)}
                  strokeDasharray={DASH[kind]}
                  strokeLinecap="round"
                />
                {kind !== "wire" && <path d={head(path, 8)} stroke="none" />}
              </g>
            );
          })}
        </svg>
        {programs.map(({ id, title, note, kind, box }) => (
          <Link
            key={id}
            to={pathOf(spotOf(id === chosen ? null : id))}
            draggable={false}
            data-id={id}
            data-chosen={id === chosen || undefined}
            data-off={(kin && !kin.has(id)) || undefined}
            style={{ ...seat(box), paddingInline: SYSTEM.side }}
            className={`absolute rounded-[0.7rem] transition-[opacity,box-shadow] duration-250 outline-accent hover:shadow-[0_0_0_2px_var(--color-accent)] data-chosen:shadow-[0_0_0_2.5px_var(--color-accent)] data-off:opacity-35 ${LOOKS[kind]} ${kind === "bus" ? "grid items-center" : "pt-[11px]"}`}
          >
            <span className="flex items-baseline gap-3">
              <b
                className="shrink-0 font-[650] tracking-[-0.02em]"
                style={{ fontSize: SYSTEM.name }}
              >
                {title}
              </b>
              {kind === "bus" && <span className="truncate opacity-65">{note}</span>}
            </span>
            {kind !== "bus" && <span className="mt-0.5 block text-mute">{note}</span>}
          </Link>
        ))}
      </div>
    </Sheet>
  );
}
