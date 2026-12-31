// @vitest-environment happy-dom
// 글쇠: 화면이 붙는 순간부터 듣는다

import { createElement, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";

import { useKeys } from "../src/ui/keys";

it("화면이 붙은 바로 그때 누른 글쇠도 듣는다", async () => {
  let pressed = 0;
  const Board = () => {
    useKeys({ Slash: () => pressed++ });
    return null;
  };
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  await new Promise<void>((shown) => {
    const Screen = () => {
      useLayoutEffect(() => {
        document.body.dispatchEvent(new KeyboardEvent("keydown", { code: "Slash", bubbles: true }));
        shown();
      }, []);
      return createElement(Board);
    };
    root.render(createElement(Screen));
  });
  expect(pressed).toBe(1);
  root.unmount();
});
