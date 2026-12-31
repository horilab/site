// 가이드 그림의 색. 빛을 셈하지 않는 그림이라 여기 적은 값이 그대로 화면에 나온다.

import { Color, LinearSRGBColorSpace } from "three/webgpu";

import type { Look } from "../contract/guide";

export type Theme = "light" | "dark";

/** 부품을 칠하는 법: own 제 색, pale 이미 조립된 것(제 색을 옅게), hot 이번에 조립할 것 */
export type Tone = "own" | "pale" | "hot";

const OWN: Record<Look, string> = {
  white: "#f7f7f5",
  black: "#3f4348",
  letter: "#3a3d41",
  servo: "#2f3236",
  metal: "#b4b9be",
  wire: "#2e3135",
  tie: "#2e3135",
  camera: "#c9ccd0",
};

const PALE: Record<Theme, Record<Look, string>> = {
  light: {
    white: "#f7f7f5",
    black: "#b1b5b9",
    letter: "#bfc2c5",
    servo: "#a2a6ab",
    metal: "#dadde0",
    wire: "#94989d",
    tie: "#94989d",
    camera: "#d0d3d6",
  },
  dark: {
    white: "#b4b6b8",
    black: "#64676b",
    letter: "#76797c",
    servo: "#575a5e",
    metal: "#969a9e",
    wire: "#575a5e",
    tie: "#575a5e",
    camera: "#888b8f",
  },
};

const HOT: Record<Theme, string> = { light: "#3b7dff", dark: "#5b95ff" };

export function colorOf(look: Look, tone: Tone, theme: Theme): string {
  if (tone === "hot") return HOT[theme];
  return tone === "own" ? OWN[look] : PALE[theme][look];
}

/** 선과 바탕에 쓰는 색 */
export interface Lines {
  /** 부품 테두리 */
  dark: string;
  /** 어두운 부품끼리 만나는 자리의 테두리 */
  light: string;
  /** 바탕이 어두우면 1: 어두운 부품과 바탕 사이에도 밝은 선을 긋는다 */
  onDark: 0 | 1;
  /** 잘린 면과 속이 보이는 면 */
  cap: string;
  /** 이번 것의 테두리 */
  accent: string;
}

export const LINES: Record<Theme, Lines> = {
  light: { dark: "#17191c", light: "#a4a9ae", onDark: 0, cap: "#8f959b", accent: "#0b5cff" },
  dark: { dark: "#0b0c0d", light: "#a4a9ae", onDark: 1, cap: "#4b4e52", accent: "#4d8aff" },
};

/** 공구와 손 화살의 색. onDark는 어두운 화면에서 글 옆의 작은 그림에 그리는 공구다 */
export const GEAR = {
  key: "#6d7277",
  blade: "#c2c6ca",
  handle: "#5a5e63",
  push: "#26282b",
  onDark: "#c6cacf",
};

/** 맞는 모습과 틀린 모습의 색: 둘레를 자른 면, 맞닿는 것, 이번 것 */
export const COMPARED = { cap: "#d3d6d9", against: "#8a9096", right: HOT.light, wrong: "#ff6a5c" };

/**
 * 적은 값 그대로의 색. three는 색을 빛의 값으로 바꾸어 담는데, 이 그림은 빛을 셈하지 않으므로 바꾸지 않는다.
 * three의 전역 색 설정은 건드리지 않는다: 메인 화면은 그 설정으로 빛을 셈한다.
 */
export function flat(hex: string): Color {
  return new Color().setStyle(hex, LinearSRGBColorSpace);
}
