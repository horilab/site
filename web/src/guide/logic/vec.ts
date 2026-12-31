// 셈에 쓰는 벡터. 화면 없이 시험하려고 three를 쓰지 않는다.

import type { Vec3 } from "../../contract/guide";

export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** a + b × k */
export const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [
  a[0] + b[0] * k,
  a[1] + b[1] * k,
  a[2] + b[2] * k,
];

export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];

export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

export const unit = (a: Vec3): Vec3 => scale(a, 1 / (Math.hypot(...a) || 1));

/** axis(단위 벡터) 둘레로 degrees만큼 돌린 것 */
export function turn(v: Vec3, axis: Vec3, degrees: number): Vec3 {
  const angle = (degrees * Math.PI) / 180;
  const along = scale(axis, dot(axis, v) * (1 - Math.cos(angle)));
  return add(add(scale(v, Math.cos(angle)), cross(axis, v), Math.sin(angle)), along);
}

/** 화면의 자리 [화면 칸] */
export type Vec2 = readonly [number, number];

/** a + b × k */
export const shift = (a: Vec2, b: Vec2, k = 1): Vec2 => [a[0] + b[0] * k, a[1] + b[1] * k];

export const apart = (a: Vec2, b: Vec2): number => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** a에서 b로 가는 쪽 (길이 1) */
export function heading(a: Vec2, b: Vec2): Vec2 {
  const length = apart(a, b) || 1;
  return [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
}

/** 점에서 두 점을 이은 선분까지의 거리 */
export function toSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const d: Vec2 = [b[0] - a[0], b[1] - a[1]];
  const length = d[0] ** 2 + d[1] ** 2 || 1;
  const t = clamp(((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / length);
  return Math.hypot(p[0] - a[0] - d[0] * t, p[1] - a[1] - d[1] * t);
}

export const clamp = (x: number, least = 0, most = 1): number => Math.min(most, Math.max(least, x));
