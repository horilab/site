// 시험이 쓰는 작은 묶음 (fixtures/small, `corepack pnpm small`로 만든다)

import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import type { Guide, Step } from "../src/contract/guide";

const FOLDER = resolve(import.meta.dirname, "../../fixtures/small");

export const guide = JSON.parse(readFileSync(join(FOLDER, "guide.json"), "utf8")) as Guide;

export function shapes(): ArrayBuffer {
  return new Uint8Array(readFileSync(join(FOLDER, "parts.glb"))).buffer;
}

export function step(id: string): Step {
  const found = guide.chapters.flatMap((chapter) => chapter.steps).find((one) => one.id === id);
  if (!found) throw new Error(`작은 묶음에 단계 ${id}가 없다`);
  return found;
}
