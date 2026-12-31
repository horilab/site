// 뽑은 파일이다. 고치지 않는다: 원본은 server/src/types이고, `corepack pnpm types`로 다시 만든다.

/**
 * 지금 판이 설계와 같은가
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
       * 막힌 까닭
       */
      reason: string;
    };

/**
 * 지금 판을 가리키는 파일. 올리기 도구가 폴더를 훑어 다시 만들고, 손으로 고치지 않는다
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
   * 전체 지도의 지금 판. 꼴은 6단계에서 정한다
   */
  map?: Edition | null;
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
   * 메인에 세우는 3D. 없으면 이름만 보인다
   */
  model?: Edition | null;
  /**
   * 조립 가이드. 없으면 "조립 가이드가 아직 없습니다"만 보인다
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
 * 가이드 하나의 지금 판과 앞 판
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
   * 단계 수
   */
  steps: number;
  /**
   * 지금 판
   */
  now: Edition;
  /**
   * 앞 판, 새것부터. 되돌릴 때 쓴다
   */
  before?: Edition[];
  /**
   * 설계와 견준 상태
   */
  state: DesignState;
}
