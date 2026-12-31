// 손으로 돌리고 옮기고 키운 만큼. 정한 자리가 0이고, "처음대로"는 거기로 돌아간다.

import type { Eye } from "../../draw/moment";
import { clamp, type Vec2 } from "./vec";

/** 한 칸 끌 때 도는 각 [rad]: 옆으로, 위아래로 */
const YAW = 0.008;
const TILT = 0.006;
/** 가장 줄인 것과 가장 키운 것 [배] */
const LEAST = 0.4;
const MOST = 12;
/** 휠 한 칸에 키우는 빠르기 */
const WHEEL = 0.0012;

/** by만큼 끌어 돌린다. tilts는 위아래로 돌릴 수 있는 끝이다 */
export function turned(eye: Eye, by: Vec2, tilts: Vec2): Eye {
  return { ...eye, yaw: eye.yaw + by[0] * YAW, tilt: clamp(eye.tilt + by[1] * TILT, ...tilts) };
}

/** by만큼 끌어 옮긴다 */
export function moved(eye: Eye, by: Vec2): Eye {
  return { ...eye, pan: [eye.pan[0] + by[0], eye.pan[1] + by[1]] };
}

/** at(그림 가운데에서 잰 자리 [화면 칸])을 붙잡고 times배로 키운다 */
export function zoomed(eye: Eye, times: number, at: Vec2): Eye {
  const zoom = clamp(eye.zoom * times, LEAST, MOST);
  const k = zoom / eye.zoom;
  const pan = [0, 1].map((i) => at[i]! - (at[i]! - eye.pan[i]!) * k) as [number, number];
  return { ...eye, zoom, pan };
}

/** 휠을 굴린 만큼 키우는 배 */
export const wheeled = (delta: number): number => Math.exp(-delta * WHEEL);

/** 정한 자리에서 벗어났나 */
export function strayed({ yaw, tilt, zoom, pan }: Eye): boolean {
  return Math.hypot(yaw, tilt, zoom - 1, ...pan) > 0.01;
}
