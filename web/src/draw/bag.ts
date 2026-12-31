// 그래픽 자료의 장부. 그래픽 카드에 올라가는 것(모양, 재질, 그림판)은 만들 때 여기에 적고, 화면을 떠날 때 장부째 치운다.
// 여기에 적지 않고 만든 것은 되풀이 검사에서 남는 모양으로 드러난다.

interface Kept {
  dispose(): void;
}

export class Bag {
  readonly #kept = new Set<Kept>();
  #closed = false;

  /** 장부에 적고 그대로 돌려준다. 이미 떠난 뒤면(받는 중에 떠났으면) 바로 치운다 */
  keep<T extends Kept>(item: T): T {
    if (this.#closed) item.dispose();
    else this.#kept.add(item);
    return item;
  }

  /** 하나만 먼저 치운다 */
  drop(item: Kept | null | undefined): void {
    if (item && this.#kept.delete(item)) item.dispose();
  }

  /** 적혀 있는 수 */
  get size(): number {
    return this.#kept.size;
  }

  dispose(): void {
    this.#closed = true;
    for (const item of this.#kept) item.dispose();
    this.#kept.clear();
  }
}
