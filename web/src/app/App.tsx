// 주소마다 어느 화면을 보이나

import { Route, Switch } from "wouter";

import type { Index } from "../contract/index";
import { Guide } from "../guide/Guide";
import { Home } from "../home/Home";
import { GUIDE, HOME } from "../ui/address";
import { Missing } from "../ui/Missing";

export function App({ index }: { index: Index }) {
  return (
    <Switch>
      <Route path={HOME}>
        <Home index={index} />
      </Route>
      <Route path={GUIDE}>
        <Guide index={index} />
      </Route>
      <Route>
        <Missing />
      </Route>
    </Switch>
  );
}
