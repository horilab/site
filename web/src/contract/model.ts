// 뽑은 파일이다. 고치지 않는다: 원본은 server/src/types이고, `corepack pnpm types`로 다시 만든다.

/**
 * 메인 3D의 겉
 */
export type ModelLook =
  ("white" | "black" | "letter" | "servo" | "metal" | "wire" | "camera" | "glass") | "rotor";
/**
 * 자리 [mm]나 방향 (단위 벡터): x, y, z
 *
 * @minItems 3
 * @maxItems 3
 */
export type Vec3 = [number, number, number];

/**
 * 메인에 세우는 가벼운 3D 하나. 모양은 `model.glb`에 있고, 서 있는 모습에서 바닥이 z = 0이다
 */
export interface Model {
  /**
   * 꼴 번호 (MODEL_FORMAT)
   */
  format: number;
  /**
   * 로봇의 이름 (주소와 폴더, 예: `horibot`)
   */
  robot: string;
  /**
   * 메인에 보이는 이름 (예: 호리봇)
   */
  title: string;
  /**
   * 메인에 놓는 차례. 작은 것이 위다
   */
  order: number;
  /**
   * 설계가 마지막으로 바뀐 때 (RFC 3339)
   */
  made_at: string;
  /**
   * 모양의 덩어리. `model.glb`에 같은 이름으로 들어 있다
   */
  pieces: Piece[];
  /**
   * 관절, 받침 쪽부터. 비어 있으면 통째로 선 로봇이다
   */
  joints?: Joint[];
  /**
   * 서 있는 모습
   */
  stand: Stance;
  /**
   * 화면에 들어올 때 시작하는 모습
   */
  enter: Stance;
  /**
   * 가리키는 곳이 화면 가운데에서 오른쪽 끝까지 갈 때 더하는 모습. 왼쪽으로 가면 뺀다
   */
  across: Stance;
  /**
   * 가리키는 곳이 화면 가운데에서 아래 끝까지 갈 때 더하는 모습. 위로 가면 뺀다
   */
  down: Stance;
  view: ModelView;
  /**
   * 로봇 모두가 한 그림에 모일 때 서는 자리
   */
  gather: Gather;
}
/**
 * 같은 겉으로 된 덩어리 하나
 */
export interface Piece {
  /**
   * `model.glb`의 이름
   */
  id: string;
  look: ModelLook;
  /**
   * 붙은 링크. 0은 서 있는 받침이고 k는 k번째 관절이 돌리는 것이다
   */
  link: number;
  /**
   * 제 링크가 아니라 다음 관절과 같이 도는 것 (그 관절의 출력 쪽 부품)
   */
  turns?: boolean;
}
/**
 * 관절 하나: 앞 링크의 좌표에서 본 축과, 0도일 때 다음 링크가 놓이는 자리
 */
export interface Joint {
  axis: Vec3;
  center: Vec3;
  /**
   * 0도일 때의 4 × 4 행렬, 줄마다 넷씩
   */
  zero: number[];
}
/**
 * 로봇의 모습 하나. 움직이는 동안의 모습은 넷(`stand`, `enter`, `across`, `down`)을 섞어 셈한다
 */
export interface Stance {
  /**
   * 관절각 [도], 관절마다 하나
   */
  pose?: number[];
  /**
   * 통째로 옮긴 자리 [mm]
   */
  at?: Vec3;
  /**
   * 통째로 돌린 각 [도]: x, y, z축 둘레 (z부터 돌린다)
   */
  turn?: Vec3;
}
/**
 * 메인에서 비추는 자리
 */
export interface ModelView {
  /**
   * 물체에서 눈 쪽으로 가는 방향
   */
  toward: Vec3;
  /**
   * 빈 곳을 채우는 몫 (0 ~ 1)
   */
  fill: number;
  /**
   * 빛을 비출 반지름 [mm]
   */
  radius: number;
  /**
   * 움직이는 동안 바닥에 까는 옅은 그늘
   */
  shade: Shade;
}
/**
 * 바닥의 그늘. 로봇과 같이 옮겨 간다
 */
export interface Shade {
  /**
   * 가운데 [mm]: x, y
   *
   * @minItems 2
   * @maxItems 2
   */
  center: [number, number];
  /**
   * 반지름 [mm]
   */
  radius: number;
}
/**
 * 모일 때 서는 자리
 */
export interface Gather {
  /**
   * 자리 [mm]. z는 바닥에서 뜬 높이다
   */
  at: Vec3;
  /**
   * z축 둘레로 돌린 각 [도]
   */
  turn: number;
  /**
   * 크기의 배율
   */
  scale: number;
}
