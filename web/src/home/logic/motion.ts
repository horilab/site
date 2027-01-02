// 메인 그림의 움직임. 밝기와 넘기기는 값마다 제 빠르기로 갈 곳에 다가가고, 로봇은 관절마다 용수철이 달려 갈 모습을 쫓는다: 받침
// 쪽은 묵직하게, 손 쪽은 재빠르게 움직여 조금 지나쳤다 돌아온다.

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

/** 용수철의 빠르기 [1/초]와 가라앉는 정도 (1이면 지나치지 않는다): 받침 쪽과 손 쪽 */
const HEAVY = { quick: 7, calm: 0.7 } as const;
const LIGHT = { quick: 15, calm: 0.42 } as const;
/** 남은 길과 빠르기가 이보다 작으면 멎은 것이다 [도나 mm, 1초에 도나 mm] */
const STILL = { left: 0.02, speed: 0.3 } as const;
/** 첫 관절이 갈 길이 아무리 멀어도 나머지 관절이 먼저 도는 것은 `lead`의 이 몇 배까지다 */
const MOST = 2.5;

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

  /**
   * seconds만큼 쫓아간다. lead는 가는 쪽을 먼저 돌아보는 모습이다: 첫 관절이 그 첫 각만큼 더 가야 하는 동안 나머지 관절은 그
   * 나머지 각만큼 먼저 돌아 있다. 이미 다 와서 멎어 있으면 거짓이다
   */
  step(goal: Stance, lead: Stance | null, seconds: number): boolean {
    const to = this.#listed(goal);
    const [first, ...rest] = lead ? this.#listed(lead) : [];
    if (first) {
      const more = MOST * Math.tanh((to[0]! - this.#now[0]!) / first / MOST);
      rest.forEach((by, i) => (to[i + 1]! += by * more));
    }
    if (to.every((value, i) => value === this.#now[i] && !this.#speed[i])) return false;
    let moving = false;
    for (let i = 0; i < to.length; i++) {
      const [left, speed] = [this.#now[i]! - to[i]!, this.#speed[i]!];
      if (Math.abs(left) > STILL.left || Math.abs(speed) > STILL.speed) moving = true;
      const { quick, calm } = this.#spring(i);
      const fade = calm * quick;
      const wave = quick * Math.sqrt(1 - calm * calm);
      const swing = (speed + fade * left) / wave;
      const [cos, sin] = [Math.cos(wave * seconds), Math.sin(wave * seconds)];
      const keep = Math.exp(-fade * seconds);
      this.#now[i] = to[i]! + keep * (left * cos + swing * sin);
      this.#speed[i] =
        keep * ((swing * wave - left * fade) * cos - (left * wave + swing * fade) * sin);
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

  /** 관절은 받침에서 멀수록 가볍다. 통째로 옮기는 것은 묵직하고, 통째로 돌리는 것은 그 사이다 */
  #spring(i: number): { quick: number; calm: number } {
    const n = this.#joints;
    const light = i < n ? i / Math.max(1, n - 1) : i < n + 3 ? 0 : 0.5;
    return {
      quick: HEAVY.quick + (LIGHT.quick - HEAVY.quick) * light,
      calm: HEAVY.calm + (LIGHT.calm - HEAVY.calm) * light,
    };
  }
}
