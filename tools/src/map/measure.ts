// 글 한 줄이 화면에서 차지하는 너비. 자리는 여기서 정하고 화면은 그리기만 하므로, 글이 상자에 맞는지도 미리 안다.
//
// 화면 글꼴(Pretendard)을 크롬에서 잰 표다. 글꼴을 바꾸면 다시 잰다.

/** 아스키 32 ~ 126의 너비 [글자 크기의 1/100], 보통 굵기 */
const ASCII =
  "25 27 38 60 61 88 62 20 35 35 48 63 26 44 26 34 61 44 59 62 63 60 62 56 61 62 26 26 63 63 63 49 88 66 62 70 69 57 56 71 71 25 52 63 54 86 72 73 61 73 61 61 62 71 66 93 62 64 60 35 34 35 45 43 47 54 59 54 59 56 34 58 57 22 22 52 22 84 56 57 58 58 36 50 34 56 54 78 52 54 52 35 31 35 63"
    .split(" ")
    .map(Number);
const HANGUL = 87;
const OTHER = 78;
/** 이름은 굵게 쓴다 */
const BOLD = 1.045;

export function wide(text: string, size: number, bold = false): number {
  let sum = 0;
  for (const letter of text) {
    const code = letter.codePointAt(0)!;
    sum += code > 0x2fff ? HANGUL : (ASCII[code - 32] ?? OTHER);
  }
  return ((sum * size) / 100) * (bold ? BOLD : 1);
}

/** 이 너비에서 몇 줄이 되나. 화면은 낱말 사이에서만 줄을 바꾼다 (word-break: keep-all) */
export function lines(text: string, size: number, width: number): number {
  let count = 1;
  let at = 0;
  for (const word of text.split(" ")) {
    const more = wide(at ? ` ${word}` : word, size);
    if (at && at + more > width) {
      count++;
      at = wide(word, size);
    } else at += more;
  }
  return count;
}
