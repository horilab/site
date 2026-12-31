// 화면의 시작. 밝게·어둡게를 문서에 걸고, 묶음의 표를 받아 화면을 띄운다.

import "../ui/theme.css";

import { type ReactNode, StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { loadIndex } from "../data/bundle";
import { link } from "../data/link";
import { type Theme, useTheme } from "../data/theme";
import { App } from "./App";
import { Broken, Trouble } from "./Broken";

const wear = (theme: Theme) => (document.documentElement.dataset.theme = theme);
wear(useTheme.getState());
useTheme.subscribe(wear);

const root = createRoot(document.getElementById("root")!);
const show = (screen: ReactNode) => root.render(<StrictMode>{screen}</StrictMode>);
// 받은 뒤에 띄운다. 기다리는 일을 React(Suspense)에 맡기면 다 받고도 0.3초를 더 기다린다
loadIndex().then(
  () =>
    show(
      <Broken>
        <App />
      </Broken>,
    ),
  (error: unknown) => show(<Trouble error={error} />),
);
link();
