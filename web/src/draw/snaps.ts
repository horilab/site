// 글 옆의 작은 그림: 이번에 쓰는 것 하나, 맞는 모습과 틀린 모습.
//
// 큰 그림의 그리개로 그려 점으로 돌려준다. 작은 그림마다 그리개를 따로 두면 부품의 모양을 그래픽 카드에 다시 올려야 하고, 한 쪽에
// 열 수 있는 그리개의 수도 정해져 있다.

import { max, screenUV, texture, vec4 } from "three/tsl";
import {
  Box3,
  BufferGeometry,
  Euler,
  Group,
  type Material,
  MathUtils,
  Matrix4,
  Mesh,
  NoBlending,
  NodeMaterial,
  PerspectiveCamera,
  QuadMesh,
  RenderTarget,
  Scene,
  Vector3,
  WebGLCoordinateSystem,
  type WebGPURenderer,
} from "three/webgpu";

import type { Compare, Step, Use, Wrong } from "../contract/guide";
import type { Bag } from "./bag";
import { turnOf } from "./camera";
import { Easel, type Sheet } from "./easel";
import type { Gear } from "./gear";
import type { Inks } from "./ink";
import { COMPARED, colorOf, GEAR, LINES, type Theme } from "./palette";
import type { Parts } from "./parts";
import { OVER } from "./pile";

/** 작은 그림 하나 */
export type Snap =
  { kind: "use"; use: Use; step: Step } | { kind: "compare"; compare: Compare; wrong: boolean };

interface Size {
  width: number;
  height: number;
}
/** 작은 그림의 크기 [칸] */
export const SNAP: Record<Snap["kind"], Size> = {
  use: { width: 232, height: 200 },
  compare: { width: 280, height: 280 },
};
/** 겹치는 수와 선의 굵기 [칸] */
const SHOTS = 16;
const STROKE = 2;
/** 앞의 것이 커 보이지 않게 아주 멀리서 좁게 본다 [도]. 그때 눈까지의 거리는 그림 높이의 반의 몇 배인가 */
const NARROW = 1;
const AWAY = 1 / Math.tan(MathUtils.degToRad(NARROW / 2));

/** 쓰는 것을 비추는 쪽 */
const FROM = new Vector3(0.55, -1, 0.75).normalize();
const UP = new Vector3(0, 0, 1);
/** 공구를 뉘어 놓는 자세 */
const LAID_DOWN = new Euler(Math.PI, 0, 0.4);
/** 그림의 가장자리에 두는 여유 [배]. 나사끼리는 크기를 견줄 수 있게 이보다 가까이서 보지 않는다 [mm] */
const ROOM = { part: 1.06, tool: 1.06, screw: 1.08, nut: 1.7 } as const;
const SCREW_LEAST = 12;
/** 크기를 잴 때 부품마다 보는 점의 수 */
const POINTS = 900;

export class Snaps {
  readonly #renderer: WebGPURenderer;
  readonly #parts: Parts;
  readonly #gear: Gear;
  readonly #inks: Inks;
  readonly #easel: Easel;
  readonly #scene = new Scene();
  readonly #things = new Group();
  readonly #camera = new PerspectiveCamera(NARROW);
  /** 다시 쓰는 그물. 재질마다 따로 모아 둔다 */
  readonly #pools = new Map<Material, Mesh[]>();
  /** 읽어 갈 판과 거기에 옮기는 네모 */
  readonly #sheet: RenderTarget;
  readonly #quad: QuadMesh;

  constructor(renderer: WebGPURenderer, parts: Parts, gear: Gear, inks: Inks, bag: Bag) {
    this.#renderer = renderer;
    this.#parts = parts;
    this.#gear = gear;
    this.#inks = inks;
    this.#scene.add(this.#things);
    this.#easel = new Easel(renderer, bag);
    this.#sheet = bag.keep(new RenderTarget(1, 1, { depthBuffer: false }));
    // 그림은 색에 투명한 정도를 곱해 두었고, 캔버스는 곱하지 않은 색을 받는다
    const drawn = texture(this.#easel.picture).sample(screenUV).toVar();
    const fragmentNode = vec4(drawn.rgb.div(max(drawn.a, 1 / 255)), drawn.a);
    const material = bag.keep(new NodeMaterial());
    this.#quad = new QuadMesh(
      Object.assign(material, { ...OVER, blending: NoBlending, fragmentNode }),
    );
  }

  async take(what: Snap, theme: Theme): Promise<ImageData> {
    this.#things.clear();
    this.#easel.setLines(LINES[theme]);
    const half =
      what.kind === "use"
        ? this.#setUse(what.use, what.step, theme)
        : this.#setCompare(what.compare, what.wrong);
    // 어두운 화면의 공구는 밝은 색에 가는 선이라야 형태가 보인다
    const thin = theme === "dark" && what.kind === "use" && what.use.kind === "tool";
    return this.#shoot(SNAP[what.kind], half, thin ? 1 : STROKE);
  }

  /** 쓰는 것을 놓고 비춘다. 그림의 가운데에서 위 가장자리까지를 돌려준다 [mm] */
  #setUse({ kind, parts = [] }: Use, { tool, view }: Step, theme: Theme): number {
    const points: Vector3[] = [];
    if (kind === "tool") {
      this.#things.quaternion.setFromEuler(LAID_DOWN);
      for (const made of tool ? this.#gear.tool(tool).children : []) {
        if (!(made instanceof Mesh)) continue;
        const { geometry, material, position } = made as Mesh<BufferGeometry, Material>;
        const mesh = this.#add(
          geometry,
          theme === "dark" ? this.#inks.of(GEAR.onDark, true) : material,
        );
        mesh.position.copy(position);
        const from = geometry.getAttribute("position");
        for (let i = 0; i < from.count; i++)
          points.push(new Vector3().fromBufferAttribute(from, i).add(position));
      }
    } else {
      this.#things.quaternion.copy(turnOf(view).turn);
      for (const id of parts) {
        const { look } = this.#parts.part(id);
        this.#add(this.#parts.piece(id), this.#inks.of(colorOf(look, "own", theme)));
        points.push(...this.#parts.points(id, POINTS));
      }
    }

    const facing = new Matrix4().lookAt(FROM, new Vector3(), UP);
    const toView = facing.clone().invert();
    const box = new Box3().setFromPoints(
      points.map((point) => point.applyQuaternion(this.#things.quaternion).applyMatrix4(toView)),
    );
    const size = box.getSize(new Vector3());
    const { width, height } = SNAP.use;
    const half = (Math.max(size.y, (size.x * height) / width) / 2) * ROOM[kind];
    return this.#look(
      box.getCenter(new Vector3()).applyMatrix4(facing),
      FROM,
      UP,
      kind === "screw" ? Math.max(SCREW_LEAST, half) : half,
    );
  }

  /** 맞는 모습이나 틀린 모습을 놓고 비춘다 */
  #setCompare({ around, against = [], shown, cut, view, wrong }: Compare, isWrong: boolean) {
    if (cut) this.#inks.cutAt(cut);
    const put = (id: string, hex: string, cap = hex) =>
      this.#add(this.#parts.piece(id), cut ? this.#inks.cut(hex, cap) : this.#inks.of(hex));
    for (const id of around)
      put(id, colorOf(this.#parts.part(id).look, "pale", "light"), COMPARED.cap);
    for (const id of against) put(id, COMPARED.against);
    const off = new Set(wrong.parts?.length ? wrong.parts : shown);
    for (const id of shown) {
      const mesh = put(id, isWrong ? COMPARED.wrong : COMPARED.right);
      if (isWrong && off.has(id)) misplace(mesh, wrong);
    }

    this.#things.quaternion.identity();
    const toward = new Vector3(...view.toward);
    const up = new Vector3().crossVectors(toward, new Vector3(...view.right));
    return this.#look(new Vector3(...view.center), toward, up, view.half);
  }

  #add(geometry: BufferGeometry, material: Material): Mesh {
    let pool = this.#pools.get(material);
    if (!pool) this.#pools.set(material, (pool = []));
    let mesh = pool.find((made) => made.parent === null);
    if (!mesh) pool.push((mesh = new Mesh(geometry, material)));
    mesh.geometry = geometry;
    mesh.frustumCulled = false;
    mesh.position.set(0, 0, 0);
    mesh.quaternion.identity();
    this.#things.add(mesh);
    return mesh;
  }

  #look(center: Vector3, toward: Vector3, up: Vector3, half: number): number {
    const camera = this.#camera;
    const far = half * AWAY;
    camera.up.copy(up);
    camera.position.copy(center).addScaledVector(toward, far);
    camera.lookAt(center);
    camera.near = Math.max(5, far - 900);
    camera.far = far + 900;
    return half;
  }

  async #shoot({ width, height }: Size, half: number, stroke: number): Promise<ImageData> {
    const camera = this.#camera;
    camera.aspect = width / height;
    this.#easel.size(width, height);
    this.#sheet.setSize(width, height);
    const sheet: Sheet = {
      width,
      height,
      offset: [0, 0],
      stroke,
      perDepth: ((half * AWAY) ** 2 * (camera.far - camera.near)) / (camera.far * camera.near),
      perPixel: (2 * half) / height,
    };
    for (let i = 0; i < SHOTS; i++) this.#easel.shot(this.#scene, camera, i, sheet);
    this.#renderer.setRenderTarget(this.#sheet);
    this.#quad.render(this.#renderer);
    // 읽는 명령은 여기서 바로 들어가므로, 기다리는 동안 같은 판에 다음 것을 그려도 된다
    const read = this.#renderer.readRenderTargetPixelsAsync(this.#sheet, 0, 0, width, height);
    this.#renderer.setRenderTarget(null);
    const bytes = new Uint8ClampedArray(await read);
    const upsideDown = this.#renderer.coordinateSystem === WebGLCoordinateSystem;
    return new ImageData(upsideDown ? flipped(bytes, width * 4) : bytes, width, height);
  }
}

/** 틀린 모습대로 옮겨 놓는다 */
function misplace(mesh: Mesh, { tilt, shift }: Wrong): void {
  if (tilt) {
    const center = new Vector3(...tilt.center);
    mesh.quaternion.setFromAxisAngle(new Vector3(...tilt.axis), MathUtils.degToRad(tilt.angle));
    mesh.position.copy(center).sub(center.clone().applyQuaternion(mesh.quaternion));
  }
  if (shift) mesh.position.add(new Vector3(...shift));
}

/** WebGL2는 아래 줄부터 돌려준다 */
function flipped(bytes: Uint8ClampedArray, row: number): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(bytes.length);
  for (let at = 0; at < bytes.length; at += row)
    out.set(bytes.subarray(at, at + row), bytes.length - row - at);
  return out;
}
