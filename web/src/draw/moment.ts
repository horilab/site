// 그리기에 넘기는 값의 꼴. 숫자만 있고 three를 모른다: 셈은 `guide/logic`이 하고, `draw`는 받은 대로 놓는다.

import type { Vec3 } from "../contract/guide";

/** 한 순간에 이번 것들이 어디에 있나 */
export interface Moment {
  /** 앞 단계의 방향에서 이 단계의 방향으로 돌아온 만큼 (0 ~ 1) */
  turned: number;
  /** 묶음마다 하나 (단계의 `moves` 차례) */
  moves: MoveMoment[];
  /** 선이 자란 정도 (0 ~ 1) */
  grown: number;
  /** 조이는 공구. 아직 나오지 않았으면 없다 */
  tool: ToolMoment | null;
}

export interface MoveMoment {
  /** 제자리에서 떨어진 자리 [mm] */
  away: Vec3;
  /** 조여진 각도 [rad] */
  spun: number;
  /** 길을 온 만큼 (0 ~ 1) */
  entered: number;
  /** 누르는 화살이 묶음에서 떨어진 거리 [mm] */
  press: number;
}

export interface ToolMoment {
  /** 몇 번째 나사에 있나 (단계의 `tool.turns` 차례) */
  turn: number;
  /** 렌치의 짧은 팔의 각도 [도] */
  angle: number;
  /** 나사에서 떠 있는 높이 [mm] */
  lift: number;
}

/** 사용자가 돌리고 옮기고 키운 만큼. 0이 정한 자리다 */
export interface Eye {
  /** 옆으로 돌린 각 [rad] */
  yaw: number;
  /** 위아래로 돌린 각 [rad] */
  tilt: number;
  zoom: number;
  /** 옮긴 거리 [화면 칸] */
  pan: readonly [number, number];
}

export const REST_EYE: Eye = { yaw: 0, tilt: 0, zoom: 1, pan: [0, 0] };

/** 창의 크기와, 그 안에서 그림이 차지하는 자리 [화면 칸] */
export interface Area {
  width: number;
  height: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** 가이드 그림의 자리와 글 쪽으로 흐려지는 자리 (0 ~ 1) */
export interface Room extends Area {
  /** 왼쪽과 아래에서 그림이 나타나기 시작하는 자리와 다 나타난 자리 */
  fadeLeft: readonly [number, number];
  fadeBottom: readonly [number, number];
  /** 위에서부터 잰 몫: 다 사라지는 자리와 다 보이는 자리 */
  fadeTop: readonly [number, number];
  /** 큰 창에서 글과 선을 키우는 배율 */
  scale: number;
}
