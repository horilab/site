// 밝은 화면과 어두운 화면. 고른 적이 없으면 기기의 설정을 따른다.

import { create } from "zustand";

export type Theme = "light" | "dark";

const KEY = "site.theme";
const device = matchMedia("(prefers-color-scheme: dark)");

function now(): Theme {
  const chosen = localStorage.getItem(KEY);
  if (chosen === "light" || chosen === "dark") return chosen;
  return device.matches ? "dark" : "light";
}

export const useTheme = create<Theme>(now);

const follow = () => useTheme.setState(now(), true);
device.addEventListener("change", follow);

export function chooseTheme(theme: Theme): void {
  localStorage.setItem(KEY, theme);
  follow();
}
