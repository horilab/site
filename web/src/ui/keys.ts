// 글쇠. 글자가 아니라 글쇠의 자리(code)로 본다: 한글을 치는 중이어도 같은 글쇠다.

import { useEffectEvent, useLayoutEffect } from "react";

export type Keys = Partial<Record<string, () => void>>;

export function useKeys(keys: Keys): void {
  const press = useEffectEvent((event: KeyboardEvent) => {
    const { code, ctrlKey, altKey, metaKey, repeat, target } = event;
    const act = keys[code];
    if (!act || ctrlKey || altKey || metaKey || !(target instanceof Element)) return;
    // 글을 치거나 막대를 쥐고 있으면 Esc만 듣는다
    if (code !== "Escape" && target.matches("textarea, input")) return;
    // Tab으로 온 단추의 Enter와 스페이스는 그 단추의 것이다
    if ((code === "Enter" || code === "Space") && target.matches("button, a")) return;
    event.preventDefault();
    // 누르고 있으면 넘기기만 이어 간다
    if (!repeat || code.startsWith("Arrow")) act();
  });
  // 화면이 붙는 그 순간부터 듣는다. useEffect는 그린 뒤에 걸려, 그 틈에 누른 글쇠를 놓친다
  useLayoutEffect(() => {
    const listen = (event: KeyboardEvent) => press(event);
    addEventListener("keydown", listen);
    return () => removeEventListener("keydown", listen);
  }, []);
}
