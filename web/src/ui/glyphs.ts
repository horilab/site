// 단추와 이름표의 그림 글자. 24칸 안에 그은 길만 적어 둔다: React에서는 Icon이, 3D 위의 이름표에서는 guide/marks.ts가 그린다.

export interface Glyph {
  /** 선으로 긋는 길과 그 굵기 */
  line?: string;
  stroke?: number;
  /** 안을 채우는 길 */
  fill?: string;
}

export const NEXT: Glyph = { line: "M4 12h15M13 6l6 6-6 6" };
export const BACK: Glyph = { line: "M20 12H5M11 6l-6 6 6 6" };
export const CHECK: Glyph = { line: "M4.5 12.5l5 5L19.5 6.5", stroke: 4.4 };
export const CROSS: Glyph = { line: "M5.5 5.5l13 13M18.5 5.5l-13 13", stroke: 5 };
export const LOOK: Glyph = { line: "M12 6.5v7M12 18.5v0", stroke: 4.4 };
export const CLOSE: Glyph = { line: "M5 5l14 14M19 5L5 19" };
export const PLAY: Glyph = { fill: "M5.5 3v18L20.5 12z" };
export const PAUSE: Glyph = { fill: "M4.8 3.6h5v16.8h-5zM14.2 3.6h5v16.8h-5z" };
export const RETURN: Glyph = { line: "M4.5 12a8 8 0 1 0 2.6-5.9L4 9M4 4v5h5" };
export const FLIP: Glyph = {
  line: "M20 11a8 8 0 0 0-14-4.6L3.5 9M3.5 4v5h5M4 13a8 8 0 0 0 14 4.6l2.5-2.6M20.5 20v-5h-5",
  stroke: 2.6,
};
export const THEME: Glyph = {
  line: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
  stroke: 2,
  fill: "M12 3a9 9 0 0 1 0 18z",
};
export const CLOSER: Glyph = { line: "M12 5v14M5 12h14" };
export const FARTHER: Glyph = { line: "M5 12h14" };
export const WHOLE: Glyph = { line: "M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5" };
export const FIND: Glyph = { line: "M17 17l4 4M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0" };
