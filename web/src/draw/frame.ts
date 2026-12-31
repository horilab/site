// 캔버스 하나와 그리개. 놓인 자리의 크기를 따라가고, 바뀐 것이 있을 때만 그린다. 화면 라이브러리는 모른다.
//
// WebGPU로 그리고, WebGPU가 없는 브라우저에서는 three가 저절로 WebGL2로 바꿔 그린다. 그래서 셰이더는 모두 TSL로 쓴다: 두 쪽의
// 셰이더가 같은 글에서 나온다.

import { LinearSRGBColorSpace, NoToneMapping, WebGPURenderer } from "three/webgpu";

/** 겹칠수록 고와지는 그림 하나 */
export interface Drawing {
  /**
   * 바뀐 것을 처음부터 그려 보인다. share는 이 기계가 한 장에 감당하는 몫이다 (1이면 다 그리고, 작을수록 줄여 그린다). 무엇을
   * 줄일지는 그림이 정한다
   */
  first(share: number): void;
  /** 앞의 것 위에 더 겹친다 */
  more(): void;
  /** 다 겹쳤나 */
  readonly finished: boolean;
}

/** 화면 한 칸에 그림판을 이보다 잘게 나누지 않는다 */
const FINEST = 2;
/** 처음부터 그린 장의 다음 장이 이보다 늦게 오면 그 장이 벅찼던 것이다 [ms] */
const LATE = 25;
/** 가장 많이 줄인 몫 */
const LEAST = 1 / 8;

export class Frame {
  readonly renderer: WebGPURenderer;
  /** 그래픽 카드를 쓸 준비가 끝났다 */
  readonly ready: Promise<void>;
  /** 화면 한 칸에 든 그림판의 칸이 바뀌었다 */
  onRatio: ((ratio: number) => void) | null = null;
  /** 첫 그림이 화면에 나왔다 */
  onDrawn: (() => void) | null = null;
  /** 다 겹쳤다 */
  onFinished: (() => void) | null = null;
  /** 그래픽 카드를 놓쳤다 (드라이버가 다시 떴거나 PC가 잠들었다 깼다). 새로 열어야 한다 */
  onLost: (() => void) | null = null;
  /** 한 장을 그리기 바로 앞. 움직인 것이 있으면 참을 돌려준다: 처음부터 다시 그리고 다음 장도 부른다 */
  onFrame: ((now: number) => boolean) | null = null;

  readonly #canvas = document.createElement("canvas");
  readonly #watch: ResizeObserver;
  #drawing: Drawing | null = null;
  #changed = false;
  /** 그리는 틈에 할 일 */
  #jobs: (() => void)[] = [];
  /** 앞 장에 이어 그리고 있다 */
  #awake = false;
  #next = 0;
  #drawn = false;
  /** 한 장에 감당하는 몫. 벅찬 장이 두 번 이어지면 반으로 준다 */
  #share = 1;
  #late = 0;
  /** 앞 장이 처음부터 그린 장이었으면 그때 */
  #began: number | null = null;

  constructor(home: HTMLElement) {
    this.#canvas.style.cssText = "display:block;width:100%;height:100%";
    home.append(this.#canvas);
    this.renderer = new WebGPURenderer({
      canvas: this.#canvas,
      alpha: true,
      antialias: false,
      depth: false,
      powerPreference: "high-performance",
    });
    // 색은 우리 셰이더가 화면에 나갈 값으로 셈한다
    this.renderer.outputColorSpace = LinearSRGBColorSpace;
    this.renderer.toneMapping = NoToneMapping;
    this.renderer.setClearColor(0, 0);
    this.renderer.onDeviceLost = () => this.onLost?.();
    this.ready = this.renderer.init().then(() => undefined);
    this.#watch = new ResizeObserver(([entry]) => entry && this.#fit(entry.contentRect));
    this.#watch.observe(home);
  }

  get ratio(): number {
    return this.renderer.getPixelRatio();
  }

  /** 그릴 것을 건다 */
  show(drawing: Drawing): void {
    this.#drawing = drawing;
    this.changed();
  }

  /** 바뀐 것이 있다: 다음 장에 처음부터 다시 그린다 */
  changed(): void {
    this.#changed = true;
    this.#ask();
  }

  /**
   * 그리는 틈에 한 장에 하나씩 한다. 그리개를 같이 쓰는 작은 그림이 여기로 온다. 쉬다가 그림이 바뀐 첫 장에는 하지 않는다: 누른
   * 것이 먼저 보여야 한다
   */
  later(job: () => void): void {
    this.#jobs.push(job);
    this.#ask();
  }

  dispose(): void {
    cancelAnimationFrame(this.#next);
    this.#drawing = null;
    this.#jobs = [];
    this.#watch.disconnect();
    this.#canvas.remove();
    void this.renderer.dispose();
  }

  #fit({ width, height }: DOMRectReadOnly): void {
    const ratio = Math.min(FINEST, Math.max(1, devicePixelRatio));
    const same = ratio === this.ratio;
    this.#share = 1;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    if (!same) this.onRatio?.(ratio);
    this.changed();
  }

  #ask(): void {
    if (this.#drawing) this.#next ||= requestAnimationFrame(this.#paint);
  }

  readonly #paint = (now: number): void => {
    this.#next = 0;
    const drawing = this.#drawing;
    if (!drawing) return;
    this.#ease(now);
    const moving = this.onFrame?.(now) ?? false;
    const waking = !this.#awake && this.#changed;
    this.#awake = true;
    if (this.#changed || moving) {
      this.#changed = false;
      drawing.first(this.#share);
      if (moving || !drawing.finished) this.#began = now;
      this.#tell();
    } else if (!drawing.finished) drawing.more();
    if (!waking) this.#jobs.shift()?.();
    if (moving || !drawing.finished || this.#jobs.length) this.#ask();
    else {
      this.#rest();
      this.onFinished?.();
    }
  };

  /** 첫 장을 그린 다음 장에 알린다. 셰이더를 처음 옮기는 동안에는 다음 장이 오지 않는다 */
  #tell(): void {
    if (this.#drawn) return;
    this.#drawn = true;
    requestAnimationFrame(() => this.#drawing && this.onDrawn?.());
  }

  /** three는 한 번 그리면 장마다 제 시계를 돌린다. 멈출 때 끄고, 다시 그리면 three가 켠다 (밖으로 낸 이름이 없다) */
  #rest(): void {
    this.#awake = false;
    (this.renderer as unknown as { _animation?: { stop(): void } })._animation?.stop();
  }

  #ease(now: number): void {
    if (this.#began === null) return;
    this.#late = now - this.#began > LATE ? this.#late + 1 : 0;
    this.#began = null;
    if (this.#late < 2) return;
    this.#late = 0;
    this.#share = Math.max(LEAST, this.#share / 2);
  }
}
