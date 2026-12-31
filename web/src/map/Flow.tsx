// 흐름: 실제로 오간 메시지를 위에서 아래로. 세로 줄이 도는 것이고, 가로 화살표가 메시지다

import { Fragment, useMemo } from "react";
import { Link } from "wouter";

import type { Flow as Whole, Loop, Row } from "../contract/map";
import { lasting } from "./logic/facts";
import { depthOf, toldOf } from "./logic/rows";
import { pathOf, type Spot } from "./logic/spot";

interface FlowProps {
  flow: Whole;
  /** 도는 것의 이름 */
  titleOf: (program: string) => string;
  /** 이 이름의 타입이 코드에 있으면 그 자리 */
  typeOf: (name: string) => Spot | null;
}

export function Flow({ flow: { lanes, rows, loops = [] }, titleOf, typeOf }: FlowProps) {
  const told = useMemo(() => toldOf(rows), [rows]);

  return (
    <div
      className="grid pb-24 [--lane:minmax(8.75rem,1fr)] [--time:4.5rem] [--told:minmax(11rem,17rem)] tall:[--lane:minmax(0,1fr)] tall:[--time:0px] tall:[--told:0px]"
      style={{
        gridTemplateColumns: `var(--time) repeat(${lanes.length}, var(--lane)) var(--told)`,
      }}
    >
      {lanes.map((id, i) => (
        <div
          key={id}
          style={{ gridColumn: i + 2, gridRow: 1 }}
          className="sticky top-0 z-2 flex items-end justify-center bg-ground px-1 pt-(--top) pb-3 text-center"
        >
          <Link
            to={pathOf({ view: "system", program: id })}
            className="rounded-full bg-ink px-4 py-2 text-[0.9375rem]/[1.25] font-[650] text-balance text-on-ink transition-colors hover:bg-accent hover:text-white tall:rounded-xl tall:px-2 tall:text-xs"
          >
            {titleOf(id)}
          </Link>
        </div>
      ))}
      {lanes.map((id, i) => (
        <i
          key={id}
          aria-hidden
          style={{ gridColumn: i + 2, gridRow: `2 / span ${rows.length + 1}` }}
          className="w-px justify-self-center bg-faint"
        />
      ))}
      {loops.map((loop) => (
        <Again key={`${loop.first} ${loop.last}`} {...{ loop, rows, loops }} />
      ))}
      {rows.map((row, i) => (
        <Fragment key={i}>
          <time
            style={{ gridColumn: 1, gridRow: i + 2 }}
            className="self-end pb-1.5 text-[0.8125rem]/none text-mute tabular-nums tall:hidden"
          >
            {told[i]!.time && `+${lasting(row.at)}`}
          </time>
          <Message row={row} line={i + 2} to={typeOf(row.name)} />
          {told[i]!.note && (
            <p
              style={{ gridRow: i + 2 }}
              className="col-start-[-2] self-end pb-1 pl-5 text-[0.8125rem]/[1.35] text-mute tall:hidden"
            >
              {row.note}
            </p>
          )}
        </Fragment>
      ))}
    </div>
  );
}

/** 이름은 낱말 사이에서만 줄을 바꾼다: SelectRequest → Select, Request */
const words = (name: string) =>
  name.split(/(?<=[a-z0-9])(?=[A-Z])|(?<=[_,])/).map((word, i) => (
    <Fragment key={i}>
      {i > 0 && <wbr />}
      {word}
    </Fragment>
  ));

function Message({ row, line, to }: { row: Row; line: number; to: Spot | null }) {
  const { from, to: into, kind, name, took } = row;
  const [left, right] = [Math.min(from, into), Math.max(from, into)];
  const label = (
    <>
      {to ? (
        <Link to={pathOf(to)} className="hover:text-accent">
          {words(name)}
        </Link>
      ) : (
        words(name)
      )}
      {!!took && <small className="ml-2 font-normal text-mute">{lasting(took)}</small>}
    </>
  );
  if (from === into)
    return (
      <p
        style={{ gridColumn: from + 2, gridRow: line }}
        className="relative my-1.5 max-w-full self-end justify-self-center rounded-lg bg-card px-3 py-1.5 text-center text-[0.875rem]/[1.3] font-[550] wrap-anywhere tall:px-1.5 tall:text-[0.6875rem]"
      >
        {label}
      </p>
    );
  return (
    <div
      style={{
        gridColumn: `${left + 2} / ${right + 3}`,
        gridRow: line,
        paddingInline: `calc(50% / ${right - left + 1})`,
      }}
      className="relative flex min-h-11 flex-col justify-end"
    >
      <span className="px-3 pb-1 text-center text-[0.875rem]/[1.3] font-[550] wrap-anywhere tall:px-0.5 tall:text-[0.6875rem]">
        {label}
      </span>
      <i
        aria-hidden
        data-back={into < from || undefined}
        data-reply={kind === "reply" || undefined}
        className="relative mx-0.5 mb-1.5 block border-t-[1.5px] border-ink after:absolute after:top-[-5.25px] after:right-0 after:border-y-[4.5px] after:border-l-8 after:border-y-transparent after:border-l-ink data-back:-scale-x-100 data-reply:border-dashed data-reply:border-mute data-reply:after:border-l-mute"
      />
    </div>
  );
}

/** 되풀이된 줄들을 싸는 테두리. 안에 든 것은 조금 좁다 */
function Again({ loop, rows, loops }: { loop: Loop; rows: Row[]; loops: Loop[] }) {
  const { first, last, times } = loop;
  const own = rows.slice(first, last + 1).flatMap(({ from, to }) => [from, to]);
  return (
    <div
      style={{
        gridColumn: `${Math.min(...own) + 2} / ${Math.max(...own) + 3}`,
        gridRow: `${first + 2} / ${last + 3}`,
        marginInline: `calc(0.5rem + ${depthOf(loop, loops)} * 0.5rem)`,
      }}
      className="pointer-events-none relative -mb-1 rounded-xl border border-faint bg-raised/60"
    >
      <b className="absolute top-1/2 right-0 translate-x-1/2 -translate-y-1/2 rounded-full bg-raised px-2 py-1 text-xs/none font-[650] text-accent tabular-nums">
        {times}번
      </b>
    </div>
  );
}
