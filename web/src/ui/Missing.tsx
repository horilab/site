// 모르는 주소

import { HOME } from "./address";
import { Go } from "./Go";
import { Notice } from "./Notice";

export function Missing() {
  return (
    <Notice title="아직 없는 화면입니다">
      <Go to={HOME}>메인으로</Go>
    </Notice>
  );
}
