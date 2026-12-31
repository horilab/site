// 메인의 로봇들을 받아 세우고, 고른 것으로 넘기고, 손을 따라 움직인다. 화면 라이브러리는 모른다.
//
// 보이는 로봇부터 받아 바로 세우고 나머지는 그 뒤에 하나씩 받는다. 값이 갈 곳에 다 오면 아무것도 그리지 않고, 그때 보이는 로봇의
// 가이드를 미리 받아 둔다.

import type { Robot } from "../contract/index";
import { loadGuide, loadModel } from "../data/bundle";
import { areaOf } from "../draw/area";
import { Frame } from "../draw/frame";
import { Studio } from "../draw/studio";
import { guideOf } from "./logic/items";
import { approach, type Motion } from "./logic/motion";

/** 끌어서 돌리는 빠르기 [rad / 화면 칸] */
const TURN = 0.008;
/** 멈췄다 움직일 때 첫 장 사이로 치는 시간과, 장 사이의 끝 [초] */
const FIRST_GAP = 1 / 60;
const LONGEST_GAP = 0.05;

const ARRIVED: Motion = { entered: 1, across: 0, down: 0, yaw: 0, night: 0, turned: 1 };

export interface Opening {
  robots: Robot[];
  /** 처음 보일 로봇. null이면 모두 모인다 */
  shown: string | null;
  dark: boolean;
}

export class Showroom {
  /** 그리지 못한다: 받지 못했거나 이 기계가 3D를 못 그린다 */
  onFailed: ((error: unknown) => void) | null = null;
  /** 첫 그림이 나온 때(`onDrawn`)와 그래픽 카드를 놓친 때(`onLost`)를 여기서 듣는다 */
  readonly frame: Frame;

  readonly #home: HTMLElement;
  readonly #spot: HTMLElement;
  readonly #watch = new ResizeObserver(() => this.#place());
  readonly #left = new AbortController();
  /** 움직임 줄이기를 켠 기기에서는 갈 곳에 바로 선다 */
  readonly #calm = matchMedia("(prefers-reduced-motion: reduce)");
  #studio: Studio | null = null;
  /** 로봇을 모두 세웠다 */
  #full = false;
  #shown: string | null;
  #way = 0;
  #now: Motion;
  #goal: Motion;
  #last: number | null = null;
  /** 끌기 시작한 자리와 그때의 각도 */
  #grip: { x: number; yaw: number } | null = null;

  /** home에 그림판을 깔고, 그림은 spot의 자리에 둔다. spot은 끌어서 돌리는 자리이기도 하다 */
  constructor(home: HTMLElement, spot: HTMLElement, { robots, shown, dark }: Opening) {
    this.#home = home;
    this.#spot = spot;
    this.#shown = shown;
    this.#goal = { ...ARRIVED, night: dark ? 1 : 0 };
    this.#now = this.#goal;
    this.frame = new Frame(home);
    this.frame.onFrame = (now) => this.#step(now);
    this.frame.onRatio = () => this.#place();
    this.frame.onFinished = () => this.#foresee(robots);
    this.#watch.observe(home);
    this.#watch.observe(spot);
    this.#listen();
    this.#open(robots).catch((error: unknown) => {
      if (!this.#left.signal.aborted) this.onFailed?.(error);
    });
  }

  /** 다른 로봇으로 넘긴다. way: 아래로 넘기면 1, 위로 넘기면 -1 */
  choose(id: string | null, way: number): void {
    if (id === this.#shown) return;
    this.#shown = id;
    this.#enter(way);
  }

  darken(dark: boolean): void {
    this.#go({ night: dark ? 1 : 0 });
  }

  dispose(): void {
    this.#left.abort();
    this.#watch.disconnect();
    this.#studio?.dispose();
    this.frame.dispose();
  }

  async #open(robots: Robot[]): Promise<void> {
    const load = ({ id, model }: Robot) => loadModel(id, model.print);
    const [first, ...rest] = robots.toSorted(
      (a, b) => Number(b.id === this.#shown) - Number(a.id === this.#shown),
    );
    if (!first) return;
    // 그래픽 카드가 준비되는 동안 받는다
    const [bundle] = await Promise.all([load(first), this.frame.ready]);
    if (this.#left.signal.aborted) return;
    this.#studio = new Studio(this.frame.renderer);
    this.#place();
    for (const [robot, ready] of [
      [first, bundle] as const,
      ...rest.map((r) => [r, null] as const),
    ]) {
      const { model, shapes } = ready ?? (await load(robot));
      if (this.#left.signal.aborted) return;
      await this.#studio.add(robot.id, model, shapes);
      if (this.#left.signal.aborted) return;
      if (this.#shown === robot.id || this.#shown === null) this.#enter(0);
      this.#full = robot === (rest.at(-1) ?? first);
      this.frame.show(this.#studio);
    }
  }

  /** 다 세우고 다 그렸으면, 보이는 로봇의 가이드를 받아 둔다: 누르면 바로 열린다 */
  #foresee(robots: Robot[]): void {
    const robot = robots.find(({ id }) => id === this.#shown);
    const guide = robot && guideOf(robot);
    if (!this.#full || !guide) return;
    // 받지 못했으면 가이드를 열 때 다시 받는다
    loadGuide(robot.id, guide.id, guide.now.print).catch(() => undefined);
  }

  /** 지금 그림을 밀어내고 고른 것을 들인다 */
  #enter(way: number): void {
    const { night } = this.#goal;
    this.#grip = null;
    this.#way = way;
    this.#goal = { ...ARRIVED, night };
    this.#now = {
      ...this.#goal,
      night: this.#now.night,
      turned: 0,
      entered: this.#shown === null ? 1 : 0,
    };
    this.#studio?.show(this.#shown);
    this.#go({});
  }

  #go(goal: Partial<Motion>): void {
    this.#goal = { ...this.#goal, ...goal };
    if (this.#calm.matches) this.#now = this.#goal;
    this.#pose();
    this.frame.changed();
  }

  #step(now: number): boolean {
    const gap = this.#last === null ? FIRST_GAP : (now - this.#last) / 1000;
    const next = approach(this.#now, this.#goal, Math.min(gap, LONGEST_GAP));
    this.#last = next && now;
    if (next) {
      this.#now = next;
      this.#pose();
    }
    return next !== null;
  }

  #pose(): void {
    const { night, turned } = this.#now;
    this.#studio?.pose(this.#now);
    this.#studio?.dim(night);
    this.#studio?.turn(turned, this.#way);
  }

  #place(): void {
    const area = areaOf(this.#home, this.#spot);
    if (!this.#studio || !area) return;
    this.#studio.resize(area, this.frame.ratio);
    this.frame.changed();
  }

  /** 끌면 돌고, 끌지 않을 때는 가리키는 곳을 조금 따라간다. 모두 모인 그림은 움직이지 않는다 */
  #listen(): void {
    const { signal } = this.#left;
    const spot = this.#spot;
    spot.addEventListener(
      "pointerdown",
      ({ clientX, pointerId, isPrimary, button }) => {
        if (this.#shown === null || !isPrimary || button) return;
        this.#grip = { x: clientX, yaw: this.#goal.yaw };
        spot.setPointerCapture(pointerId);
      },
      { signal },
    );
    addEventListener(
      "pointermove",
      ({ clientX, clientY, pointerType, isPrimary, buttons }) => {
        if (this.#shown === null || !isPrimary) return;
        // 놓은 때를 듣지 못할 수도 있다 (창 밖에서 놓았을 때): 누르고 있는지를 그때그때 본다
        if (!buttons) this.#grip = null;
        const grip = this.#grip;
        if (grip) this.#go({ yaw: grip.yaw + (clientX - grip.x) * TURN });
        else if (pointerType === "mouse" && !this.#calm.matches)
          this.#go({
            across: (clientX / innerWidth) * 2 - 1,
            down: (clientY / innerHeight) * 2 - 1,
          });
      },
      { signal },
    );
  }
}
