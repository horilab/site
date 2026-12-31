// 지도의 글자와 상자의 크기 [눈금]. 자리를 정하는 쪽(tools/src/map)과 그리는 쪽(web/src/map)이 이 값을 같이 쓴다: 글이 상자에
// 맞는지를 이 값으로 재 두었으므로, 한쪽만 고치면 글이 넘친다.

/** 구조: 기기(place)와 그 안에서 도는 것(card) */
export const SYSTEM = {
  /** 기기의 이름과 설명이 서는 높이, 안쪽 가장자리 */
  head: 64,
  edge: 16,
  /** 상자의 안쪽 좌우, 글자의 크기와 줄 */
  side: 12,
  name: 15,
  note: 12.5,
  row: 16.5,
  /** 상자에서 설명을 뺀 높이: 위아래 가장자리와 이름 */
  card: 43,
  /** 버스는 모두가 붙는 막대라 낮다 */
  bar: 38,
} as const;

/** 코드의 전체 그림: 레포(area)와 꾸러미 */
export const PACKAGE = {
  /** 레포의 이름이 서는 높이, 안쪽 가장자리 */
  head: 56,
  pad: 20,
  repo: 21,
  /** 꾸러미의 이름, 안쪽 좌우. top 아래에 속이 그려진다 */
  name: 15,
  note: 11,
  side: 11,
  top: 46,
  edge: 8,
  /** 이름의 위와, 한 줄의 높이 (글자 크기의 몫) */
  above: 8,
  line: 1.12,
  /** 이름은 화면에서 least 픽셀보다 작아지지 않는다. legible은 그래도 상자에 들어가는 가장 작은 배율이고, 처음에 이보다 멀리서 보지 않는다 */
  least: 11.5,
  legible: 0.42,
} as const;

/** 꾸러미의 속: 파일 */
export const FILE = {
  /** 이름과 설명이 서는 높이, 안쪽 가장자리 */
  head: 56,
  edge: 16,
  name: 17,
  note: 12,
  /** 설명이 상자를 벌리는 끝. 넘치면 줄인다 */
  told: 330,
} as const;

/** 파일의 속: 타입 */
export const TYPE = {
  name: 14,
  note: 11,
  told: 190,
  /** 필드와 메서드의 줄 */
  line: 11.5,
  row: 15,
  side: 10,
  narrow: 96,
  wide: 236,
  /** 이름의 줄. 그 아래로 설명, 필드, 메서드가 선다 */
  top: 26,
  /** 필드와 메서드 앞의 가는 선과 그 사이 */
  gap: 7,
  low: 8,
} as const;
