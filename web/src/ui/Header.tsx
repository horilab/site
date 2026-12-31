// 화면 맨 위: 이름(누르면 메인)과 밝게·어둡게. 화면마다의 단추(children)는 그 사이에 선다.

import type { ReactNode } from "react";
import { Link } from "wouter";

import { HOME } from "./address";
import { THEME } from "./glyphs";
import { Icon } from "./Icon";

interface HeaderProps {
  dark: boolean;
  onDark: (dark: boolean) => void;
  children?: ReactNode;
}

export function Header({ dark, onDark, children }: HeaderProps) {
  return (
    <header className="flex items-center justify-between py-[clamp(1.25rem,2.6vw,2.375rem)]">
      <Link to={HOME} className="font-title text-2xl/none font-extrabold tracking-[-0.045em]">
        horilab
      </Link>
      <div className="flex items-center gap-6.5 tall:gap-4">
        {children}
        <button
          type="button"
          aria-label="어두운 화면"
          aria-pressed={dark}
          onClick={() => onDark(!dark)}
        >
          <Icon of={THEME} className="block size-6" />
        </button>
      </div>
    </header>
  );
}
