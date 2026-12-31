// 화면의 Vite 설정. 개발 서버는 묶음 폴더(`SITE_BUNDLES`, 없으면 레포의 build/bundles)를 `/bundles/`로 낸다. NAS에서는
// 정문(nginx)이 같은 주소로 낸다.

import { createReadStream, statSync } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const BUNDLES = resolve(
  process.env.SITE_BUNDLES ?? resolve(import.meta.dirname, "../build/bundles"),
);
const TYPES: Record<string, string> = {
  ".json": "application/json",
  ".glb": "model/gltf-binary",
  ".png": "image/png",
};

function bundles(): Plugin {
  return {
    name: "site-bundles",
    configureServer(server) {
      server.middlewares.use("/bundles", (request, response, next) => {
        const name = normalize(decodeURIComponent((request.url ?? "").split("?")[0] ?? ""));
        const path = join(BUNDLES, name);
        const type = TYPES[extname(path)];
        const found = type && path.startsWith(BUNDLES) && statSync(path, { throwIfNoEntry: false });
        if (!found || !found.isFile()) {
          next();
          return;
        }
        response.setHeader("Content-Type", type);
        response.setHeader("Cache-Control", "no-cache");
        createReadStream(path).pipe(response);
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), bundles()],
  server: { host: "127.0.0.1", port: 5180, strictPort: true },
  build: { outDir: "dist", emptyOutDir: true },
});
