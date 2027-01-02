// 메인 그림의 움직임. 밝기와 넘기기는 값마다 제 빠르기로 갈 곳에 다가간다. 로봇은 온몸이 한 덩어리로 묵직하게 움직인다: 천천히
// 떠나 천천히 멎고, 지나쳤다 돌아오지 않는다.

import type { Stance } from "../../contract/model";

export interface Motion {
  /** 끌어서 돌린 각 [rad] */
  yaw: number;
  /** 밝은 화면 0, 어두운 화면 1 */
  night: number;
  /** 새 그림으로 넘어온 만큼 (0 ~ 1) */
  turned: number;
}

/** 1초에 남은 길의 몇 배로 다가가나 */
const SPEED: Record<keyof Motion, number> = { yaw: 14, night: 6, turned: 6.5 };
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

/** 로봇의 빠르기 [1/초]. 갈 길의 95 %를 4.7 / PACE초에 간다 */
const PACE = 4;
/** 남은 길과 빠르기가 이보다 작으면 멎은 것이다 [도나 mm, 1초에 도나 mm] */
const STILL = { left: 0.02, speed: 0.3 } as const;

/** 로봇 하나의 몸 */
export class Body {
  readonly #joints: number;
  #now: number[];
  #speed: number[];

  constructor(start: Stance, joints: number) {
    this.#joints = joints;
    this.#now = this.#listed(start);
    this.#speed = this.#now.map(() => 0);
  }

  /** seconds만큼 다가간다. 이미 다 와서 멎어 있으면 거짓이다 */
  step(goal: Stance, seconds: number): boolean {
    const to = this.#listed(goal);
    if (to.every((value, i) => value === this.#now[i] && !this.#speed[i])) return false;
    const keep = Math.exp(-PACE * seconds);
    let moving = false;
    for (let i = 0; i < to.length; i++) {
      const [left, speed] = [this.#now[i]! - to[i]!, this.#speed[i]!];
      if (Math.abs(left) > STILL.left || Math.abs(speed) > STILL.speed) moving = true;
      const push = speed + PACE * left;
      this.#now[i] = to[i]! + (left + push * seconds) * keep;
      this.#speed[i] = (speed - PACE * push * seconds) * keep;
    }
    if (!moving) this.rest(goal);
    return true;
  }

  /** 이 모습으로 바로 선다 */
  rest(stance: Stance): void {
    this.#now = this.#listed(stance);
    this.#speed.fill(0);
  }

  get stance(): Stance {
    const [n, now] = [this.#joints, this.#now];
    const three = (from: number): [number, number, number] => [
      now[from]!,
      now[from + 1]!,
      now[from + 2]!,
    ];
    return { pose: now.slice(0, n), at: three(n), turn: three(n + 3) };
  }

  /** 관절각, 자리, 돌린 각을 한 줄로 */
  #listed({ pose = [], at = [0, 0, 0], turn = [0, 0, 0] }: Stance): number[] {
    return [...Array.from({ length: this.#joints }, (_, i) => pose[i] ?? 0), ...at, ...turn];
  }
}
