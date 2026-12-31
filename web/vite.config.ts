// 화면의 Vite 설정. 이 PC에서 띄우는 서버(개발 서버와 만든 화면을 보는 서버)는 정문(Caddy)이 NAS에서 하는 일을 대신한다:
// 묶음 폴더(`SITE_BUNDLES`, 없으면 레포의 build/bundles)를 `/bundles/`로 내고, `/api`와 `/mcp`는 저장 서버(`SITE_SERVER`, 예:
// http://127.0.0.1:8000)로 넘긴다. 저장 서버를 적지 않았으면 꺼진 것으로 답한다.

import { createReadStream, statSync } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin, type PreviewServer, type ViteDevServer } from "vite";

const BUNDLES = resolve(
  process.env.SITE_BUNDLES ?? resolve(import.meta.dirname, "../build/bundles"),
);
const TYPES: Record<string, string> = {
  ".json": "application/json",
  ".glb": "model/gltf-binary",
  ".png": "image/png",
};

function bundles(): Plugin {
  const serve = ({ middlewares }: ViteDevServer | PreviewServer) => {
    middlewares.use("/bundles", (request, response) => {
      const name = normalize(decodeURIComponent((request.url ?? "").split("?")[0] ?? ""));
      const path = join(BUNDLES, name);
      const type = TYPES[extname(path)];
      const found = type && path.startsWith(BUNDLES) && statSync(path, { throwIfNoEntry: false });
      if (!found || !found.isFile()) {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, { "Content-Type": type, "Cache-Control": "no-cache" });
      createReadStream(path).pipe(response);
    });
  };
  return { name: "site-bundles", configureServer: serve, configurePreviewServer: serve };
}

const SERVER = process.env.SITE_SERVER;
const DOORS = ["/api", "/mcp"];

function closedDoors(): Plugin {
  const serve = ({ middlewares }: ViteDevServer | PreviewServer) => {
    if (SERVER) return;
    for (const door of DOORS)
      middlewares.use(door, (_, response) => response.writeHead(503).end("저장 서버가 없다"));
  };
  return { name: "site-doors", configureServer: serve, configurePreviewServer: serve };
}

/** 만든 화면의 시작 스크립트에도 `blocking`을 남긴다 (Vite가 스크립트를 새로 적으면서 뺀다. 까닭은 index.html에) */
function blocking(): Plugin {
  return {
    name: "site-blocking",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler: (html) => html.replace('<script type="module"', '$& blocking="render"'),
    },
  };
}

// 주소(Host)를 그대로 넘긴다: 서버가 우리 화면이 보낸 것인지를 그것으로 가린다. 정문도 그렇게 넘긴다
const proxy = SERVER
  ? Object.fromEntries(DOORS.map((door) => [door, { target: SERVER, changeOrigin: false }]))
  : undefined;

export default defineConfig({
  plugins: [react(), tailwindcss(), bundles(), closedDoors(), blocking()],
  // three의 예제 코드(GLB 풀기)는 맨 three를 부른다. 우리가 쓰는 WebGPU 판으로 돌려 한 벌만 싣는다
  resolve: { alias: [{ find: /^three$/, replacement: "three/webgpu" }] },
  server: { host: "127.0.0.1", port: 5180, strictPort: true, proxy },
  preview: { host: "127.0.0.1", port: 5181, strictPort: true, proxy },
  build: { outDir: "dist", emptyOutDir: true },
});
