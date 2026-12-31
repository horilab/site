// 화면 맨 위: 이름(누르면 메인)과 밝게·어둡게

import { Link } from "wouter";

import { HOME } from "./address";

interface HeaderProps {
  dark: boolean;
  onDark: (dark: boolean) => void;
}

export function Header({ dark, onDark }: HeaderProps) {
  return (
    <header className="flex items-center justify-between py-[clamp(20px,2.6vw,38px)]">
      <Link to={HOME} className="font-title text-2xl/none font-extrabold tracking-[-0.045em]">
        horilab
      </Link>
      <button
        type="button"
        aria-label="어두운 화면"
        aria-pressed={dark}
        onClick={() => onDark(!dark)}
      >
        <svg
          className="block size-6"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" />
        </svg>
      </button>
    </header>
  );
}
