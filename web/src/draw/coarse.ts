// 그림자를 재는 데 쓰는 성긴 모양. 그림자 판의 한 칸보다 잔 굴곡은 그림자에 드러나지 않으므로, 잔 칸마다 점을 하나로 모으고 선이나
// 점으로 찌그러진 세모를 버린다. 점은 새로 만들지 않고 있는 것을 가리키기만 한다.

/** 조각들의 점: 넷씩이고 앞의 셋이 자리다. starts[i]부터 starts[i + 1] 앞까지가 i번째 조각이다 */
export interface Points {
  position: Uint16Array;
  starts: number[];
}

/** steps[i]는 모으는 칸의 크기를 i번째 조각의 눈금으로 적은 것이다 */
export function coarse(points: Points, index: Uint32Array, steps: number[]): Uint32Array {
  const same = gathered(points, steps);
  const kept = new Uint32Array(index.length);
  let used = 0;
  for (let k = 0; k < index.length; k += 3) {
    const [a, b, c] = [same[index[k]!]!, same[index[k + 1]!]!, same[index[k + 2]!]!];
    if (a === b || b === c || c === a) continue;
    kept[used] = a;
    kept[used + 1] = b;
    kept[used + 2] = c;
    used += 3;
  }
  return kept.slice(0, used);
}

/** 점마다: 같은 칸에 처음 들어온 점의 번호 */
function gathered({ position, starts }: Points, steps: number[]): Uint32Array {
  const count = starts.at(-1)!;
  const same = new Uint32Array(count);
  // 칸을 찾는 표. 점의 두 배보다 넉넉하게 둔다
  const size = 2 ** Math.ceil(Math.log2(count * 2 + 2));
  const table = new Int32Array(size).fill(-1);
  const cells = new Int32Array(count * 3);
  steps.forEach((step, piece) => {
    const first = starts[piece]!;
    for (let k = first; k < starts[piece + 1]!; k++) {
      const x = (cells[k * 3] = position[k * 4]! / step);
      const y = (cells[k * 3 + 1] = position[k * 4 + 1]! / step);
      const z = (cells[k * 3 + 2] = position[k * 4 + 2]! / step);
      let slot = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) >>> 0;
      for (slot %= size; ; slot = (slot + 1) % size) {
        const other = table[slot]!;
        if (other < 0) {
          table[slot] = same[k] = k;
          break;
        }
        const found =
          other >= first &&
          cells[other * 3] === cells[k * 3] &&
          cells[other * 3 + 1] === cells[k * 3 + 1] &&
          cells[other * 3 + 2] === cells[k * 3 + 2];
        if (found) {
          same[k] = other;
          break;
        }
      }
    }
  });
  return same;
}
