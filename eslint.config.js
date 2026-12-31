// 화면과 도구의 ESLint 설정. 화면의 경계(docs/decisions/0001-site-build.md의 3)를 여기서 막는다.
//
// 폴더마다 무엇을 부를 수 있는지는 FOLDERS 표 하나에 있다. 어긴 코드가 정말 막히는지는 tools/test/walls.test.ts가 본다.

import { join } from "node:path";

import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import { createTypeScriptImportResolver } from "eslint-import-resolver-typescript";
import { createNodeResolver, importX } from "eslint-plugin-import-x";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import globals from "globals";
import tseslint from "typescript-eslint";

const ROOT = import.meta.dirname;
/** 시험과 설정 파일만 개발용 꾸러미(워크스페이스 뿌리의 도구 포함)를 쓴다 */
const DEV_FILES = ["**/test/**", "**/e2e/**", "**/*.config.*"];

const REACT = ["react", "react/*", "react-dom", "react-dom/*", "@react-three/*"];
const THREE = ["three", "three/*", "@react-three/*"];
const STATE = ["zustand", "zustand/*"];

/** 화면 속 폴더가 부를 수 있는 우리 폴더(ours)와, 부르면 안 되는 꾸러미(never) */
const FOLDERS = {
  draw: {
    ours: ["contract"],
    never: [...REACT, ...STATE],
    why: "draw는 그리기만 한다: 화면, 통신, 저장을 모른다",
  },
  "guide/logic": {
    ours: ["contract", "draw"],
    never: [...REACT, ...THREE, ...STATE],
    why: "guide/logic은 셈만 한다: 화면과 3D를 모르고, draw에서는 타입만 가져온다",
  },
  guide: {
    ours: ["contract", "draw", "data", "ui"],
    never: [],
    why: "가이드는 다른 화면을 부르지 않는다",
  },
  home: {
    ours: ["contract", "draw", "data", "ui"],
    never: [],
    why: "메인은 다른 화면을 부르지 않는다",
  },
  data: {
    ours: ["contract"],
    never: [...REACT, ...THREE],
    why: "data는 주고받기만 한다: 화면과 3D를 모른다",
  },
  ui: {
    ours: [],
    never: [...THREE, ...STATE],
    why: "ui는 단추와 글꼴과 색만 맡는다: 통신과 3D를 모른다",
  },
  app: {
    ours: ["contract", "guide", "home", "data", "ui"],
    never: THREE,
    why: "app은 주소와 화면 바꾸기만 한다: 셈과 그리기는 다른 폴더가 한다",
  },
};

/** 통신하고 브라우저에 적는 것 */
const TALK = [
  "fetch",
  "XMLHttpRequest",
  "WebSocket",
  "EventSource",
  "localStorage",
  "sessionStorage",
  "indexedDB",
  "caches",
];
const TALK_ONLY = "통신과 브라우저 저장은 data 폴더에서만 한다";
/** 화면을 만지는 것 */
const SCREEN = ["window", "document", "navigator", "location", "history", "requestAnimationFrame"];

const EVERYWHERE = [
  {
    selector: "Literal[value=/(^|[^:\\w])(https?:|wss?:)?\\u002F\\u002F\\w/]",
    message: "바깥 주소를 부르지 않는다: 글꼴도 꾸러미도 우리 파일로 둔다",
  },
  {
    selector: "TemplateElement[value.raw=/(^|[^:\\w])(https?:|wss?:)?\\u002F\\u002F\\w/]",
    message: "바깥 주소를 부르지 않는다: 글꼴도 꾸러미도 우리 파일로 둔다",
  },
  {
    selector: "Identifier[name='ColorManagement']",
    message: "three의 전역 색 설정을 건드리지 않는다: 메인과 가이드가 한 앱에서 서로 색을 바꾼다",
  },
];

/** 폴더 하나의 경계 */
function folder(name) {
  const { ours, never, why } = FOLDERS[name];
  const talks = name === "data";
  const banned = [...(talks ? [] : TALK), ...(name === "guide/logic" ? SCREEN : [])];
  const reason = (what) => (SCREEN.includes(what) ? why : TALK_ONLY);
  return {
    files: [`web/src/${name}/**`],
    rules: {
      "import-x/no-restricted-paths": [
        "error",
        {
          basePath: ROOT,
          zones: [
            {
              target: `./web/src/${name}`,
              from: "./web/src",
              except: [name, ...ours].map((own) => `./${own}`),
              message: why,
            },
          ],
        },
      ],
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            ...(never.length ? [{ group: [...new Set(never)], message: why }] : []),
            ...(name === "guide/logic"
              ? [{ group: ["**/draw/**"], allowTypeImports: true, message: why }]
              : []),
          ],
        },
      ],
      "no-restricted-globals": [
        "error",
        ...banned.map((what) => ({ name: what, message: reason(what) })),
      ],
      "no-restricted-properties": [
        "error",
        ...["window", "globalThis", "self"].flatMap((object) =>
          banned.map((property) => ({ object, property, message: reason(property) })),
        ),
        ...(talks ? [] : [{ object: "navigator", property: "sendBeacon", message: TALK_ONLY }]),
      ],
    },
  };
}

/** 꾸러미의 파일은 제 package.json에 적은 것만 가져온다 (시험 도구는 뿌리의 것도) */
function ownDependencies(place) {
  return {
    files: [`${place}/**`],
    rules: {
      "import-x/no-extraneous-dependencies": [
        "error",
        { packageDir: [join(ROOT, place), ROOT], devDependencies: DEV_FILES },
      ],
    },
  };
}

export default defineConfig(
  { ignores: ["**/node_modules/", "**/dist/", "target/", "web/src/contract/"] },
  js.configs.recommended,
  tseslint.configs.recommended,
  importX.flatConfigs.recommended,
  importX.flatConfigs.typescript,
  {
    settings: {
      "import-x/resolver-next": [
        createTypeScriptImportResolver({
          alwaysTryTypes: true,
          project: ["web/tsconfig.json", "tools/tsconfig.json"],
          noWarnOnMultipleProjects: true,
        }),
        createNodeResolver(),
      ],
    },
  },
  ownDependencies("web"),
  // 도구는 만들어 내보내는 것이 없어 모두 개발용이다
  { files: ["tools/**"], languageOptions: { globals: { ...globals.node } } },
  { files: ["**/*.config.*"], languageOptions: { globals: { ...globals.node } } },
  {
    files: ["web/{src,e2e,test}/**"],
    languageOptions: { globals: { ...globals.browser } },
    rules: { "no-restricted-syntax": ["error", ...EVERYWHERE] },
  },
  { files: ["web/**"], extends: [reactHooks.configs.flat.recommended] },
  { files: ["web/src/**/*.tsx"], ...reactRefresh.configs.vite },
  // 뒤의 것이 앞의 것을 덮으므로 guide를 guide/logic보다 먼저 둔다
  ...["draw", "guide", "guide/logic", "home", "data", "ui", "app"].map(folder),
  {
    // 플러그인들이 기본 내보내기와 같은 이름의 이름 내보내기를 같이 둔다 (이 파일에서는 헷갈릴 일이 없다)
    files: ["eslint.config.js"],
    rules: {
      "import-x/no-named-as-default": "off",
      "import-x/no-named-as-default-member": "off",
    },
  },
);
