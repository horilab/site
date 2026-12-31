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
 * 메인에 세우는 가벼운 3D 하나 (`model.json`). 모양은 `model.glb`에 있다
 */
export interface Model {
  /**
   * 꼴 번호 (MODEL_FORMAT)
   */
  format: number;
  /**
   * 로봇의 이름 (주소와 폴더)
   */
  robot: string;
  pieces: Piece[];
  /**
   * 관절. 비어 있으면 통째로 선 로봇이다
   */
  joints?: Joint[];
  /**
   * 세워 두는 자세의 관절각 [도]
   */
  pose?: number[];
  /**
   * 화면에 들어올 때 시작하는 자세의 관절각 [도]
   */
  enter?: number[];
  view: ModelView;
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
   * 다음 관절과 같이 도는 것 (그 관절의 출력 쪽 부품)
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
   * 0도일 때의 4×4 행렬, 줄마다 넷씩
   */
  zero: number[];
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
}
