// 이름으로 찾기. 글을 치면 설명 칸 자리에 찾은 것이 나온다

import { type KeyboardEvent, type RefObject, useMemo } from "react";
import { Link, useLocation } from "wouter";

import type { Map as Whole } from "../contract/map";
import { CLOSE, FIND } from "../ui/glyphs";
import { Icon } from "../ui/Icon";
import { find } from "./logic/find";
import { pathOf } from "./logic/spot";

interface FinderProps {
  field: RefObject<HTMLInputElement | null>;
  map: Whole;
  text: string;
  onText: (text: string) => void;
}

export function Finder({ field, map, text, onText }: FinderProps) {
  const [, navigate] = useLocation();
  const press = ({ key, nativeEvent }: KeyboardEvent) => {
    if (key !== "Enter" || nativeEvent.isComposing) return;
    const [first] = find(map, text);
    if (!first) return;
    navigate(pathOf(first.spot));
    onText("");
    field.current?.blur();
  };
  return (
    <div className="flex h-11 items-center gap-2.5 rounded-full bg-card pr-3 pl-4">
      <Icon of={FIND} className="size-4 text-mute" />
      <input
        ref={field}
        value={text}
        onChange={({ target }) => onText(target.value)}
        onKeyDown={press}
        placeholder="이름으로 찾기"
        aria-label="이름으로 찾기"
        spellCheck={false}
        className="min-w-0 flex-1 bg-transparent text-[0.9375rem] outline-none placeholder:text-mute"
      />
      {text ? (
        <button type="button" aria-label="지우기" onClick={() => onText("")}>
          <Icon of={CLOSE} className="size-3.5 text-mute" />
        </button>
      ) : (
        <kbd className="rounded-md bg-raised px-1.5 py-0.5 font-sans text-xs text-mute tall:hidden">
          /
        </kbd>
      )}
    </div>
  );
}

interface HitsProps {
  map: Whole;
  text: string;
  /** 하나를 골랐다 */
  onChosen: () => void;
}

export function Hits({ map, text, onChosen }: HitsProps) {
  const hits = useMemo(() => find(map, text), [map, text]);
  if (!hits.length) return <p className="text-[0.9375rem] text-mute">그런 이름이 없습니다</p>;
  return (
    <ul>
      {hits.map(({ title, where, spot }) => (
        <li key={pathOf(spot)}>
          <Link to={pathOf(spot)} onClick={onChosen} className="block py-1.5 hover:text-accent">
            <span className="block text-[0.9375rem] font-[550] wrap-anywhere">{title}</span>
            <small className="block text-[0.8125rem] text-mute">{where}</small>
          </Link>
        </li>
      ))}
    </ul>
  );
}
