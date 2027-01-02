// 조립 가이드 한 화면의 그림. 단계 하나의 장면을 세우고(set), 순간마다 놓고(place), 겹쳐 그린다(first, more).
// 만든 그래픽 자료는 모두 장부(bag)에 있고, 화면을 떠날 때 dispose 하나로 치운다.

import {
  Group,
  Matrix4,
  Mesh,
  Raycaster,
  type RenderTarget,
  Scene,
  Vector2,
  Vector3,
  type WebGPURenderer,
} from "three/webgpu";

import type { Part, Step, Vec3, View } from "../contract/guide";
import { Bag } from "./bag";
import { type Aim, aimAt, between, Lens, tiltsAt } from "./camera";
import { Easel, type Sheet } from "./easel";
import type { Drawing } from "./frame";
import { Gear } from "./gear";
import { Inks } from "./ink";
import { type Eye, type Moment, REST_EYE, type Room } from "./moment";
import { Outline } from "./outline";
import { colorOf, LINES, type Theme, type Tone } from "./palette";
import { Parts } from "./parts";
import { Fades, Leaving, Present } from "./present";
import { hiding, nose, span } from "./search";
import { readShapes, type Shapes } from "./shapes";
import { type Snap, Snaps } from "./snaps";

/** 정지 그림 한 장에 겹치는 수 */
const FULL = 24;
/** 바뀐 바로 그 장에 겹치는 수와, 그 뒤로 장마다 더하는 수 */
const QUICK = 16;
const MORE = 4;

/** 세울 장면 */
export interface Scenery {
  /** 서 있는 부품과 칠하는 법 */
  placed: ReadonlyMap<string, Tone>;
  /** 이번에 움직이는 것. 차례 화면에는 없다 */
  step: Step | null;
  /** 이번 것을 칠하는 법 */
  moving: Tone;
  /** 띠의 폭 [화면 칸, 배율을 곱하기 전] */
  band: number;
  view: View;
  /** 뒤집는 단계에서 앞 단계의 보는 쪽 */
  from: View | null;
}

/** 같이 움직이는 묶음 하나 */
interface Mover {
  /** 묶음의 자리. 화살이 여기에 달려 있고, 부품은 덩어리 안에서 이 자리로 옮긴다 */
  group: Group;
  parts: string[];
  arrows: { group: Group; at: Vector3; axis: Vector3 }[];
}

export class Stage implements Drawing {
  readonly #renderer: WebGPURenderer;
  readonly #bag: Bag;
  readonly #scene = new Scene();
  readonly #root = new Group();
  /** 부품이 아닌 것: 공구와 화살 */
  readonly #movers = new Group();
  readonly #glassScene = new Scene();
  readonly #glassRoot = new Group();
  readonly #lens = new Lens();
  readonly #inks: Inks;
  readonly #easel: Easel;
  readonly #parts: Parts;
  readonly #gear: Gear;
  readonly #outline: Outline;
  readonly #present: Present;
  readonly #leaving: Leaving;
  readonly #snaps: Snaps;
  readonly #fades = new Fades();
  readonly #glassMeshes = new Map<string, Mesh>();

  #room: Room | null = null;
  #theme: Theme = "light";
  #scenery: Scenery | null = null;
  #moving: Mover[] = [];
  #growing: readonly string[] = [];
  #tool: Group | null = null;
  #glass: ReadonlySet<string> = new Set();
  #aim: { from: Aim | null; to: Aim } | null = null;
  /** 세계의 자리에서 화면의 자리로 (-1 ~ 1) */
  readonly #toScreen = new Matrix4();
  #eye: Eye = REST_EYE;
  #moment: Moment | null = null;
  #whole = false;
  #drawn = 0;

  /** GLB를 풀어 그림 하나를 연다 */
  static async open(renderer: WebGPURenderer, data: ArrayBuffer, parts: Part[]): Promise<Stage> {
    return new Stage(renderer, await readShapes(data, parts), new Bag());
  }

  private constructor(renderer: WebGPURenderer, shapes: Shapes, bag: Bag) {
    this.#renderer = renderer;
    this.#bag = bag;
    for (const root of [this.#root, this.#glassRoot]) root.matrixAutoUpdate = false;
    this.#scene.add(this.#root);
    this.#root.add(this.#movers);
    this.#glassScene.add(this.#glassRoot);
    this.#inks = new Inks(bag);
    this.#easel = new Easel(renderer, bag);
    this.#parts = new Parts(shapes, this.#inks, bag);
    this.#root.add(this.#parts.batch);
    this.#gear = new Gear(this.#inks, bag);
    this.#outline = new Outline(renderer, this.#easel.picture, this.#fades, bag);
    this.#present = new Present(renderer, this.#easel.picture, this.#fades, bag);
    this.#leaving = new Leaving(renderer, bag);
    this.#snaps = new Snaps(renderer, this.#parts, this.#gear, this.#inks, bag);
  }

  dispose(): void {
    this.#bag.dispose();
  }

  /** 창의 크기와 그림의 자리. ratio는 화면 한 칸에 든 그림판의 칸이다 */
  resize(room: Room, ratio: number): void {
    this.#room = room;
    const [width, height] = [Math.floor(room.width * ratio), Math.floor(room.height * ratio)];
    this.#easel.size(width, height);
    this.#leaving.size(width, height);
    this.#outline.size(room.width, room.height, ratio);
    this.#drawn = 0;
    this.#stroke = Math.max(1, Math.round(ratio * room.scale));
    this.#fades.set(room);
    this.#aimAgain();
  }
  #stroke = 1;

  setTheme(theme: Theme): void {
    this.#theme = theme;
    const lines = LINES[theme];
    this.#inks.setCap(lines.cap);
    this.#easel.setLines(lines);
    this.#outline.setLines(lines);
    this.#paint();
  }

  /** 한 번에 다 겹쳐 그리나 (그림을 찍을 때) */
  setWhole(whole: boolean): void {
    this.#whole = whole;
  }

  /** 장면을 세운다. 앞 장면의 것은 치운다 */
  set(scenery: Scenery): void {
    this.#scenery = scenery;
    this.#clear();
    const { step, placed } = scenery;
    for (const id of placed.keys()) this.#parts.show(id, true);
    if (step) this.#setStep(step);
    this.#paint();
    const piece = (id: string) => this.#parts.piece(id);
    this.#outline.set({
      movers: this.#moving.map(({ group, parts }) => ({ from: group, parts: parts.map(piece) })),
      wires: this.#growing.map(piece),
      tool: this.#tool,
    });
    this.#aimAgain();
  }

  /** 부품을 투명하게 한다 (테두리만 남는다) */
  setGlass(ids: ReadonlySet<string>): void {
    this.#glassRoot.clear();
    this.#glass = new Set(ids);
    for (const [id, tone] of this.#scenery?.placed ?? []) {
      const { look, grows } = this.#parts.part(id);
      if (grows) continue;
      this.#parts.show(id, !ids.has(id));
      if (!ids.has(id)) continue;
      let mesh = this.#glassMeshes.get(id);
      if (!mesh) this.#glassMeshes.set(id, (mesh = new Mesh(this.#parts.piece(id))));
      mesh.material = this.#inks.of(colorOf(look, tone, this.#theme));
      mesh.frustumCulled = false;
      this.#glassRoot.add(mesh);
    }
  }

  /** 이 순간의 자리에 놓는다 */
  place(moment: Moment, eye: Eye = REST_EYE): void {
    this.#moment = moment;
    this.#eye = eye;
    const step = this.#scenery?.step;
    if (!step || !this.#aim || !this.#room) {
      this.#look(1);
      return;
    }
    this.#moving.forEach((mover, i) => this.#placeMover(mover, step, i, moment));
    for (const id of this.#growing) this.#parts.grow(id, moment.grown);
    if (this.#tool && step.tool) {
      this.#tool.visible = moment.tool !== null;
      const turn = step.tool.turns[moment.tool?.turn ?? 0];
      if (moment.tool && turn) {
        const axis = vector(turn.axis);
        const arm = vector(turn.zero).applyAxisAngle(axis, (moment.tool.angle * Math.PI) / 180);
        const side = new Vector3().crossVectors(axis, arm);
        this.#tool.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(arm, side, axis));
        this.#tool.position.copy(vector(turn.at)).addScaledVector(axis, moment.tool.lift);
      }
    }
    this.#look(moment.turned);
  }

  /** 지금 그림을 떠 둔다. 다음 그림부터 그 위에서 length [ms] 동안 사라진다. 장면을 바꾸기 앞에 부른다 */
  leave(length: number): void {
    if (!length || !this.#drawn) return;
    this.#lay(this.#leaving.picture);
    this.#leaving.begin(length);
  }

  first(share: number): void {
    this.#drawn = 0;
    this.#shots(this.#whole ? FULL : Math.ceil(QUICK * share));
    this.#stamp();
    this.#show();
  }

  more(): void {
    this.#shots(Math.min(MORE, FULL - this.#drawn));
    this.#show();
  }

  get finished(): boolean {
    return this.#drawn >= FULL && !this.#leaving.stays;
  }

  /** 세계의 자리가 화면의 어디인가 [화면 칸] */
  project(point: Vec3): [number, number] {
    if (!this.#room) return [0, 0];
    const at = vector(point).applyMatrix4(this.#toScreen);
    return [((at.x + 1) / 2) * this.#room.width, ((1 - at.y) / 2) * this.#room.height];
  }

  /** 화면 한 칸이 몇 mm인가 */
  get perPixel(): number {
    return this.#lens.perPixel;
  }

  /** 정한 자리에서 위아래로 돌릴 수 있는 끝 [rad] */
  get tilts(): [number, number] {
    return this.#aim ? tiltsAt(this.#aim.to) : [0, 0];
  }

  /** 부품의 둘레 상자 */
  box(id: string): { min: Vec3; max: Vec3 } {
    const { min, max } = this.#parts.box(id);
    return { min: min.toArray(), max: max.toArray() };
  }

  /** 묶음이 out을 따라 어디서 어디까지인가 (search.ts) */
  span(ids: readonly string[], out: Vec3): [number, number] {
    return span(this.#parts, ids, out);
  }

  /** 묶음의 앞쪽 끝이 있는 자리 (search.ts) */
  nose(ids: readonly string[], middle: Vec3, out: Vec3): Vec3 {
    return nose(this.#parts, ids, middle, out);
  }

  /** 이번 것이 들어갈 자리를 가리는 부품들 */
  hiding(): string[] {
    const { step, placed } = this.#scenery ?? {};
    if (!step || !placed) return [];
    const ids = [...step.moves.flatMap(({ parts }) => parts), ...(step.wires ?? [])];
    this.#scene.updateMatrixWorld();
    const can = (id: string) => placed.has(id) && !this.#parts.part(id).grows;
    return hiding(this.#parts, ids, this.#lens.camera.position, can);
  }

  /** 글 옆의 작은 그림. 그리개를 같이 쓰므로 큰 그림을 그리지 않는 틈에 부른다 */
  snap(what: Snap, theme: Theme): Promise<ImageData> {
    return this.#snaps.take(what, theme);
  }

  /** 화면의 한 자리에서 맨 앞에 있는 부품과 그 자리 */
  pick(x: number, y: number): { id: string; at: Vec3 } | null {
    if (!this.#room) return null;
    const { width, height } = this.#room;
    const ray = new Raycaster();
    this.#scene.updateMatrixWorld();
    ray.setFromCamera(
      new Vector2((x / width) * 2 - 1, 1 - (y / height) * 2),
      this.#lens.steady(this.#room),
    );
    // 공구와 화살이 앞에 있으면 아무것도 누르지 않은 것이다
    const [hit] = ray.intersectObjects([this.#parts.batch, this.#movers], true);
    const id = hit && this.#parts.idOf(hit);
    if (!hit || !id) return null;
    return { id, at: hit.point.applyMatrix4(this.#root.matrix.clone().invert()).toArray() };
  }

  /** 장부에 적힌 수 (되풀이 검사가 본다) */
  get kept(): number {
    return this.#bag.size;
  }

  #clear(): void {
    this.#parts.clear();
    this.#movers.clear();
    this.#glassRoot.clear();
    this.#glass = new Set();
    this.#moving = [];
    this.#growing = [];
    this.#tool = null;
  }

  #setStep(step: Step): void {
    this.#moving = step.moves.map(({ parts, along = [] }) => {
      return { group: new Group(), parts: [...parts, ...along], arrows: [] };
    });
    this.#growing = step.wires ?? [];
    for (const id of this.#own()) this.#parts.show(id, true);
    let count = 0;
    for (const mark of step.marks ?? []) {
      if (mark.kind !== "push") continue;
      const [at, axis] = [vector(mark.at), vector(mark.axis)];
      const group = this.#gear.arrow(count++, mark.radius, axis);
      group.position.copy(at);
      const mover = this.#moving[mark.moves ?? -1];
      (mover?.group ?? this.#movers).add(group);
      mover?.arrows.push({ group, at, axis });
    }
    if (step.tool) this.#tool = this.#gear.tool(step.tool);
    for (const { group } of this.#moving) this.#movers.add(group);
    if (this.#tool) this.#movers.add(this.#tool);
  }

  /** 이번 부품 전부 */
  #own(): string[] {
    return [...this.#moving.flatMap(({ parts }) => parts), ...this.#growing];
  }

  #paint(): void {
    if (!this.#scenery) return;
    const { placed, moving } = this.#scenery;
    const paint = (id: string, tone: Tone) =>
      this.#parts.paint(id, colorOf(this.#parts.part(id).look, tone, this.#theme));
    for (const [id, tone] of placed) paint(id, tone);
    for (const id of this.#own()) paint(id, moving);
    if (this.#glass.size) this.setGlass(this.#glass);
  }

  #aimAgain(): void {
    if (!this.#scenery || !this.#room) return;
    const { view, from } = this.#scenery;
    this.#aim = { to: aimAt(view, this.#room), from: from ? aimAt(from, this.#room) : null };
    if (this.#moment) this.place(this.#moment, this.#eye);
  }

  #look(turned: number): void {
    if (!this.#aim || !this.#room) return;
    const { from, to } = this.#aim;
    this.#lens.set(from && turned < 1 ? between(from, to, turned) : to, this.#eye, this.#room);
    for (const root of [this.#root, this.#glassRoot]) {
      root.matrix.copy(this.#lens.placed);
      root.matrixWorldNeedsUpdate = true;
    }
    const { projectionMatrix, matrixWorldInverse } = this.#lens.steady(this.#room);
    this.#toScreen
      .multiplyMatrices(projectionMatrix, matrixWorldInverse)
      .multiply(this.#lens.placed);
  }

  /** 묶음 하나: 남은 길만큼 물러난 자리에, 나사면 조인 만큼 돌려서 */
  #placeMover(mover: Mover, step: Step, i: number, moment: Moment): void {
    const now = moment.moves[i];
    const move = step.moves[i];
    if (!now || !move) return;
    const away = vector(now.away);
    const turn = step.tool?.turns.find((t) => t.moves === i);
    const { group } = mover;
    if (turn) {
      const at = vector(turn.at);
      group.quaternion.setFromAxisAngle(vector(turn.axis), -now.spun);
      group.position.copy(at).sub(at.clone().applyQuaternion(group.quaternion)).add(away);
    } else {
      group.quaternion.identity();
      group.position.copy(away);
    }
    group.updateMatrix();
    for (const id of mover.parts) this.#parts.move(id, group.matrix);
    for (const arrow of mover.arrows) {
      arrow.group.position.copy(arrow.at).addScaledVector(arrow.axis, now.press);
    }
  }

  #shots(count: number): void {
    if (!this.#room) return;
    const { width, height } = this.#room;
    const sheet: Sheet = {
      width,
      height,
      offset: this.#lens.offset,
      stroke: this.#stroke,
      perDepth: this.#lens.perDepth,
      perPixel: this.#lens.perPixel,
    };
    const glass = this.#glass.size ? this.#glassScene : null;
    for (let k = 0; k < count; k++) {
      this.#easel.shot(this.#scene, this.#lens.camera, this.#drawn++, sheet, glass);
    }
  }

  /** 이번 것의 띠를 찍는다 */
  #stamp(): void {
    if (!this.#room || !this.#scenery?.step) return;
    const camera = this.#lens.steady(this.#room);
    // 가리는 것은 서 있는 부품뿐이다
    const solid = () => {
      this.#movers.visible = false;
      this.#parts.drawDepth(this.#own(), () => this.#renderer.render(this.#scene, camera));
      this.#movers.visible = true;
    };
    const { moves = [], grown = 1 } = this.#moment ?? {};
    const entered = moves.map((move) => move.entered);
    this.#outline.shot(solid, camera, this.#root.matrix, entered, grown);
  }

  #show(): void {
    this.#lay(null);
    this.#leaving.show(performance.now());
  }

  /** 겹친 그림과 띠를 올린다. to가 null이면 화면이다 */
  #lay(to: RenderTarget | null): void {
    if (!this.#room || !this.#scenery) return;
    this.#present.show(this.#glass.size ? this.#easel.glass : null, to);
    if (this.#scenery.step) this.#outline.show(this.#scenery.band * this.#room.scale, to);
  }
}

function vector(v: Vec3): Vector3 {
  return new Vector3(...v);
}
