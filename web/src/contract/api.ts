// 뽑은 파일이다. 고치지 않는다: 원본은 server/src/types이고, `corepack pnpm types`로 다시 만든다.

/**
 * 답의 갈래
 */
export type Verdict = "right" | "fix" | "look_more";
/**
 * 완료를 어떻게 바꾸나
 */
export type DoneKind =
  | {
      kind: "done";
      step: string;
      /**
       * 지금 판의 단계 지문
       */
      print: string;
    }
  | {
      kind: "undone";
      step: string;
    }
  | {
      kind: "restart";
    };
/**
 * 바뀐 것을 열려 있는 화면에 바로 알린다. 붙으면 적힌 것이 있는 가이드마다 `state`가 먼저 오고, 끊겼다 붙어도 그렇다
 */
export type Event =
  | {
      kind: "state";
      guide: string;
      state: GuideState;
    }
  | {
      kind: "index";
    };

/**
 * 문마다 오가는 것. 정의 파일의 뿌리이고, 이 꼴 자체를 주고받지는 않는다
 */
export interface Api {
  /**
   * `GET /api/state`의 답
   */
  state: GuideState;
  /**
   * `POST /api/done`
   */
  done: DoneChange;
  /**
   * `POST /api/here`
   */
  here: HereChange;
  /**
   * `POST /api/note`
   */
  note: NoteChange;
  /**
   * `POST /api/photo`의 답. 보내는 것은 사진 파일 그대로다
   */
  photo: PhotoKept;
  /**
   * `GET /api/events`가 보내는 것
   */
  event: Event;
  /**
   * `GET /api/health`의 답
   */
  health: Health;
  /**
   * 받지 않았을 때(4xx)와 지금 할 수 없을 때(5xx)의 답
   */
  refusal: Refusal;
}
/**
 * 가이드 하나에 적힌 것 전부
 */
export interface GuideState {
  /**
   * 완료한 단계. 취소한 것은 없다
   */
  done: Done[];
  /**
   * 지금 보는 단계. 아직 연 적이 없으면 없다
   */
  here?: Here | null;
  /**
   * 단계마다 마지막 메모. 지운 것은 없다
   */
  notes: Note[];
  /**
   * 물음과 답, 오래된 것부터
   */
  asks: Ask[];
}
/**
 * 완료한 단계 하나
 */
export interface Done {
  step: string;
  /**
   * 완료할 때의 단계 지문
   */
  print: string;
  /**
   * RFC 3339
   */
  at: string;
}
/**
 * 지금 보는 단계. 2초 넘게 머문 단계만 적고, 화면이 둘이면 마지막에 넘긴 쪽이다
 */
export interface Here {
  step: string;
  /**
   * 이 단계를 보기 시작한 때 (RFC 3339)
   */
  at: string;
}
/**
 * 메모 하나
 */
export interface Note {
  step: string;
  text: string;
  /**
   * RFC 3339
   */
  at: string;
}
/**
 * 물음과 답 하나. Claude가 적고 화면의 그 단계에 뜬다
 */
export interface Ask {
  id: number;
  step: string;
  question: string;
  answer: string;
  verdict: Verdict;
  /**
   * 같이 보낸 사진 (`GET /api/photo/<번호>`)
   */
  photos?: number[];
  /**
   * RFC 3339
   */
  at: string;
}
/**
 * 완료를 바꾼다. 사용자만 누르고, Claude에게는 이것을 바꾸는 도구를 주지 않는다
 */
export interface DoneChange {
  /**
   * 화면이 붙인 번호 (UUID). 같은 번호는 한 번만 적힌다
   */
  key: string;
  /**
   * `<로봇>/<가이드>`
   */
  guide: string;
  change: DoneKind;
  /**
   * 화면에서 누른 때 (RFC 3339). 나중에 보내도 누른 때가 남는다
   */
  at: string;
}
/**
 * 보는 단계를 바꾼다
 */
export interface HereChange {
  /**
   * `<로봇>/<가이드>`
   */
  guide: string;
  step: string;
  /**
   * 이 단계를 보기 시작한 때 (RFC 3339)
   */
  at: string;
}
/**
 * 메모를 적는다. 빈 글은 지운 것이고, 앞에 적은 글은 기록에 남는다
 */
export interface NoteChange {
  /**
   * 화면이 붙인 번호 (UUID)
   */
  key: string;
  /**
   * `<로봇>/<가이드>`
   */
  guide: string;
  step: string;
  text: string;
  /**
   * RFC 3339
   */
  at: string;
}
/**
 * 받아 둔 사진 하나
 */
export interface PhotoKept {
  /**
   * 물음과 답에 붙일 번호. 같은 사진이면 같은 번호다
   */
  id: number;
}
/**
 * 서버가 괜찮은가
 */
export interface Health {
  /**
   * 서버의 판
   */
  version: string;
  /**
   * DB에 닿는가
   */
  database: boolean;
  /**
   * 묶음을 읽을 수 있는가
   */
  bundles: boolean;
}
/**
 * 왜 안 되나
 */
export interface Refusal {
  why: string;
}
