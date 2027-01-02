// 메인의 로봇들을 받아 세우고, 고른 것으로 넘기고, 가리키는 곳을 따라 움직인다. 화면 라이브러리는 모른다.
//
// 보이는 로봇부터 받아 바로 세우고 나머지는 그 뒤에 하나씩 받는다. 값이 갈 곳에 다 오면 아무것도 그리지 않고, 그때 보이는 로봇의
// 가이드를 미리 받아 둔다.

import type { Robot } from "../contract/index";
import type { Model, Stance } from "../contract/model";
import { loadGuide, loadModel } from "../data/bundle";
import { areaOf } from "../draw/area";
import { Frame } from "../draw/frame";
import { Studio } from "../draw/studio";
import { guideOf } from "./logic/items";
import { approach, Body, type Motion } from "./logic/motion";

/** 끌어서 돌리는 빠르기 [rad / 화면 칸]와, 손을 뗀 뒤 그 빠르기로 더 도는 시간 [ms] */
const TURN = 0.008;
const COAST = 160;
/** 마지막으로 끈 때에서 이만큼 지나 떼면 멈췄다 뗀 것이다 [ms] */
const PAUSE = 60;
/** 손가락이 로봇의 손을 가리지 않게, 손가락보다 이만큼 위를 따라간다 [화면 칸] */
const ABOVE = 56;
/** 멈췄다 움직일 때 첫 장 사이로 치는 시간과, 장 사이의 끝 [초] */
const FIRST_GAP = 1 / 60;
const LONGEST_GAP = 0.05;

const ARRIVED: Motion = { yaw: 0, night: 0, turned: 1 };

export interface Opening {
  robots: Robot[];
  /** 처음 보일 로봇. null이면 모두 모인다 */
  shown: string | null;
  dark: boolean;
}

/** 들인 로봇 하나와 갈 모습 */
interface Cast {
  model: Model;
  body: Body;
  goal: Stance;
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
  readonly #casts = new Map<string, Cast>();
  /** 가리키는 자리 [화면 칸]. 없으면 로봇은 제 모습으로 선다 */
  #pointer: readonly [number, number] | null = null;
  /** 끌기 시작한 자리와 그때의 각도. 끄는 동안 로봇은 그 모습 그대로 돈다 */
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
      this.#casts.set(robot.id, { model, body: bodyOf(model), goal: model.stand });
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
    this.#now = { ...this.#goal, night: this.#now.night, turned: 0 };
    for (const cast of this.#visible()) cast.body = bodyOf(cast.model);
    this.#studio?.show(this.#shown);
    this.#go({});
    this.#follow();
  }

  #visible(): Cast[] {
    return [...this.#casts.values()].filter(
      ({ model }) => this.#shown === null || this.#shown === model.robot,
    );
  }

  /** 가리키는 곳을 따라갈 모습을 새로 정한다 */
  #follow(): void {
    if (this.#grip) return;
    for (const cast of this.#visible()) {
      const { model, body } = cast;
      const to = this.#pointer && !this.#calm.matches;
      cast.goal = (to && this.#studio?.toward(model.robot, this.#pointer!)) || model.stand;
      if (this.#calm.matches) body.rest(cast.goal);
    }
    this.#pose();
    this.frame.changed();
  }

  #point(at: readonly [number, number] | null): void {
    this.#pointer = at;
    this.#follow();
  }

  #go(goal: Partial<Motion>): void {
    this.#goal = { ...this.#goal, ...goal };
    if (this.#calm.matches) this.#now = this.#goal;
    this.#pose();
    this.frame.changed();
  }

  #step(now: number): boolean {
    const since = this.#last === null ? FIRST_GAP : (now - this.#last) / 1000;
    const gap = Math.min(since, LONGEST_GAP);
    const next = approach(this.#now, this.#goal, gap);
    let moving = next !== null;
    for (const { model, body, goal } of this.#visible()) {
      // 관절이 있으면 손목이 먼저 돌아보고, 통째로 선 것은 갈 모습에 이미 든 것이다
      const lead = model.joints?.length ? model.across : null;
      if (body.step(goal, lead, gap)) moving = true;
    }
    this.#last = moving ? now : null;
    const spun = next && next.yaw !== this.#now.yaw;
    this.#now = next ?? this.#now;
    if (moving) this.#pose();
    // 돌아선 만큼 손이 갈 자리가 달라진다
    if (spun) this.#follow();
    return moving;
  }

  #pose(): void {
    const { yaw, night, turned } = this.#now;
    const stances = this.#visible().map(({ model, body }) => [model.robot, body.stance] as const);
    this.#studio?.pose(new Map(stances), yaw);
    this.#studio?.dim(night);
    this.#studio?.turn(turned, this.#way);
  }

  #place(): void {
    const area = areaOf(this.#home, this.#spot);
    if (!this.#studio || !area) return;
    this.#studio.resize(area, this.frame.ratio);
    this.#follow();
    this.frame.changed();
  }

  /**
   * 마우스: 가리키는 곳을 따라가고, 누르고 끌면 돈다. 손가락: 하나를 대면 그 손가락을 따라가고, 둘로 밀면 돈다. 손가락을 떼거나
   * 마우스가 창을 나가면 제 모습으로 돌아간다
   */
  #listen(): void {
    const { signal } = this.#left;
    const spot = this.#spot;
    /** 누르고 있는 것들의 가로 자리 */
    const held = new Map<number, number>();
    const middle = () => [...held.values()].reduce((sum, x) => sum + x, 0) / held.size;
    /** 도는 빠르기 [rad/ms]와 마지막으로 돌린 때 */
    let [speed, last] = [0, 0];
    const grip = (mouse: boolean) => {
      const turning = held.size > (mouse ? 0 : 1);
      this.#grip = turning ? { x: middle(), yaw: this.#goal.yaw } : null;
      speed = 0;
    };
    const point = (mouse: boolean, x: number, y: number) => {
      const { left, top } = this.#home.getBoundingClientRect();
      this.#point([x - left, y - top - (mouse ? 0 : ABOVE)]);
    };

    spot.addEventListener(
      "pointerdown",
      ({ clientX, clientY, pointerId, pointerType, button }) => {
        if (button) return;
        const mouse = pointerType === "mouse";
        held.set(pointerId, clientX);
        spot.setPointerCapture(pointerId);
        if (!mouse && held.size === 1) point(mouse, clientX, clientY);
        grip(mouse);
      },
      { signal },
    );
    addEventListener(
      "pointermove",
      ({ clientX, clientY, pointerId, pointerType, buttons, timeStamp }) => {
        const mouse = pointerType === "mouse";
        // 놓은 때를 듣지 못할 수도 있다 (창 밖에서 놓았을 때): 누르고 있는지를 그때그때 본다
        if (!buttons && held.delete(pointerId)) grip(mouse);
        if (held.has(pointerId)) held.set(pointerId, clientX);
        if (this.#grip) {
          const yaw = this.#grip.yaw + (middle() - this.#grip.x) * TURN;
          const now = (yaw - this.#goal.yaw) / Math.max(1, timeStamp - last);
          [speed, last] = [(speed + now) / 2, timeStamp];
          this.#go({ yaw });
        } else if (mouse || held.has(pointerId)) point(mouse, clientX, clientY);
      },
      { signal },
    );
    for (const end of ["pointerup", "pointercancel"] as const)
      spot.addEventListener(
        end,
        ({ pointerId, pointerType, timeStamp }) => {
          if (!held.delete(pointerId)) return;
          const coast = this.#grip && timeStamp - last < PAUSE ? speed * COAST : 0;
          grip(pointerType === "mouse");
          if (coast && !this.#grip) this.#go({ yaw: this.#goal.yaw + coast });
          if (pointerType !== "mouse" && !held.size) this.#point(null);
        },
        { signal },
      );
    document.documentElement.addEventListener("pointerleave", () => this.#point(null), { signal });
  }
}

/** 들어올 때의 모습으로 선 몸 */
const bodyOf = ({ enter, joints = [] }: Model) => new Body(enter, joints.length);
