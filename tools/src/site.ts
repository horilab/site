// 화면을 진짜로 만들어 묶음의 선반과 함께 띄운다. 끝에서 끝까지 시험이 쓰고, 단계의 정지 그림을 찍을 때도 쓴다.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { build, preview } from "vite";

const WEB = resolve(import.meta.dirname, "../../web");

/** 첫 그림이 나왔다 */
export const DRAWN = `document.querySelector("[data-drawn] canvas")`;

export interface Site {
  url: string;
  close(): Promise<void>;
}

export interface Opening {
  /** 묶음의 선반. 없으면 시험용 작은 선반이다 */
  shelf?: string;
  /** 이을 저장 서버의 주소. 없으면 꺼진 것과 같다 */
  server?: string;
}

export async function openSite({ shelf, server: doors }: Opening = {}): Promise<Site> {
  process.env.SITE_BUNDLES = shelf ?? resolve(WEB, "../fixtures/small");
  if (doors) process.env.SITE_SERVER = doors;
  const outDir = mkdtempSync(join(tmpdir(), "site-dist-"));
  await build({ root: WEB, logLevel: "error", build: { outDir, emptyOutDir: true } });
  // 저장 서버를 끄는 시험이 있어, 닿지 않는다는 말은 적지 않는다
  const server = await preview({
    root: WEB,
    logLevel: "silent",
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
