// 고른 것의 설명: 무엇이고, 무엇으로 되어 있고, 무엇과 이어지나. 줄을 누르면 거기로 간다

import { Link } from "wouter";

import { BACK, NEXT } from "../ui/glyphs";
import { Icon } from "../ui/Icon";
import type { Box } from "./logic/camera";
import type { Fact, Facts } from "./logic/facts";
import { pathOf } from "./logic/spot";

interface DetailProps {
  facts: Facts;
  /** 이름이 바로 위에 이미 있다 */
  named?: boolean;
  onLook: (box: Box) => void;
}

export function Detail({ facts, named = false, onLook }: DetailProps) {
  const { within, title, note, about, lists, source } = facts;
  return (
    <article className="text-[0.9375rem]/[1.5]">
      {within.length > 0 && (
        <p className="mb-1 flex flex-wrap gap-x-2 text-[0.8125rem] text-mute">
          {within.map((fact, i) => (
            <span key={i} className="flex gap-x-2">
              {i > 0 && <span aria-hidden>/</span>}
              <Go fact={fact} onLook={onLook} className="hover:text-ink">
                {fact.text}
              </Go>
            </span>
          ))}
        </p>
      )}
      {!named && (
        <h2 className="text-[1.375rem]/[1.25] font-[650] tracking-[-0.03em] wrap-anywhere">
          {title}
        </h2>
      )}
      {note && <p className="mt-1.5">{note}</p>}
      {about.map((text) => (
        <p key={text} className="mt-2 text-mute">
          {text}
        </p>
      ))}
      {source && (
        <a
          href={source.href}
          target="_blank"
          rel="noreferrer"
          className="mt-2 inline-block text-[0.8125rem] text-mute underline decoration-faint underline-offset-4 wrap-anywhere hover:text-ink"
        >
          {source.text}
        </a>
      )}
      {lists.map(({ title, facts }) => (
        <section key={title} className="mt-6">
          <h3 className="mb-1.5 text-[0.8125rem] font-[550] text-mute">{title}</h3>
          <ul>
            {facts.map((fact, i) => (
              <li key={i}>
                <Line fact={fact} onLook={onLook} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </article>
  );
}

interface LineProps {
  fact: Fact;
  onLook: (box: Box) => void;
}

/** 목록의 한 줄: 이름과 그 아래의 작은 글 */
export function Line({ fact, onLook }: LineProps) {
  const { text, note, way } = fact;
  return (
    <Go
      fact={fact}
      onLook={onLook}
      className="group/line flex w-full items-start gap-2.5 py-1 text-left"
    >
      {way && (
        <Icon
          of={way === "out" ? NEXT : BACK}
          className="mt-[0.28em] size-3.5 text-mute group-[:is(a,button):hover]/line:text-accent"
        />
      )}
      <span className="min-w-0">
        <span className="block font-[550] wrap-anywhere group-[:is(a,button):hover]/line:text-accent">
          {text}
        </span>
        {note && (
          <small className="block text-[0.8125rem]/[1.4] text-mute wrap-anywhere">{note}</small>
        )}
      </span>
    </Go>
  );
}

interface GoProps extends LineProps {
  className: string;
  children: React.ReactNode;
}

/** 갈 곳이 있으면 링크, 볼 상자가 있으면 단추, 없으면 글 */
function Go({ fact: { to, look }, onLook, className, children }: GoProps) {
  if (to)
    return (
      <Link to={pathOf(to)} className={className}>
        {children}
      </Link>
    );
  if (look)
    return (
      <button type="button" onClick={() => onLook(look)} className={className}>
        {children}
      </button>
    );
  return <span className={className}>{children}</span>;
}
