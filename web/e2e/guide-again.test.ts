// 되풀이: 오래 켜 두고 넘겨도, 메인과 오가도, 그래픽 카드를 놓쳐도 그대로다 (0001의 8)

import { describe, expect, it } from "vitest";

import type { Page } from "../../tools/src/chrome";
import { opens, screw, servo, steps, TITLE } from "./guide";
import { DRAWN, named, still, tap } from "./visit";

const open = opens();

/** 다 그린 뒤 그래픽 카드에 남아 있는 자료의 수 */
async function alive(page: Page): Promise<number> {
  await still(page);
  return page.run("alive");
}

describe("되풀이", () => {
  it("여러 바퀴를 넘겨도 그래픽 자료가 늘지 않는다", async () => {
    const page = await open(servo);
    // 끝까지 갔다가 되돌아온다. 단계마다 움직이고, 가린 것을 투명하게 하고, 그 그림이 나온 뒤에 넘긴다
    const round = async () => {
      for (const [key, way] of [
        ["ArrowRight", steps.slice(1)],
        ["ArrowLeft", steps.slice(0, -1).reverse()],
      ] as const)
        for (const step of way) {
          await page.press("KeyP");
          await page.press("KeyX");
          await page.run(
            "new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go)))",
          );
          await page.press(key);
          await page.until(`${TITLE} === "${step.title}"`);
        }
    };
    await round();
    await round();
    const before = await alive(page);
    for (let i = 0; i < 8; i++) await round();
    expect(await alive(page)).toBeLessThanOrEqual(before);
  });

  it("메인과 오가도 그래픽 자료가 늘지 않는다", async () => {
    const page = await open(servo);
    const before = await alive(page);
    for (let i = 0; i < 6; i++) {
      await tap(page, "horilab");
      await page.until(`location.pathname === "/" && ${DRAWN}`);
      await tap(page, "이어서 하기");
      await page.until(`${TITLE} && ${DRAWN}`);
    }
    expect(await alive(page)).toBeLessThanOrEqual(before);
  });

  it("그래픽 카드를 놓치면 스스로 다시 연다", async () => {
    const page = await open(screw);
    await still(page);
    await page.run(`window.old = document.querySelector("canvas")`);
    await page.send("Browser.crashGpuProcess").catch(() => undefined);
    await page.until(`${DRAWN} && !old.isConnected`);
    await still(page);
    expect(await page.run(`!!${named("움직임 보기")}`)).toBe(true);
  });
});
