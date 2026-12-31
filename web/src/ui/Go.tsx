// 알약 단추. 누르면 그 주소로 간다.

import type { ReactNode } from "react";
import { Link } from "wouter";

export function Go({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link
      to={to}
      className="inline-flex h-14.5 shrink-0 items-center gap-3.5 rounded-full bg-ink pr-6 pl-7 text-lg font-[650] tracking-[-0.02em] text-on-ink transition-[gap] duration-300 ease-out hover:gap-5 tall:h-14 tall:pr-5 tall:pl-6 tall:text-[17px]"
    >
      {children}
      <svg
        className="size-5"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M4 12h15M13 6l6 6-6 6" />
      </svg>
    </Link>
  );
}
