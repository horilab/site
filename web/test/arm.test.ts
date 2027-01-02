// 팔의 셈: 손끝을 한 점으로 뻗는 관절각

import { Vector3 } from "three/webgpu";
import { describe, expect, it } from "vitest";

import type { Joint, Vec3 } from "../src/contract/model";
import { Arm, Joints } from "../src/draw/arm";

const joint = (axis: Vec3, [x, y, z]: Vec3): Joint => ({
  ...{ axis, center: [x, y, z] },
  zero: [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1],
});
const [UPRIGHT, LYING]: [Vec3, Vec3] = [
  [0, 0, 1],
  [0, 1, 0],
];

/** 곧게 서면 높이가 830 mm인 여섯 축 팔. 손은 맨 끝 관절의 축을 따라 나온다 */
const joints = new Joints([
  joint(UPRIGHT, [0, 0, 0]),
  joint(LYING, [0, 0, 160]),
  joint(LYING, [0, 0, 220]),
  joint(LYING, [0, 0, 180]),
  joint(UPRIGHT, [0, 0, 80]),
  joint(LYING, [0, 40, 70]),
]);
const HAND = new Vector3(0, 128, 0);
/** 서 있는 모습: 손은 아래를 보고, 손끝은 손목보다 168 mm 낮다 */
const POSE = [-10, -12, 62, 40, -90, 0];
const arm = Arm.of(joints, POSE, HAND)!;

/** 받침에서 이 쪽 [도]으로 이만큼 떨어진 자리 */
const at = (angle: number, far: number, z: number) =>
  new Vector3(far, 0, z).applyAxisAngle(new Vector3(0, 0, 1), (angle * Math.PI) / 180);
/** 손이 향한 쪽 */
const hand = (pose: number[]) =>
  new Vector3(0, 1, 0).transformDirection(joints.place(pose).links.at(-1)!);

describe("손끝을 뻗는다", () => {
  it("서 있는 자리의 손끝을 다시 가리키면 서 있는 모습 그대로다", () => {
    arm.reach(POSE, arm.tip(POSE)).forEach((angle, i) => expect(angle).toBeCloseTo(POSE[i]!, 6));
  });

  it("닿는 곳이면 손끝이 그 점에 오고, 손의 기울기는 그대로다", () => {
    for (const angle of [-150, -60, 0, 45, 120])
      for (const far of [300, 420])
        for (const z of [150, 250]) {
          const pose = arm.reach(POSE, at(angle, far, z));
          expect(arm.tip(pose).distanceTo(at(angle, far, z))).toBeLessThan(0.01);
          expect(hand(pose).z).toBeCloseTo(-1, 6);
        }
  });

  it("멀면 그쪽으로 곧게 뻗기만 한다", () => {
    // 손목이 어깨 높이(160 mm)에 오게 가리키면 가장 멀리 나간다
    const tip = arm.tip(arm.reach(POSE, at(70, 5000, 160 - 168)));
    expect(Math.hypot(tip.x, tip.y)).toBeCloseTo(arm.long, 1);
    expect((Math.atan2(tip.y, tip.x) * 180) / Math.PI).toBeCloseTo(70, 1);
  });

  it("바로 뒤로는 돌아가지 않는다", () => {
    expect(arm.reach(POSE, at(178, 400, 300))[0]).toBe(160);
    expect(arm.reach(POSE, at(-178, 400, 300))[0]).toBe(-160);
  });

  it("세로로 선 관절 뒤에 나란한 관절 셋이 없으면 뻗는 팔이 아니다", () => {
    const short = new Joints([joint(UPRIGHT, [0, 0, 0]), joint(LYING, [0, 0, 160])]);
    expect(Arm.of(short, [0, 0], HAND)).toBeNull();
    expect(Arm.of(new Joints([]), [], HAND)).toBeNull();
    const fallen = [LYING, LYING, LYING, LYING].map((axis) => joint(axis, [0, 0, 100]));
    expect(Arm.of(new Joints(fallen), [0, 0, 0, 0], HAND)).toBeNull();
  });
});
