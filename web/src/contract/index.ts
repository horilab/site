// 뽑은 파일이다. 고치지 않는다: 원본은 server/src/types이고, `corepack pnpm types`로 다시 만든다.

/**
 * 지금 판이 설계(지도면 코드)와 같은가
 */
export type DesignState =
  | {
      kind: "same";
    }
  | {
      kind: "making";
    }
  | {
      kind: "differs";
      /**
       * 무엇이 막혔거나 빠졌나
       */
      reason: string;
    };

/**
 * 지금 판을 가리키는 파일. 묶음 폴더를 훑어 다시 만들고(`site index`), 손으로 고치지 않는다
 */
export interface Index {
  /**
   * 꼴 번호 (INDEX_FORMAT)
   */
  format: number;
  /**
   * 메인에 놓는 차례대로
   */
  robots: Robot[];
  /**
   * 전체 지도. 아직 그린 것이 없으면 없다
   */
  map?: MapEntry | null;
}
/**
 * 로봇 하나. 더하는 일은 묶음 폴더를 더하는 일이고 코드는 고치지 않는다
 */
export interface Robot {
  /**
   * 주소와 폴더의 이름 (예: `horibot`)
   */
  id: string;
  /**
   * 화면에 보이는 이름 (예: 호리봇)
   */
  title: string;
  /**
   * 메인에 세우는 3D
   */
  model: Edition;
  /**
   * 조립 가이드, 설계가 나중에 바뀐 것부터. 없으면 "조립 가이드가 아직 없습니다"만 보인다
   */
  guides: GuideEntry[];
}
/**
 * 묶음 한 판
 */
export interface Edition {
  /**
   * 내용의 지문이자 폴더 이름
   */
  print: string;
  /**
   * 이 판의 설계가 마지막으로 바뀐 때 (RFC 3339)
   */
  made_at: string;
}
/**
 * 가이드 하나의 지금 판
 */
export interface GuideEntry {
  /**
   * 주소와 폴더의 이름 (예: `season-2`)
   */
  id: string;
  /**
   * 화면에 보이는 이름
   */
  title: string;
  /**
   * 단계의 이름, 차례대로. 메인이 가이드를 받지 않고도 하던 단계를 적는다
   */
  steps: StepName[];
  now: Edition;
  /**
   * 설계와 견준 상태
   */
  state: DesignState;
  /**
   * 새 판을 만들며 저절로 정한 것과 눈에 띈 흠. 화면에는 보이지 않고, Claude가 읽고 설계나 글을 고친다
   */
  remarks?: string[];
}
/**
 * 단계 하나의 이름
 */
export interface StepName {
  /**
   * 바뀌지 않는 이름 (주소와 기록에 쓴다)
   */
  id: string;
  /**
   * 화면에 보이는 이름
   */
  title: string;
  /**
   * 그 단계의 지문. 완료한 때와 다르면 다시 볼 단계다
   */
  print: string;
}
/**
 * 전체 지도의 지금 판
 */
export interface MapEntry {
  now: Edition;
  /**
   * 코드와 견준 상태
   */
  state: DesignState;
}
