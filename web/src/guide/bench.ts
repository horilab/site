// 조립 가이드의 3D 한 화면: 단계의 장면을 세우고, 눌러서 움직이고, 손으로 돌려 보고, 가린 것을 투명하게 한다. 화면 라이브러리는
// 모른다: 단추가 보일 것은 `state`에 두고, 나머지는 여기서 바로 그린다.
//
// 그림이 준비되기 전에 부른 것은 적어 두었다가 준비되면 그대로 세운다.

import { createStore } from "zustand/vanilla";

import type { Guide, Step, Vec3 } from "../contract/guide";
import { areaOf } from "../draw/area";
import { Frame } from "../draw/frame";
import { type Eye, type Moment, REST_EYE, type Room } from "../draw/moment";
import type { Theme } from "../draw/palette";
import type { Snap } from "../draw/snaps";
import { type Scenery, Stage } from "../draw/stage";
import { grip } from "./grip";
import { moved, strayed, turned, zoomed } from "./logic/eye";
import { type Label, labelsOf, spotsOf } from "./logic/labels";
import { linesOf, middleOf, type Way, waysOf } from "./logic/lines";
import { roomOf } from "./logic/room";
import { sceneryOf, sectionScenery } from "./logic/scenery";
import { momentAt, still, type Timetable, timetable } from "./logic/time";
import { clamp, type Vec2 } from "./logic/vec";
import type { Walk } from "./logic/walk";
import { Marks } from "./marks";

/** 앞 그림이 사라지는 시간 [ms]: 넘길 때, 움직임에서 정지 그림으로 돌아갈 때 */
const SWAP = 260;
const SETTLE = 380;
/** 멈췄다 움직일 때 첫 장 사이로 치는 시간과, 장 사이의 끝 [초] */
const FIRST_GAP = 1 / 60;
const LONGEST_GAP = 0.05;
/** 기억해 두는 작은 그림의 수 */
const REMEMBERED = 48;

/** 단추와 글이 보고 바뀌는 것 */
export interface Seen {
  /** 첫 그림이 나왔다 */
  drawn: boolean;
  /** 그리지 못한다: 받지 못했거나 이 기계가 3D를 못 그린다 */
  failed: boolean;
  motion: "still" | "playing" | "paused";
  /** 움직임의 어디쯤 (0 ~ 1) */
  share: number;
  /** 투명하게 한 것이 있다 */
  open: boolean;
  /** 정한 자리에서 벗어났다 */
  strayed: boolean;
}
const FRESH: Seen = {
  drawn: false,
  failed: false,
  motion: "still",
  share: 0,
  open: false,
  strayed: false,
};

/** 화면에 비워 둔 자리들 */
export interface Places {
  /** 그림판을 깔 자리 */
  home: HTMLElement;
  /** 그 가운데 그림이 설 자리 */
  spot: HTMLElement;
  /** 끌고 누르는 자리 */
  grab: HTMLElement;
  /** 선과 이름표를 얹을 자리 */
  over: HTMLElement;
}

/** 글 옆의 작은 그림: 몇 번째 쓰는 것, 또는 맞는 모습과 틀린 모습 */
export type Small = number | "right" | "wrong";

interface Wish {
  step: Step;
  small: Small;
  theme: Theme;
  signal: AbortSignal;
  done: (picture: Promise<ImageData>) => void;
}

/** 준비된 그림 */
interface Opened extends Places {
  frame: Frame;
  stage: Stage;
  marks: Marks;
}

export class Bench {
  readonly state = createStore<Seen>()(() => FRESH);

  readonly #guide: Guide;
  readonly #walk: Walk;
  readonly #shapes: Promise<ArrayBuffer>;
  /** 움직임 줄이기를 켠 기기에서는 넘기는 그림이 사라지지 않고 바로 바뀐다 */
  readonly #calm = matchMedia("(prefers-reduced-motion: reduce)");
  #opened: Opened | null = null;

  #theme: Theme = "light";
  #real = false;
  /** 몇 번째 단계 */
  #at = 0;
  /** 차례 화면이면 보고 있는 장 */
  #section: number | null = null;

  #room: Room | null = null;
  /** 마지막으로 맞춘 크기. 같으면 다시 맞추지 않는다 */
  #size = "";
  #table: Timetable | null = null;
  #ways: Way[] = [];
  #labels: Label[] = [];
  /** 이번에 지나가는 선의 가운데 */
  #wires: Vec3 | null = null;

  /** 움직임을 시작하고 지난 시간 [초]. 정지 그림이면 null이다 */
  #time: number | null = null;
  #running = false;
  #last: number | null = null;
  #linger = 0;
  #eye: Eye = REST_EYE;
  #glass: ReadonlySet<string> = new Set();
  #named: { text: string; at: Vec3 } | null = null;
  /** 다음 장에 다시 놓아야 한다 */
  #stale = false;

  /** 바라는 작은 그림들과, 그린 것 */
  #wishes: Wish[] = [];
  #granting = false;
  readonly #pictures = new Map<string, Promise<ImageData>>();
  /** 다음 단계의 것을 미리 바라는 동안. 넘기면 거둔다 */
  #ahead = new AbortController();

  constructor(guide: Guide, walk: Walk, shapes: Promise<ArrayBuffer>) {
    this.#guide = guide;
    this.#walk = walk;
    this.#shapes = shapes;
  }

  /** 화면의 자리에 붙는다. 돌려준 것을 부르면 떠난다 */
  mount(places: Places): () => void {
    let left = new AbortController();
    const start = () => {
      left = new AbortController();
      const { signal } = left;
      const frame = new Frame(places.home);
      // 그래픽 카드를 놓치면 새로 연다
      frame.onLost = () => {
        left.abort();
        start();
      };
      signal.addEventListener("abort", () => {
        this.#close();
        frame.dispose();
      });
      this.#open(places, frame, signal).catch((error: unknown) => {
        if (signal.aborted) return;
        console.error(error);
        this.state.setState({ failed: true });
      });
    };
    start();
    return () => left.abort();
  }

  /** 단계나 차례 화면의 장을 보인다 */
  show(at: number, section: number | null): void {
    if (at === this.#at && section === this.#section) return;
    this.#leave(SWAP);
    this.#ahead.abort();
    this.#at = at;
    this.#section = section;
    this.#halt();
    this.#time = null;
    this.#eye = REST_EYE;
    this.#glass = new Set();
    this.#named = null;
    this.#set();
  }

  /** 이미 조립된 것과 이번 것을 모두 제 색으로 보인다 */
  setReal(real: boolean): void {
    if (real === this.#real) return;
    this.#leave(SWAP);
    this.#real = real;
    this.#set();
  }

  setTheme(theme: Theme): void {
    this.#theme = theme;
    this.#opened?.stage.setTheme(theme);
    this.#touch();
  }

  /** 움직임을 보인다. 보이는 중이면 멈추고, 멈췄으면 이어 간다 */
  play(): void {
    if (this.#section !== null || !this.#table) return;
    const { apart, end } = this.#table;
    if (this.#time === null || this.#time >= end) {
      this.#leave(SWAP);
      this.#time = this.#step.flips ? 0 : apart * 0.4;
      this.#run(true);
    } else this.#run(!this.#running);
  }

  /** 움직임의 이 자리에서 멈춘다 (0 ~ 1) */
  seek(share: number): void {
    if (this.#section !== null || !this.#table) return;
    const { apart, end } = this.#table;
    this.#time = apart + share * (end - apart);
    this.#run(false);
  }

  /** 정지 그림으로 돌아간다 */
  rest(): void {
    if (this.#time === null) return;
    this.#leave(SETTLE);
    this.#halt();
    this.#time = null;
    this.#touch();
  }

  /** 이번 것을 가리는 부품을 투명하게 한다. 이미 투명한 것이 있으면 모두 되돌린다 */
  peel(): void {
    if (!this.#opened || !this.#room || this.#section !== null) return;
    const { stage } = this.#opened;
    const { left, right, top, bottom } = this.#room;
    let ids: string[] = [];
    if (!this.#glass.size) {
      ids = stage.hiding();
      // 가린 것이 없으면 그림 가운데의 맨 앞 것을 연다
      const front = ids.length ? null : stage.pick((left + right) / 2, (top + bottom) / 2);
      if (front && this.#opens(front.id)) ids = [front.id];
    }
    this.#clear(ids);
  }

  /** 정한 자리로 돌아가고, 투명하게 한 것을 되돌린다 */
  reset(): void {
    this.#leave(SWAP);
    this.#eye = REST_EYE;
    this.#named = null;
    this.#clear([]);
  }

  /** 글 옆의 작은 그림. 그리는 동안 그래픽 카드를 놓쳤을 수 있어, 못 그리면 한 번 더 바란다 */
  take(step: Step, small: Small, theme: Theme, signal: AbortSignal): Promise<ImageData> {
    return this.#wish(step, small, theme, signal).catch((error: unknown) => {
      if (signal.aborted) throw error;
      return this.#wish(step, small, theme, signal);
    });
  }

  /** 큰 그림이 먼저 나온 뒤에 틈틈이 그려 준다 */
  #wish(step: Step, small: Small, theme: Theme, signal: AbortSignal): Promise<ImageData> {
    const key = keyOf(step, small, theme);
    const known = this.#pictures.get(key);
    if (known) return this.#remember(key, known);
    return new Promise((done) => {
      this.#wishes.push({ step, small, theme, signal, done });
      this.#grant();
    });
  }

  get #step(): Step {
    return this.#walk.stops[this.#at]!.step;
  }

  async #open(places: Places, frame: Frame, signal: AbortSignal): Promise<void> {
    // 그래픽 카드가 준비되는 동안 모양을 푼다
    const opening = this.#shapes.then((data) =>
      Stage.open(frame.renderer, data, this.#guide.parts),
    );
    const [stage] = await Promise.all([opening, frame.ready]);
    if (signal.aborted) {
      stage.dispose();
      return;
    }
    const marks = new Marks(places.over);
    this.#opened = { ...places, frame, stage, marks };
    marks.onSized = () => this.#draw();
    frame.onFrame = (now) => this.#pass(now);
    frame.onRatio = () => this.#fit();
    frame.onDrawn = () => {
      performance.mark("site:drawn");
      this.state.setState({ drawn: true });
    };
    frame.onFinished = () => this.#foresee();
    const watch = new ResizeObserver(() => this.#fit());
    watch.observe(places.home);
    watch.observe(places.spot);
    signal.addEventListener("abort", () => watch.disconnect());
    grip(places.grab, this.#hand, signal);

    stage.setTheme(this.#theme);
    this.#set();
    frame.show(stage);
    this.#grant();
  }

  #close(): void {
    this.#halt();
    this.#ahead.abort();
    this.#opened?.marks.dispose();
    this.#opened?.stage.dispose();
    this.#opened = null;
    this.#size = "";
    this.#granting = false;
    this.state.setState(FRESH);
  }

  /** 지금 그림을 떠 둔다. 다음 그림 위에서 사라진다 */
  #leave(length: number): void {
    if (!this.#calm.matches) this.#opened?.stage.leave(length);
  }

  /** 단계나 장의 장면을 세운다 */
  #set(): void {
    if (this.#opened) {
      const { stage, marks } = this.#opened;
      const step = this.#section === null ? this.#step : null;
      stage.set(this.#scenery());
      stage.setGlass(this.#glass);
      this.#table = step && timetable(step);
      this.#ways = step ? waysOf(step, stage) : [];
      this.#labels = step ? labelsOf(step) : [];
      this.#wires = step?.wires?.length ? middleOf(step.wires.map((id) => stage.box(id))) : null;
      this.#fit();
      marks.set(this.#labels);
    }
    this.#touch();
  }

  #scenery(): Scenery {
    if (this.#section !== null) return sectionScenery(this.#walk, this.#section, this.#guide);
    const before = this.#walk.stops[this.#at - 1]?.step ?? null;
    return sceneryOf(this.#step, before, this.#real);
  }

  /** 창과 비워 둔 자리의 크기를 따라간다 */
  #fit(): void {
    if (!this.#opened) return;
    const { home, spot, stage, frame } = this.#opened;
    const area = areaOf(home, spot);
    if (!area) return;
    const scale = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
    const room = roomOf(area, scale, this.#section !== null);
    const size = JSON.stringify([room, frame.ratio]);
    if (size === this.#size) return;
    this.#size = size;
    this.#room = room;
    stage.resize(room, frame.ratio);
    this.#touch();
  }

  /** 바뀐 것이 있다: 단추에 알리고 다음 장에 다시 놓는다 */
  #touch(): void {
    const { apart = 0, end = 1 } = this.#table ?? {};
    const time = this.#time;
    this.state.setState({
      motion: time === null ? "still" : this.#running || this.#linger ? "playing" : "paused",
      share: time === null ? 0 : clamp((time - apart) / (end - apart)),
      open: this.#glass.size > 0,
      strayed: strayed(this.#eye),
    });
    this.#stale = true;
    this.#opened?.frame.changed();
  }

  /** 한 장을 그리기 바로 앞. 움직이는 중이면 참이다 */
  #pass(now: number): boolean {
    const moving = this.#running;
    if (moving) this.#advance(now);
    if (this.#stale) {
      this.#stale = false;
      this.#opened!.stage.place(this.#moment(), this.#eye);
      this.#draw();
    }
    return moving;
  }

  #advance(now: number): void {
    const { end, rest } = this.#table!;
    const gap = this.#last === null ? FIRST_GAP : (now - this.#last) / 1000;
    this.#last = now;
    this.#time = Math.min(end, this.#time! + Math.min(gap, LONGEST_GAP));
    if (this.#time === end) {
      // 다 된 모습을 잠깐 보이고 정지 그림으로 돌아간다
      this.#running = false;
      this.#linger = window.setTimeout(() => this.rest(), (rest - end) * 1000);
    }
    this.#touch();
  }

  #run(running: boolean): void {
    this.#halt();
    this.#running = running;
    this.#touch();
  }

  #halt(): void {
    clearTimeout(this.#linger);
    this.#linger = 0;
    this.#running = false;
    this.#last = null;
  }

  #moment(): Moment {
    const step = this.#step;
    if (this.#time === null || !this.#table) return still(step);
    return momentAt(step, this.#table, this.#time);
  }

  /** 선과 이름표를 지금 그림에 맞춰 놓는다 */
  #draw(): void {
    if (!this.#opened || !this.#room) return;
    const { stage, marks } = this.#opened;
    const project = (point: Vec3) => stage.project(point);
    marks.name(this.#named?.text ?? null, this.#named ? project(this.#named.at) : undefined);
    if (this.#section !== null) {
      marks.draw([], []);
      return;
    }
    const step = this.#step;
    const now = { still: this.#time === null, moment: this.#moment() };
    const screen = { project, perPixel: stage.perPixel, room: this.#room };
    marks.draw(
      linesOf(step, this.#ways, now, screen),
      spotsOf(step, this.#labels, marks.sizes, now, screen, this.#wires),
    );
  }

  readonly #hand = {
    turn: (by: Vec2) => {
      if (this.#opened) this.#look(turned(this.#eye, by, this.#opened.stage.tilts));
    },
    // 차례 화면에서는 돌려 보기만 한다: 휠은 장을 넘긴다
    move: (by: Vec2) => {
      if (this.#section === null) this.#look(moved(this.#eye, by));
    },
    zoom: (times: number, [x, y]: Vec2) => {
      if (this.#section !== null || !this.#room) return;
      const { left, right, top, bottom } = this.#room;
      this.#look(zoomed(this.#eye, times, [x - (left + right) / 2, y - (top + bottom) / 2]));
    },
    /** 맨 앞의 것이 투명해지고 이름이 뜬다. 빈 곳을 누르면 모두 돌아온다 */
    tap: ([x, y]: Vec2) => {
      if (this.#section !== null || !this.#opened) return;
      const hit = this.#opened.stage.pick(x, y);
      const name = hit && this.#guide.parts.find(({ id }) => id === hit.id)?.name;
      this.#named = hit && name ? { text: name, at: hit.at } : null;
      if (!hit) this.#clear([]);
      else this.#clear(this.#opens(hit.id) ? [...this.#glass, hit.id] : this.#glass);
    },
  };

  #look(eye: Eye): void {
    this.#eye = eye;
    this.#touch();
  }

  /** 투명하게 할 수 있는 것: 이미 서 있는 부품. 선은 가늘어 그대로 둔다 */
  #opens(id: string): boolean {
    const part = this.#guide.parts.find((one) => one.id === id);
    return this.#step.placed.includes(id) && !part?.grows;
  }

  /** 이 부품들만 투명하게 한다 */
  #clear(ids: Iterable<string>): void {
    this.#glass = new Set(ids);
    this.#opened?.stage.setGlass(this.#glass);
    this.#touch();
  }

  /** 바라는 작은 그림을 틈마다 하나씩 그린다 */
  #grant(): void {
    this.#wishes = this.#wishes.filter(({ signal }) => !signal.aborted);
    if (this.#granting || !this.#wishes.length || !this.#opened) return;
    const { frame, stage } = this.#opened;
    this.#granting = true;
    frame.later(() => {
      this.#granting = false;
      const wish = this.#wishes.find(({ signal }) => !signal.aborted);
      if (!wish) return;
      this.#wishes = this.#wishes.filter((other) => other !== wish);
      const { step, small, theme, done } = wish;
      const key = keyOf(step, small, theme);
      const picture = this.#pictures.get(key) ?? stage.snap(snapOf(step, small), theme);
      picture.catch(() => this.#pictures.delete(key));
      done(this.#remember(key, picture));
      this.#grant();
    });
  }

  /** 가장 최근에 본 것들만 남긴다 */
  #remember(key: string, picture: Promise<ImageData>): Promise<ImageData> {
    this.#pictures.delete(key);
    this.#pictures.set(key, picture);
    for (const old of this.#pictures.keys()) {
      if (this.#pictures.size <= REMEMBERED) break;
      this.#pictures.delete(old);
    }
    return picture;
  }

  /** 다 그렸으면 다음 단계의 작은 그림을 미리 그려 둔다: 넘기면 글과 같이 뜬다 */
  #foresee(): void {
    const next = this.#walk.stops[this.#at + 1]?.step;
    if (this.#section !== null || !next) return;
    const smalls: Small[] = [...next.uses.keys(), ...(next.compare ? SIDES : [])];
    this.#ahead = new AbortController();
    // 그리지 못한 것은 여기서 알리지 않는다: 그 단계를 열면 다시 그리고, 그때도 안 되면 알린다
    for (const small of smalls)
      this.take(next, small, this.#theme, this.#ahead.signal).catch(() => undefined);
  }
}

const keyOf = (step: Step, small: Small, theme: Theme) => `${theme}/${step.id}/${small}`;

function snapOf(step: Step, small: Small): Snap {
  return typeof small === "number"
    ? { kind: "use", step, use: step.uses[small]! }
    : { kind: "compare", compare: step.compare!, wrong: small === "wrong" };
}

/** 틀린 모습을 먼저 보인다 */
export const SIDES = ["wrong", "right"] as const;
