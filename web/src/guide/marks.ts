// 그림 위의 선과 이름표. 어디에 무엇을 둘지는 logic이 셈하고, 여기는 받은 대로 놓는다.
//
// 장마다 놓이므로 React에 맡기지 않는다. 선은 path를 다시 쓰고, 이름표는 단계가 바뀔 때만 새로 만든다.

import { CROSS, FLIP, type Glyph } from "../ui/glyphs";
import type { Label, Size, Spot } from "./logic/labels";
import type { Line, Tip } from "./logic/lines";
import type { Vec2 } from "./logic/vec";

/** 선의 모습. 그림과 섞이지 않게 바탕색 테(halo)를 먼저 긋고 그 위에 긋는다 */
interface Look {
  line: string;
  halo?: string;
  tip?: string;
  tipHalo?: string;
}

const PATH: Look = {
  line: "stroke-accent [stroke-width:0.2rem]",
  halo: "stroke-card [stroke-width:0.5rem]",
  tip: "fill-accent stroke-accent [stroke-width:0.094rem]",
  tipHalo: "fill-card stroke-card [stroke-width:0.4375rem]",
};
const LINES: Record<Line["kind"], Look> = {
  way: PATH,
  turn: PATH,
  rest: { line: "stroke-mute [stroke-width:0.125rem] [stroke-dasharray:0.125rem_0.4375rem]" },
  hand: {
    line: "stroke-ink [stroke-width:0.4375rem]",
    halo: "stroke-card [stroke-width:0.75rem]",
    tip: "fill-ink stroke-ink [stroke-width:0.125rem]",
    tipHalo: "fill-card stroke-card [stroke-width:0.75rem]",
  },
  span: {
    line: "stroke-ink [stroke-width:0.125rem]",
    halo: "stroke-card [stroke-width:0.375rem]",
    tip: "fill-ink stroke-ink [stroke-width:0.0625rem]",
    tipHalo: "fill-card stroke-card [stroke-width:0.375rem]",
  },
};

const TAG =
  "absolute top-0 left-0 font-[650] tracking-[-0.02em] whitespace-nowrap transition-opacity duration-200";
/** 자리는 이름표의 가운데다 */
const LABEL = `${TAG} -translate-1/2`;
const PILL = "rounded-full bg-ink px-3.5 py-2 text-on-ink";
const WORDS = `${PILL} text-[1.0625rem]/none`;
const LABELS: Record<Label["kind"], string> = {
  number:
    "grid size-7 place-items-center rounded-full border-2 border-ink bg-card text-base/none text-ink data-lit:border-accent data-lit:bg-accent data-lit:text-white",
  avoid: "grid size-7.5 place-items-center rounded-full bg-bad text-white",
  flip: "flex items-center gap-2 rounded-full bg-accent py-2.5 pr-4.5 pl-3.5 text-[1.1875rem]/none text-white",
  hold: WORDS,
  word: WORDS,
  to: WORDS,
  span: WORDS,
};
/** 누른 부품의 이름은 누른 자리의 위에 뜬다 */
const NAME = `${TAG} ${PILL} -translate-x-1/2 -translate-y-[160%] text-[0.9375rem]/none`;
const ICONS: Partial<Record<Label["kind"], Glyph>> = { avoid: CROSS, flip: FLIP };

export class Marks {
  /** 이름표의 크기가 바뀌었다 (글꼴이 늦게 왔거나 창이 커졌다): 자리를 다시 정해야 한다 */
  onSized: (() => void) | null = null;

  readonly #home: HTMLElement;
  /** 테와 선. 테가 모두 밑에 있어야 엇갈린 선이 끊겨 보이지 않는다 */
  readonly #halos: Element;
  readonly #lines: Element;
  readonly #labels: Element;
  /** 누른 부품의 이름 */
  readonly #name: HTMLElement;
  readonly #watch = new ResizeObserver(() => {
    this.#measure();
    this.onSized?.();
  });
  #sizes: Size[] = [];

  constructor(home: HTMLElement) {
    this.#home = home;
    home.innerHTML = `
      <svg class="absolute inset-0 size-full overflow-visible fill-none [stroke-linecap:round] [stroke-linejoin:round]"><g></g><g></g></svg>
      <div></div>
      <span class="${NAME}" hidden></span>`;
    const [halos, lines] = home.querySelectorAll("g");
    this.#halos = halos!;
    this.#lines = lines!;
    this.#labels = home.querySelector("div")!;
    this.#name = home.querySelector("span")!;
  }

  dispose(): void {
    this.#watch.disconnect();
    this.#home.replaceChildren();
  }

  /** 이 단계의 이름표를 만든다 */
  set(labels: readonly Label[]): void {
    this.#watch.disconnect();
    this.#labels.replaceChildren(...labels.map(labelOf));
    for (const label of this.#labels.children) this.#watch.observe(label);
    this.#measure();
  }

  get sizes(): readonly Size[] {
    return this.#sizes;
  }

  draw(lines: readonly Line[], spots: readonly Spot[]): void {
    const under: Stroke[] = [];
    const over: Stroke[] = [];
    for (const { kind, points, tips } of lines) {
      const { line, halo, tip = "", tipHalo = "" } = LINES[kind];
      const way = pathOf(points);
      const heads = tips.map((one: Tip) => `${pathOf(one)}Z`);
      over.push([line, way], ...heads.map((d): Stroke => [tip, d]));
      if (halo) under.push([halo, way], ...heads.map((d): Stroke => [tipHalo, d]));
    }
    put(this.#halos, under);
    put(this.#lines, over);
    [...this.#labels.children].forEach((label, i) => {
      const { at, shown, lit } = spots[i]!;
      const { style } = label as HTMLElement;
      style.transform = placeOf(at);
      style.opacity = shown ? "1" : "0";
      label.toggleAttribute("data-lit", lit);
    });
  }

  /** 누른 부품의 이름을 그 자리 위에 띄운다 */
  name(text: string | null, at: Vec2 = [0, 0]): void {
    this.#name.hidden = text === null;
    this.#name.textContent = text;
    this.#name.style.transform = placeOf(at);
  }

  #measure(): void {
    this.#sizes = [...this.#labels.children].map((label) => {
      const { offsetWidth: width, offsetHeight: height } = label as HTMLElement;
      return { width, height };
    });
  }
}

/** 모습과 길 */
type Stroke = [string, string];

function put(group: Element, strokes: readonly Stroke[]): void {
  while (group.children.length < strokes.length) group.insertAdjacentHTML("beforeend", "<path/>");
  while (group.children.length > strokes.length) group.lastElementChild!.remove();
  strokes.forEach(([look, d], i) => {
    const path = group.children[i]!;
    path.setAttribute("class", look);
    path.setAttribute("d", d);
  });
}

function labelOf({ kind, text }: Label): HTMLElement {
  const label = document.createElement("span");
  label.className = `${LABEL} ${LABELS[kind]}`;
  label.dataset.kind = kind;
  label.textContent = text;
  const icon = ICONS[kind];
  if (icon)
    label.insertAdjacentHTML(
      "afterbegin",
      `<svg viewBox="0 0 24 24" class="size-5 fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round]" stroke-width="${icon.stroke}" aria-hidden="true"><path d="${icon.line}"/></svg>`,
    );
  return label;
}

const pathOf = (points: readonly Vec2[]): string =>
  `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")}`;
const placeOf = ([x, y]: Vec2): string => `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
