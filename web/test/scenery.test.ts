import { describe, expect, it } from "vitest";

import { sceneryOf } from "../src/guide/logic/scenery";
import { step } from "./small";

const joins = step("servo-into-base");
const lid = step("lid-on-servo");
const flips = step("lead-to-base");

describe("무엇을 어떤 색으로 칠하나", () => {
  it("이미 조립된 것은 옅은 색, 이번 것은 한 색이다", () => {
    const { placed, moving } = sceneryOf(lid, joins, false);
    expect([...placed]).toEqual([
      ["base", "pale"],
      ["servo", "pale"],
    ]);
    expect(moving).toBe("hot");
  });

  it("앞에서 만든 묶음을 올리는 단계는 이번 것도 제 색이고 띠가 굵다", () => {
    const joined = sceneryOf(joins, null, false);
    expect(joined.moving).toBe("own");
    expect(joined.band).toBeGreaterThan(sceneryOf(lid, joins, false).band);
  });

  it("실제 색을 누르면 모두 제 색이다", () => {
    const { placed, moving } = sceneryOf(lid, joins, true);
    expect(new Set([...placed.values(), moving])).toEqual(new Set(["own"]));
  });

  it("뒤집는 단계만 앞 단계의 보는 쪽에서 시작한다", () => {
    expect(sceneryOf(flips, lid, false).from).toEqual(lid.view);
    expect(sceneryOf(lid, joins, false).from).toBeNull();
    expect(sceneryOf(flips, null, false).from).toBeNull();
  });
});
