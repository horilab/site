// 주소마다 어느 화면을 보이나

import { Route, Switch } from "wouter";

import { useIndex } from "../data/bundle";
import { Guide } from "../guide/Guide";
import { Home } from "../home/Home";
import { Atlas } from "../map/Atlas";
import { GUIDE, HOME, MAP_AT } from "../ui/address";
import { Missing } from "../ui/Missing";

export function App() {
  // 표를 받은 뒤에 띄운다 (main)
  const index = useIndex(({ index }) => index)!;
  return (
    <Switch>
      <Route path={HOME}>
        <Home index={index} />
      </Route>
      <Route path={MAP_AT}>
        <Atlas index={index} />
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
