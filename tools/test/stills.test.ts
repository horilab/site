// 단계의 정지 그림: PC가 바빠 크롬이 제때 답하지 못하거나 저 혼자 죽어도, 막힌 단계부터 이어 찍는다.

import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Chrome, Page } from "../src/chrome";
import { readIndex } from "../src/shelf";
import { stills } from "../src/stills";

const SHELF = resolve(import.meta.dirname, "../../fixtures/small");
const GUIDE = "boxarm/boxes";
const { now, steps } = readIndex(SHELF).robots.find(({ id }) => id === "boxarm")!.guides[0]!;

let out: string;
beforeEach(() => {
  out = mkdtempSync(join(tmpdir(), "site-stills-test-"));
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(out, { recursive: true, force: true, maxRetries: 5 });
});

describe("단계의 정지 그림", () => {
  it("도중에 막히면 새 크롬으로 막힌 단계부터 이어 찍는다", async () => {
    const open = vi.spyOn(Chrome, "open");
    const shot = Page.prototype.shot;
    let left = 5;
    vi.spyOn(Page.prototype, "shot").mockImplementation(function (this: Page, ...how) {
      if (--left === 0) return Promise.reject(new Error("Unable to capture screenshot"));
      return shot.apply(this, how);
    });
    const folder = await stills(SHELF, GUIDE, out);
    expect(folder).toBe(join(out, now.print));
    expect(readdirSync(folder).sort()).toEqual(steps.map(({ id }) => `${id}.webp`).sort());
    expect(open).toHaveBeenCalledTimes(3);
  });

  it("되풀이해도 안 되면 까닭을 알리고 찍은 것으로 치지 않는다", async () => {
    const open = vi.spyOn(Chrome, "open").mockRejectedValue(new Error("크롬이 뜨지 않았다"));
    await expect(stills(SHELF, GUIDE, out)).rejects.toThrow(
      "단계의 그림을 찍지 못했다: 크롬이 뜨지 않았다",
    );
    expect(open).toHaveBeenCalledTimes(6);
    expect(readdirSync(out)).not.toContain(now.print);
  });

  it("크롬이 저 혼자 죽었어도 닫을 수 있다", async () => {
    const chrome = await Chrome.open();
    const page = await chrome.page({ width: 200, height: 100 });
    await page.send("Browser.crash").catch(() => undefined);
    await chrome.close();
  });
});
