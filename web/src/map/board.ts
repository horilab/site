// 넓은 판을 끌고 키워 본다. 판은 HTML과 SVG이고 여기서는 자리와 크기만 바꾼다. 가만히 있을 때는 아무것도 하지 않는다.
//
// 창(frame)의 안쪽 여백(padding)은 다른 것이 덮는 자리다. 그래서 판의 가운데는 여백을 뺀 자리의 가운데다.

import {
  type Box,
  type Camera,
  fit,
  type Flight,
  fly,
  type Room,
  sees,
  zoomed,
} from "./logic/camera";

export interface BoardOptions {
  /** 판의 너비와 높이 [눈금] */
  size: readonly number[];
  /** 가장 크게 보는 배율 */
  most: number;
  /** 보는 자리가 바뀌는 동안 가끔, 멈추면 꼭 한 번 부른다. seen은 창에 보이는 판의 상자다 (다른 것이 덮는 자리까지) */
  onView: (zoom: number, seen: Box) => void;
}

/** 상자를 볼 때의 배율 */
export interface Look {
  /** 가장 작게 보는 배율. 이 배율에서 상자가 다 들어오지 않으면 main을 가운데에 둔다 */
  least?: number;
  main?: Box;
  most?: number;
  /** 이미 다 보이고 least보다 크면 움직이지 않는다 */
  keep?: boolean;
  /** 날아가지 않고 바로 */
  jump?: boolean;
}

/** 이만큼 움직여야 끈 것이다 [픽셀]. 그보다 작으면 누른 것이다 */
const SLACK = 5;
/** 멈춘 것으로 보기까지 [ms] */
const REST = 140;
/** 움직이는 동안 알리는 사이 [ms] */
const TELL = 110;
/** 선의 굵기는 배율이 이만큼 바뀔 때만 다시 정한다 */
const STEP = 1.12;

export class Board {
  readonly #frame: HTMLElement;
  readonly #sheet: HTMLElement;
  readonly #options: BoardOptions;
  readonly #left = new AbortController();
  readonly #watch: ResizeObserver;
  #camera: Camera = { x: 0, y: 0, zoom: 1 };
  #room: Room = { wide: 0, high: 0 };
  /** 창에서 본 자리의 가운데와 창의 크기 */
  #middle = { x: 0, y: 0 };
  #whole: Room = { wide: 0, high: 0 };
  #flight: { flight: Flight; from: number } | null = null;
  /** 창의 크기가 바뀌면 다시 맞출 것. 손으로 움직이면 없어진다 */
  #goal: { box: Box; look: Look } | null = null;
  #asked = 0;
  #rest: ReturnType<typeof setTimeout> | undefined;
  #told = 0;
  /** 선의 굵기를 정한 배율 */
  #step = 0;

  constructor(frame: HTMLElement, sheet: HTMLElement, options: BoardOptions) {
    this.#frame = frame;
    this.#sheet = sheet;
    this.#options = options;
    const { signal } = this.#left;
    frame.addEventListener("wheel", (event) => this.#onWheel(event), { passive: false, signal });
    this.#drag(signal);
    this.#watch = new ResizeObserver(() => this.#measure());
    this.#watch.observe(frame);
    this.#measure();
  }

  destroy(): void {
    this.#left.abort();
    this.#watch.disconnect();
    cancelAnimationFrame(this.#asked);
    clearTimeout(this.#rest);
  }

  /** 이 상자를 보러 간다 */
  look(box: Box, look: Look = {}): void {
    this.#goal = { box, look };
    if (!this.#room.wide) return;
    const { least = 0, main = box, most = this.#options.most, keep, jump } = look;
    if (keep && this.#camera.zoom >= least && sees(this.#camera, this.#room, box)) return;
    const near = fit(box, this.#room, most);
    this.#go(near.zoom < least ? { ...fit(main, this.#room, most), zoom: least } : near, jump);
  }

  /** 가운데를 보며 크거나 작게 */
  zoomBy(times: number): void {
    this.#goal = null;
    const from = this.#flight ? this.#flight.flight.at(1) : this.#camera;
    this.#go(zoomed(from, this.#bound(from.zoom * times)));
  }

  #go(to: Camera, jump = false): void {
    if (jump || !this.#told || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.#flight = null;
      this.#move(to);
      return;
    }
    this.#flight = { flight: fly(this.#camera, to, this.#room), from: performance.now() };
    this.#ask();
  }

  #measure(): void {
    const { clientWidth, clientHeight } = this.#frame;
    const { paddingLeft, paddingRight, paddingTop, paddingBottom } = getComputedStyle(this.#frame);
    const [left, right] = [parseFloat(paddingLeft), parseFloat(paddingRight)];
    const [top, low] = [parseFloat(paddingTop), parseFloat(paddingBottom)];
    // 창이 바뀌면 바로 맞추고, 덮는 칸만 커지거나 작아졌으면 날아가며 맞춘다
    const jump = clientWidth !== this.#whole.wide || clientHeight !== this.#whole.high;
    this.#whole = { wide: clientWidth, high: clientHeight };
    this.#room = { wide: clientWidth - left - right, high: clientHeight - top - low };
    this.#middle = { x: left + this.#room.wide / 2, y: top + this.#room.high / 2 };
    if (this.#goal) this.look(this.#goal.box, { ...this.#goal.look, jump, keep: !jump });
    else this.#move(this.#camera);
  }

  /** 손으로 움직인 것 */
  #take(camera: Camera): void {
    this.#goal = null;
    this.#flight = null;
    this.#move(camera);
  }

  #move(camera: Camera): void {
    const [w, h] = this.#options.size as [number, number];
    this.#camera = {
      x: Math.min(w, Math.max(0, camera.x)),
      y: Math.min(h, Math.max(0, camera.y)),
      zoom: camera.zoom,
    };
    this.#ask();
  }

  #ask(): void {
    if (!this.#asked) this.#asked = requestAnimationFrame((now) => this.#draw(now));
  }

  #draw(now: number): void {
    this.#asked = 0;
    if (this.#flight) {
      const { flight, from } = this.#flight;
      const part = (now - from) / 1000 / flight.seconds;
      this.#camera = flight.at(Math.max(0, part));
      if (part >= 1) this.#flight = null;
      else this.#ask();
    }
    const { x, y, zoom } = this.#camera;
    const { style } = this.#sheet;
    style.transform = `translate(${this.#middle.x - x * zoom}px,${this.#middle.y - y * zoom}px) scale(${zoom})`;
    if (zoom / this.#step > STEP || this.#step / zoom > STEP) {
      this.#step = zoom;
      style.setProperty("--zoom", zoom.toPrecision(4));
    }
    this.#sheet.toggleAttribute("data-moving", true);
    clearTimeout(this.#rest);
    this.#rest = setTimeout(() => this.#settle(), REST);
    if (now - this.#told > TELL) this.#tell(now);
  }

  #settle(): void {
    this.#sheet.toggleAttribute("data-moving", false);
    this.#step = this.#camera.zoom;
    this.#sheet.style.setProperty("--zoom", this.#step.toPrecision(4));
    this.#tell(performance.now());
  }

  #tell(now: number): void {
    this.#told = now;
    const { x, y, zoom } = this.#camera;
    const { wide, high } = this.#whole;
    const seen = [x - this.#middle.x / zoom, y - this.#middle.y / zoom, wide / zoom, high / zoom];
    this.#options.onView(zoom, seen);
  }

  #bound(zoom: number): number {
    const [w, h] = this.#options.size as [number, number];
    const least = Math.min(this.#room.wide / w, this.#room.high / h) * 0.6;
    return Math.min(this.#options.most, Math.max(least, zoom));
  }

  /** 자리의 가운데에서 본 점 */
  #point(x: number, y: number): [number, number] {
    const { left, top } = this.#frame.getBoundingClientRect();
    return [x - left - this.#middle.x, y - top - this.#middle.y];
  }

  #onWheel(event: WheelEvent): void {
    event.preventDefault();
    const lines = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
    // 손가락 둘로 벌리는 것은 브라우저가 ctrl을 누른 굴림으로 알린다. 한 번에 조금씩 온다
    const speed = event.ctrlKey ? 0.01 : 0.0016;
    const to = this.#bound(this.#camera.zoom * Math.exp(-event.deltaY * lines * speed));
    this.#take(zoomed(this.#camera, to, ...this.#point(event.clientX, event.clientY)));
  }

  /** 끌기와 두 손가락 벌리기 */
  #drag(signal: AbortSignal): void {
    const frame = this.#frame;
    const fingers = new Map<number, { x: number; y: number }>();
    let dragged = false;
    const spread = () => {
      const [a, b] = [...fingers.values()];
      return a && b
        ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, far: Math.hypot(a.x - b.x, a.y - b.y) }
        : { ...a!, far: 0 };
    };
    frame.addEventListener(
      "pointerdown",
      ({ button, pointerId, clientX, clientY }) => {
        if (button) return;
        if (!fingers.size) dragged = false;
        fingers.set(pointerId, { x: clientX, y: clientY });
      },
      { signal },
    );
    frame.addEventListener(
      "pointermove",
      ({ pointerId, clientX, clientY }) => {
        const finger = fingers.get(pointerId);
        if (!finger) return;
        if (!dragged) {
          if (Math.hypot(clientX - finger.x, clientY - finger.y) < SLACK) return;
          dragged = true;
          for (const id of fingers.keys()) frame.setPointerCapture(id);
        }
        const before = spread();
        fingers.set(pointerId, { x: clientX, y: clientY });
        const now = spread();
        const { x, y, zoom } = this.#camera;
        const moved = { x: x - (now.x - before.x) / zoom, y: y - (now.y - before.y) / zoom, zoom };
        const to = before.far ? this.#bound((zoom * now.far) / before.far) : zoom;
        this.#take(zoomed(moved, to, ...this.#point(now.x, now.y)));
      },
      { signal },
    );
    for (const end of ["pointerup", "pointercancel"] as const)
      frame.addEventListener(end, ({ pointerId }) => fingers.delete(pointerId), { signal });
    // 끌다가 손을 뗀 자리의 것을 누른 것으로 치지 않는다
    frame.addEventListener(
      "click",
      (event) => {
        if (!dragged) return;
        dragged = false;
        event.stopPropagation();
        event.preventDefault();
      },
      { signal, capture: true },
    );
  }
}
