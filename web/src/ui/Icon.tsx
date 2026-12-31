// 그림 글자 하나. 크기는 className으로, 색은 글자의 색을 따른다.

import type { Glyph } from "./glyphs";

interface IconProps {
  of: Glyph;
  className?: string;
}

export function Icon({ of: { line, stroke = 2.4, fill }, className = "size-5" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={`shrink-0 ${className}`}
    >
      {line && <path d={line} />}
      {fill && <path d={fill} fill="currentColor" stroke="none" />}
    </svg>
  );
}
