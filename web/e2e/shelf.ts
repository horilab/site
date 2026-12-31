// 화면을 진짜로 만들어 작은 선반(fixtures/small)과 함께 띄운다. 끝에서 끝까지 시험이 쓴다.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { build, preview } from "vite";

const WEB = resolve(import.meta.dirname, "..");

export interface Site {
  url: string;
  close(): Promise<void>;
}

export async function openSite(): Promise<Site> {
  process.env.SITE_BUNDLES = resolve(WEB, "../fixtures/small");
  const outDir = mkdtempSync(join(tmpdir(), "site-dist-"));
  await build({ root: WEB, logLevel: "error", build: { outDir, emptyOutDir: true } });
  const server = await preview({
    root: WEB,
    logLevel: "error",
    build: { outDir },
    preview: { port: 0, strictPort: false },
  });
  return {
    url: server.resolvedUrls!.local[0]!,
    close: async () => {
      await server.close();
      rmSync(outDir, { recursive: true, force: true });
    },
  };
}
