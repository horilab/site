import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { Bag } from "../src/draw/bag";
import { FACES, readShapes, type Shapes } from "../src/draw/shapes";
import { guide, shapes } from "./small";

describe("누른 3D를 푼다", () => {
  let bag: Bag;
  let read: Shapes;
  beforeEach(async () => {
    bag = new Bag();
    read = await readShapes(shapes(), guide.parts, bag);
  });
  afterEach(() => bag.dispose());

  it("부품마다 제 이름의 모양이 제자리에 있다", () => {
    expect([...read.keys()]).toEqual(guide.parts.map((part) => part.id));
    const { min, max } = read.get("servo")!.box;
    [min.toArray(), max.toArray()].flat().forEach((v, i) => {
      expect(v).toBeCloseTo([-10, -6, 10, 10, 6, 20][i]!, 2);
    });
  });

  it("점마다 부품과 면의 번호가 있다", () => {
    const { array } = read.get("lid")!.geometry.getAttribute("number");
    const third = 3 * FACES;
    expect(new Set(array)).toEqual(new Set([0, 1, 2, 3, 4, 5].map((face) => third + face)));
  });

  it("선에는 자란 정도가 처음부터 끝까지 있다", () => {
    const { array } = read.get("lead")!.geometry.getAttribute("grown");
    expect(Math.min(...array)).toBe(0);
    expect(Math.max(...array)).toBe(1);
    expect(read.get("lid")!.geometry.hasAttribute("grown")).toBe(false);
  });

  it("없는 부품은 까닭을 말한다", async () => {
    const parts = [...guide.parts, { id: "ghost", look: "white" as const }];
    await expect(readShapes(shapes(), parts, bag)).rejects.toThrow(/ghost/);
  });

  it("만든 모양은 모두 장부에 적힌다", () => {
    expect(bag.size).toBe(guide.parts.length);
  });
});
