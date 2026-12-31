// 주소마다 어느 화면을 보이나

import { Route, Switch } from "wouter";

import type { Index } from "../contract/index";
import { Home } from "../home/Home";
import { HOME } from "../ui/address";
import { Go } from "../ui/Go";
import { Notice } from "../ui/Notice";

export function App({ index }: { index: Index }) {
  return (
    <Switch>
      <Route path={HOME}>
        <Home index={index} />
      </Route>
      <Route>
        <Notice title="아직 없는 화면입니다">
          <Go to={HOME}>메인으로</Go>
        </Notice>
      </Route>
    </Switch>
  );
}
