// 메인 그림의 움직이는 값. 값마다 제 빠르기로 갈 곳에 다가간다: 처음에 빠르고 갈수록 느려진다.

import type { Posture } from "../../draw/figure";

export interface Motion extends Posture {
  /** 밝은 화면 0, 어두운 화면 1 */
  night: number;
  /** 새 그림으로 넘어온 만큼 (0 ~ 1) */
  turned: number;
}

/** 1초에 남은 길의 몇 배로 다가가나 */
const SPEED: Record<keyof Motion, number> = {
  entered: 3.4,
  across: 5,
  down: 5,
  yaw: 14,
  night: 6,
  turned: 6.5,
};
/** 이만큼 다가가면 다 온 것이다 */
const CLOSE = 1e-3;

/** seconds 뒤의 자리. 모두 갈 곳에 있으면 null이다 */
export function approach(now: Motion, goal: Motion, seconds: number): Motion | null {
  const next = { ...now };
  let moved = false;
  for (const key of Object.keys(SPEED) as (keyof Motion)[]) {
    const left = goal[key] - now[key];
    if (!left) continue;
    moved = true;
    next[key] =
      Math.abs(left) < CLOSE ? goal[key] : now[key] + left * (1 - Math.exp(-seconds * SPEED[key]));
  }
  return moved ? next : null;
}
