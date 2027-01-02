// 부품의 모양을 뒤져 찾는 것. 모양은 그래픽 카드 없이 three.js로만 만든다.

import { BoxGeometry, type BufferGeometry, Matrix4, Vector3 } from "three/webgpu";
import { describe, expect, it } from "vitest";

import type { Vec3 } from "../src/contract/guide";
import { nose, span } from "../src/draw/search";

/** 세계의 축과 기울어지고 원점에서 멀리 떨어진 자리 */
const TILT = new Matrix4().makeRotationX(0.3).setPosition(100, 200, 300);
const OUT = new Vector3(0, 0, 1).transformDirection(TILT).toArray() as Vec3;
const at = (x: number, y: number, z: number): Vec3 =>
  new Vector3(x, y, z).applyMatrix4(TILT).toArray() as Vec3;

/** 밑이 열린 덮개: 윗판과 네 벽 */
const lid: Record<string, BufferGeometry> = {
  top: new BoxGeometry(40, 30, 2).translate(0, 0, 9),
  left: new BoxGeometry(2, 30, 10).translate(-19, 0, 5),
  right: new BoxGeometry(2, 30, 10).translate(19, 0, 5),
  near: new BoxGeometry(40, 2, 10).translate(0, -14, 5),
  far: new BoxGeometry(40, 2, 10).translate(0, 14, 5),
};
for (const geometry of Object.values(lid)) geometry.applyMatrix4(TILT);
const ids = Object.keys(lid);
const parts = {
  piece: (id: string) => lid[id]!,
  *points(id: string) {
    const position = lid[id]!.getAttribute("position");
    for (let i = 0; i < position.count; i++) yield new Vector3().fromBufferAttribute(position, i);
  },
};

describe("기울여 놓인 묶음", () => {
  it("길이를 둘레 상자가 아니라 제 모양으로 잰다", () => {
    const [near, far] = span(parts, ids, OUT);
    expect(far - near).toBeCloseTo(10, 4);
  });

  it("속이 빈 덮개의 앞쪽 끝은 벽의 가운데다", () => {
    const middle = at(0, 0, 5);
    const found = new Vector3(...nose(parts, ids, middle, OUT));
    // 벽의 둘레 상자도 기울어 있어 조금 비켜난다. 원점 쪽으로 튀지 않는 것을 본다
    expect(found.distanceTo(new Vector3(...middle))).toBeLessThan(2);
  });
});
