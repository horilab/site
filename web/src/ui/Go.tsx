// 알약 단추. 주소를 주면 거기로 가고, 할 일을 주면 그것을 한다.

import type { ReactNode } from "react";
import { Link } from "wouter";

import { NEXT } from "./glyphs";
import { Icon } from "./Icon";

type GoProps = {
  children: ReactNode;
  /** 좁은 화면에서 남는 폭을 채운다 */
  wide?: boolean;
} & ({ to: string } | { onGo: () => void; disabled?: boolean });

export function Go({ children, wide = false, ...how }: GoProps) {
  const look = `inline-flex h-14.5 shrink-0 items-center gap-3.5 rounded-full bg-ink pr-6 pl-7 text-lg font-[650] tracking-[-0.02em] text-on-ink transition-[gap] duration-300 ease-out hover:gap-5 disabled:pointer-events-none disabled:opacity-35 tall:h-14 tall:pr-5 tall:pl-6 tall:text-[17px] ${wide ? "tall:flex-1 tall:justify-center" : ""}`;
  const inside = (
    <>
      {children}
      <Icon of={NEXT} />
    </>
  );
  if ("to" in how) {
    return (
      <Link to={how.to} className={look}>
        {inside}
      </Link>
    );
  }
  return (
    <button type="button" onClick={how.onGo} disabled={how.disabled} className={look}>
      {inside}
    </button>
  );
}
