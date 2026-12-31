// 자리 정하기 도구 ELK. 하나를 만들어 같이 쓴다.

import { createRequire } from "node:module";

import type { ELK, ELKConstructorArguments } from "elkjs/lib/elk-api.js";

// 꾸러미가 CommonJS인데 적힌 타입은 ES 모듈이라 import로는 어긋난다
const make = createRequire(import.meta.url)("elkjs/lib/elk.bundled.js") as new (
  args?: ELKConstructorArguments,
) => ELK;

export const elk = new make();
