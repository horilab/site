// 뽑은 파일이다. 고치지 않는다: 원본은 server/src/types이고, `corepack pnpm types`로 다시 만든다.

/**
 * 점: 가로, 세로. 크기면 너비, 높이다
 *
 * @minItems 2
 * @maxItems 2
 */
export type Point = [number, number];
/**
 * 상자: 왼쪽, 위, 너비, 높이
 *
 * @minItems 4
 * @maxItems 4
 */
export type Box4 = [number, number, number, number];
/**
 * 도는 것의 갈래
 */
export type ProgramKind = "program" | "screen" | "bus" | "store" | "thing";
/**
 * 잇는 길의 갈래
 */
export type LinkKind = "bus" | "api" | "video" | "files" | "wire";
export type Language = "rust" | "python" | "typescript";
/**
 * 흐름의 줄의 갈래
 */
export type RowKind = "ask" | "reply" | "tell" | "own";

/**
 * 전체 지도 하나 (`map.json`)
 */
export interface Map {
  /**
   * 꼴 번호 (MAP_FORMAT)
   */
  format: number;
  /**
   * 그릴 때 본 것(커밋, 기록) 가운데 가장 나중의 때 (RFC 3339)
   */
  made_at: string;
  /**
   * 그릴 때 본 레포
   */
  repos: Repo[];
  system: System;
  code: Code;
  /**
   * 흐름, 보이는 차례대로
   */
  flows: Flow[];
  /**
   * 사람이 적은 구조와 코드가 어긋난 곳. 빼고 그렸다
   */
  odd?: string[];
}
/**
 * 레포 하나
 */
export interface Repo {
  /**
   * 이름 (예: `horibot`)
   */
  id: string;
  /**
   * 화면에 보이는 이름
   */
  title: string;
  /**
   * 그릴 때 본 커밋
   */
  commit: string;
  /**
   * 그 커밋의 코드를 볼 수 있는 주소. 뒤에 레포에서 본 파일의 자리를 붙인다
   */
  page: string;
  /**
   * 그 커밋의 때 (RFC 3339)
   */
  at: string;
}
/**
 * 구조: 어디서 무엇이 돌고 무엇과 이어지나
 */
export interface System {
  /**
   * 지도의 크기
   */
  size: Point;
  places: Place[];
  programs: Program[];
  links: Link[];
}
/**
 * 기기 하나나 구역 하나
 */
export interface Place {
  id: string;
  title: string;
  /**
   * 무엇인지 한 줄
   */
  note: string;
  box: Box4;
}
/**
 * 도는 것 하나 (프로그램, 화면, 저장소, 물건)
 */
export interface Program {
  id: string;
  /**
   * 있는 자리 (Place의 id)
   */
  place: string;
  title: string;
  /**
   * 하는 일 한 줄
   */
  note: string;
  /**
   * 누르면 나오는 설명, 문단마다
   */
  about?: string[];
  kind: ProgramKind;
  box: Box4;
  /**
   * 이것을 이루는 꾸러미 (Package의 id)
   */
  packages?: string[];
}
/**
 * 둘 사이에 오가는 것
 */
export interface Link {
  /**
   * 거는 쪽 (Program의 id)
   */
  from: string;
  to: string;
  kind: LinkKind;
  /**
   * 무엇이 오가나 한 줄
   */
  note: string;
  /**
   * 선이 지나는 점들, 거는 쪽부터
   */
  path: Point[];
}
/**
 * 코드: 꾸러미와 그 사이의 의존. 속의 타입은 `code.json`에 있다
 */
export interface Code {
  /**
   * 지도의 크기
   */
  size: Point;
  /**
   * 레포마다의 자리 (Repo의 id)
   */
  areas: Area[];
  packages: Package[];
  /**
   * 꾸러미 사이의 의존. 다른 의존을 거쳐서도 닿는 것은 뺐다 (모두는 Package의 uses에 있다)
   */
  uses: Need[];
}
/**
 * 레포 하나의 자리
 */
export interface Area {
  repo: string;
  box: Box4;
}
/**
 * 꾸러미 하나 (Rust 크레이트, Python 패키지, TypeScript 꾸러미)
 */
export interface Package {
  /**
   * `<레포>/<폴더를 이은 이름>` (예: `horibot/crates-controller`)
   */
  id: string;
  repo: string;
  /**
   * 짧은 이름
   */
  title: string;
  /**
   * 하는 일 한 줄
   */
  note: string;
  language: Language;
  /**
   * 레포에서 본 폴더
   */
  folder: string;
  box: Box4;
  /**
   * 상자 안에서 속 그림이 그려지는 자리
   */
  view: Box4;
  /**
   * 속 그림의 눈금 하나가 지도에서 얼마인가
   */
  scale: number;
  /**
   * 의존하는 우리 꾸러미
   */
  uses?: string[];
  /**
   * 든 타입의 이름 (찾기에 쓴다)
   */
  types?: string[];
}
/**
 * 꾸러미 하나가 다른 꾸러미를 쓴다
 */
export interface Need {
  from: string;
  to: string;
  path: Point[];
}
/**
 * 흐름 하나: 실제로 오간 메시지를 시간 차례로
 */
export interface Flow {
  id: string;
  title: string;
  /**
   * 무엇을 하는 흐름인지 한 줄
   */
  note: string;
  /**
   * 메시지가 오간 때 (RFC 3339)
   */
  at: string;
  /**
   * 어느 기록에서 뽑았나
   */
  record: string;
  /**
   * 처음부터 끝까지 [초]
   */
  seconds: number;
  /**
   * 말을 주고받는 것들 (Program의 id), 왼쪽부터
   */
  lanes: string[];
  /**
   * 오간 것, 위부터
   */
  rows: Row[];
  /**
   * 되풀이된 묶음. 줄은 한 번만 적는다
   */
  loops?: Loop[];
}
/**
 * 흐름의 한 줄
 */
export interface Row {
  /**
   * 시작에서 [초]
   */
  at: number;
  /**
   * 보낸 쪽 (lanes의 차례)
   */
  from: number;
  /**
   * 받은 쪽. from과 같으면 혼자 한 일이다
   */
  to: number;
  kind: RowKind;
  /**
   * 메시지의 이름 (코드에 적힌 그대로)
   */
  name: string;
  /**
   * 무엇인지 한 줄
   */
  note?: string;
  /**
   * 답이나 끝이 오기까지 [초]. 되풀이된 줄이면 가운데 값이다. 모르면 없다
   */
  took?: number | null;
}
/**
 * 이어서 되풀이된 줄들
 */
export interface Loop {
  /**
   * 첫 줄과 마지막 줄 (rows의 차례)
   */
  first: number;
  last: number;
  /**
   * 몇 번
   */
  times: number;
}
