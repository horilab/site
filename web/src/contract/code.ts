// 뽑은 파일이다. 고치지 않는다: 원본은 server/src/types이고, `corepack pnpm types`로 다시 만든다.

/**
 * 상자: 왼쪽, 위, 너비, 높이
 *
 * @minItems 4
 * @maxItems 4
 */
export type Box4 = [number, number, number, number];
/**
 * 타입의 갈래
 */
export type TypeKind = ("struct" | "enum" | "trait" | "class" | "interface" | "type") | "screen";
/**
 * 관계의 갈래
 */
export type How = "has" | "is" | "uses";
/**
 * 점: 가로, 세로. 크기면 너비, 높이다
 *
 * @minItems 2
 * @maxItems 2
 */
export type Point = [number, number];

/**
 * 꾸러미마다의 속 (`code.json`)
 */
export interface CodeInside {
  /**
   * 꼴 번호 (MAP_FORMAT)
   */
  format: number;
  /**
   * 상자에 보이는 줄의 끝. 넘으면 몇이 더 있는지만 적는다. 상자의 크기가 이 값으로 정해졌다
   */
  most: Most;
  packages: PackageInside[];
}
/**
 * 상자 하나에 보이는 줄의 끝
 */
export interface Most {
  fields: number;
  methods: number;
  /**
   * 파일에 보이는 함수
   */
  calls: number;
}
/**
 * 꾸러미 하나의 속: 파일마다의 클래스 다이어그램
 */
export interface PackageInside {
  /**
   * Package의 id
   */
  id: string;
  files: CodeFile[];
  types: CodeType[];
  /**
   * 한 파일 안의 관계. 파일을 넘는 것은 CodeType의 links에만 있다
   */
  lines: CodeLine[];
}
/**
 * 코드 파일 하나
 */
export interface CodeFile {
  /**
   * 레포에서 본 자리
   */
  path: string;
  /**
   * 무엇을 하는 파일인지 한 줄
   */
  note: string;
  box: Box4;
  /**
   * 밖에서 부르는 함수
   */
  calls?: Member[];
}
/**
 * 필드나 메서드 하나
 */
export interface Member {
  name: string;
  /**
   * 코드에 적힌 타입. 메서드면 받는 것과 내는 것이다
   */
  type: string;
}
/**
 * 타입 하나
 */
export interface CodeType {
  /**
   * 꾸러미 안에서 하나뿐인 이름
   */
  id: string;
  name: string;
  kind: TypeKind;
  /**
   * 무엇인지 한 줄
   */
  note: string;
  /**
   * 든 파일 (files의 차례)
   */
  file: number;
  line: number;
  box: Box4;
  /**
   * 속에 갖는 것
   */
  fields?: Member[];
  /**
   * 하는 일
   */
  methods?: Member[];
  /**
   * 다른 타입과의 관계
   */
  links?: TypeLink[];
}
/**
 * 타입 하나에서 다른 타입으로
 */
export interface TypeLink {
  /**
   * 가리키는 타입의 꾸러미 (Package의 id)
   */
  package: string;
  /**
   * 그 안의 타입 (CodeType의 id)
   */
  to: string;
  how: How;
}
/**
 * 속 그림의 선 하나
 */
export interface CodeLine {
  from: string;
  to: string;
  how: How;
  path: Point[];
}
