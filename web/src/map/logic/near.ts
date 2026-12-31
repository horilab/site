// 다가간 만큼 보인다: 멀면 상자의 자리만, 가까워지면 파일의 이름, 더 가까우면 타입의 속

export type Level = "far" | "files" | "types";

/** size는 속의 글자가 제 크기의 몇 배로 보이나 */
export const levelOf = (size: number): Level =>
  size < 0.1 ? "far" : size < 0.4 ? "files" : "types";

/** 폴더의 이름이 곧 이름인 파일 */
const PLAIN = /^(mod|index|__init__)$/;

/** 멀리서 보는 이름: 한 꾸러미는 말이 하나라 꼬리는 뺀다. path는 꾸러미의 폴더에서 본 자리다 */
export function shortName(path: string): string {
  const parts = path.split("/");
  const name = parts.pop()!.replace(/\.\w+$/, "");
  return PLAIN.test(name) ? (parts.at(-1) ?? name) : name;
}

/** 멀리서 보는 이름의 크기 [화면의 픽셀]. 이 상자에 읽을 만하게 들어가지 않으면 0이다 */
export function nameSize(name: string, width: number, height: number): number {
  const size = Math.min(BIGGEST, height * 0.85, (width - 6) / (name.length * LETTER));
  return size < SMALLEST ? 0 : Math.round(size * 2) / 2;
}
const BIGGEST = 13;
const SMALLEST = 8.5;
/** 굵은 글자 하나의 너비 (크기의 몫). WIDE는 M이나 S가 많은 이름이다 */
const LETTER = 0.57;
const WIDE = 0.64;

/** 제 크기로는 작아 읽기 어려우면 화면의 least 픽셀까지 키운다. 상자의 너비를 넘기지는 않는다 */
export const grown = (name: string, own: number, least: number, width: number) =>
  `max(${own}px, min(${(width / (name.length * WIDE)).toFixed(1)}px, ${least}px / var(--size)))`;
