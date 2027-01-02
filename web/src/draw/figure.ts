// 메인에 세우는 모형 하나. `model.glb`를 풀어 한 덩어리로 묶고, 모습(관절각과 자리)에서 조각마다의 자리를 셈한다.
//
// 점은 받은 칸(16비트) 그대로 그래픽 카드에 올린다. 점마다 넷째 칸에 조각의 번호가 있고, 셰이더가 그 조각의 행렬 하나로 mm로 풀어
// 제자리에 놓는다. 그래서 관절이 움직여도 바뀌는 것은 행렬뿐이고, 로봇 하나를 한 번에 그린다.

import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  Euler,
  InterleavedBufferAttribute,
  MathUtils,
  Matrix4,
  type Mesh,
  Quaternion,
  Vector3,
  Vector4,
} from "three/webgpu";

import type { Model, ModelLook, Stance, Vec3 } from "../contract/model";
import { Arm, Joints } from "./arm";
import type { Bag } from "./bag";
import { coarse } from "./coarse";
import { unpack } from "./unpack";

/** 모형 하나에 들어가는 조각의 수의 끝. 셰이더에 넘기는 칸의 크기다 */
export const PIECES = 96;
/** 16비트 칸의 끝 값. 셰이더에는 0 ~ 1로 온다 */
const FULL_SCALE = 65535;
/** 그림자에 쓰는 성긴 모양의 칸: 모형을 담는 공의 반지름을 이만큼으로 나눈 것 */
const GRAIN = 160;

/** 겉: 색, 거칠기, 금속인가 */
interface Surface {
  color: string;
  rough: number;
  metal?: true;
}

const SURFACES: Record<ModelLook, Surface> = {
  white: { color: "#f1f1ee", rough: 0.46 },
  black: { color: "#26282a", rough: 0.35 },
  letter: { color: "#1c1d1f", rough: 0.5 },
  servo: { color: "#1b1c1e", rough: 0.4 },
  metal: { color: "#c9cdd1", rough: 0.32, metal: true },
  wire: { color: "#17181a", rough: 0.55 },
  camera: { color: "#b9bdc1", rough: 0.38, metal: true },
  rotor: { color: "#1a1b1d", rough: 0.36 },
  board: { color: "#1d3a2c", rough: 0.42 },
  glass: { color: "#15181c", rough: 0.12 },
  frost: { color: "#dfe4e6", rough: 0.36 },
};
/** 뒤가 비치는 겉 */
const CLEAR: ReadonlySet<ModelLook> = new Set(["frost"]);

/** 한 덩어리로 묶은 조각들 */
export interface Shape {
  fine: BufferGeometry;
  coarse: BufferGeometry;
}

/** 모형을 놓는 법 */
export interface Standing {
  stance: Stance;
  /** 끌어서 돌린 각 [rad] */
  yaw: number;
  /** 모두 모인 그림에서 제가 설 자리에 놓는다 */
  gathered?: boolean;
}

/** 조각의 가장 먼 점을 찾는 열세 쪽: 축 셋, 면의 대각선 여섯, 귀퉁이 넷 (맞은편은 같이 찾는다) */
const SIDES = [-1, 0, 1]
  .flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => [x, y, z] as const)))
  .slice(14);

export class Figure {
  readonly model: Model;
  /** 단단한 조각들과 비치는 조각들, 그리고 저마다 그림자에 쓰는 성긴 것. 점은 나눠 쓴다 */
  readonly solid: Shape;
  readonly clear: Shape | null;
  /** 조각마다: 눌린 칸에서 세계로 가는 행렬 */
  readonly places = Array.from({ length: PIECES }, () => new Matrix4());
  /** 조각마다: 색과 거칠기. 금속은 거칠기를 음수로 적는다 */
  readonly looks = Array.from({ length: PIECES }, () => new Vector4());
  /** 조각마다: 눌린 칸을 mm로 푸는 행렬 */
  readonly #unpacked: Matrix4[];
  /** 조각마다 바깥 점들 (눌린 칸). 모형이 차지하는 자리를 이것으로 잰다 */
  readonly #ends: Vector3[][];
  readonly #joints: Joints;
  /** 손끝을 뻗을 수 있는 팔이면 그 팔 */
  readonly arm: Arm | null;
  /** 서 있는 모습의 한가운데 [mm] */
  readonly middle: Vector3;

  static async read(model: Model, data: ArrayBuffer, bag: Bag): Promise<Figure> {
    const find = await unpack(data);
    return new Figure(
      model,
      model.pieces.map((piece) => find(piece.id)),
      bag,
    );
  }

  private constructor(model: Model, meshes: Mesh[], bag: Bag) {
    if (meshes.length > PIECES) throw new Error(`${model.title}의 조각이 ${PIECES}개를 넘는다`);
    this.model = model;
    this.#joints = new Joints(model.joints);
    const full = new Matrix4().makeScale(FULL_SCALE, FULL_SCALE, FULL_SCALE);
    this.#unpacked = meshes.map((mesh) => mesh.matrixWorld.clone().multiply(full));
    model.pieces.forEach(({ look }, i) => {
      const { color, rough, metal } = SURFACES[look];
      const { r, g, b } = new Color(color);
      this.looks[i]!.set(r, g, b, metal ? -rough : rough);
    });

    const { position, normal, starts, solid, clear } = join(meshes, (i) =>
      CLEAR.has(model.pieces[i]!.look),
    );
    this.#ends = meshes.map((_, i) => farthest(position, starts[i]!, starts[i + 1]!));
    this.set({ stance: model.stand, yaw: 0 });
    this.arm = Arm.of(this.#joints, model.stand.pose ?? [], this.#tip());

    const box = new Box3().setFromPoints(this.ends());
    this.middle = box.getCenter(new Vector3());
    const grain = box.getSize(new Vector3()).length() / 2 / GRAIN;
    const steps = meshes.map((mesh) => grain / mesh.matrixWorld.getMaxScaleOnAxis());
    const attributes = {
      position: new BufferAttribute(position, 4, true),
      normal: new BufferAttribute(normal, 4, true),
    };
    const geometry = (index: Uint32Array) => {
      const made = bag.keep(new BufferGeometry());
      made.attributes = attributes;
      return made.setIndex(new BufferAttribute(index, 1));
    };
    const shape = (index: Uint32Array): Shape => ({
      fine: geometry(index),
      coarse: geometry(coarse({ position, starts }, index, steps)),
    });
    this.solid = shape(solid);
    this.clear = clear.length ? shape(clear) : null;
  }

  /** 이 모습으로 놓는다 */
  set({ stance, yaw, gathered = false }: Standing): void {
    const { pose = [], at = [0, 0, 0], turn: [x, y, z] = [0, 0, 0] } = stance;
    const root = placed(at, [x, y, z + MathUtils.radToDeg(yaw)], 1);
    if (gathered) root.premultiply(this.home);
    const { links, turns } = this.#joints.place(pose, root);
    this.model.pieces.forEach(({ link, turns: ahead }, i) => {
      this.places[i]!.multiplyMatrices((ahead ? turns : links)[link]!, this.#unpacked[i]!);
    });
  }

  /** 모두 모인 그림에서 제가 설 자리 */
  get home(): Matrix4 {
    const { at, turn, scale } = this.model.gather;
    return placed(at, [0, 0, turn], scale);
  }

  /** 맨 끝 관절의 축을 따라 가장 멀리 나온 자리. 맨 끝 링크의 좌표이고, 처음 선 모습에서 한 번 잰다 */
  #tip(): Vector3 {
    const last = this.#joints.count;
    const { links } = this.#joints.place(this.model.stand.pose ?? []);
    const end = this.#joints.axes({ links, turns: [] }).at(-1);
    if (!end) return new Vector3();
    const own = this.model.pieces.flatMap(({ link, turns }, i) =>
      link + Number(turns ?? false) === last ? [i] : [],
    );
    const far = (i: number) =>
      this.#ends[i]!.map((at) =>
        at.clone().applyMatrix4(this.places[i]!).sub(end.center).dot(end.axis),
      );
    const along = own.flatMap(far).reduce((a, b) => (Math.abs(a) > Math.abs(b) ? a : b), 0);
    const tip = end.center.addScaledVector(end.axis, along);
    return tip.applyMatrix4(links.at(-1)!.clone().invert());
  }

  /** 지금 모습의 바깥 점들 [mm] */
  ends(): Vector3[] {
    return this.#ends.flatMap((ends, i) =>
      ends.map((end) => end.clone().applyMatrix4(this.places[i]!)),
    );
  }
}

/** 가리키는 쪽으로 간 모습. 서 있는 자리가 0이고, 오른쪽과 아래로 끝까지 가면 1이다 */
export function leaning(
  { stand, across, down, joints = [] }: Model,
  aside: number,
  low: number,
): Stance {
  const mix = (key: keyof Stance, i: number): number => {
    const of = (stance: Stance) => stance[key]?.[i] ?? 0;
    return of(stand) + of(across) * aside + of(down) * low;
  };
  const three = (key: keyof Stance): Vec3 => [mix(key, 0), mix(key, 1), mix(key, 2)];
  return { pose: joints.map((_, i) => mix("pose", i)), at: three("at"), turn: three("turn") };
}

/** 자리 [mm], 돌린 각 [도], 배율로 놓는 행렬 */
function placed(at: Vec3, turn: Vec3, scale: number): Matrix4 {
  const [x, y, z] = turn.map(MathUtils.degToRad) as Vec3;
  const spin = new Quaternion().setFromEuler(new Euler(x, y, z));
  return new Matrix4().compose(new Vector3(...at), spin, new Vector3().setScalar(scale));
}

/** 조각들의 점을 한 줄로 잇는다. 점의 넷째 칸은 조각의 번호다. 세모는 단단한 것과 비치는 것으로 나눈다 */
function join(meshes: Mesh[], isClear: (piece: number) => boolean) {
  const pieces = meshes.map(({ geometry }) => ({
    position: geometry.getAttribute("position"),
    normal: geometry.getAttribute("normal"),
    corners: geometry.getIndex()!.array,
  }));
  const starts = [0];
  for (const { position } of pieces) starts.push(starts.at(-1)! + position.count);
  const count = (clear: boolean) =>
    pieces.reduce((sum, { corners }, i) => sum + (isClear(i) === clear ? corners.length : 0), 0);

  const position = new Uint16Array(starts.at(-1)! * 4);
  const normal = new Int8Array(starts.at(-1)! * 4);
  const solid = new Uint32Array(count(false));
  const clear = new Uint32Array(count(true));
  const used = { solid: 0, clear: 0 };
  pieces.forEach((piece, i) => {
    const start = starts[i]!;
    spread(piece.position, position, start * 4);
    spread(piece.normal, normal, start * 4);
    for (let k = start; k < starts[i + 1]!; k++) position[k * 4 + 3] = i;
    const kind = isClear(i) ? "clear" : "solid";
    const index = isClear(i) ? clear : solid;
    for (const corner of piece.corners) index[used[kind]++] = start + corner;
  });
  return { position, normal, starts, solid, clear };
}

/** 셋짜리 칸을 네 칸 간격으로 옮긴다 */
function spread(
  from: BufferAttribute | InterleavedBufferAttribute,
  to: Uint16Array | Int8Array,
  start: number,
): void {
  const [array, stride, offset] =
    from instanceof InterleavedBufferAttribute
      ? [from.data.array, from.data.stride, from.offset]
      : [from.array, from.itemSize, 0];
  for (let i = 0; i < from.count; i++)
    for (let c = 0; c < 3; c++) to[start + i * 4 + c] = array[offset + i * stride + c]!;
}

/** first부터 end 앞까지의 점 가운데 열세 쪽으로 가장 먼 것들 (0 ~ 1의 칸) */
function farthest(position: Uint16Array, first: number, end: number): Vector3[] {
  const found = new Set<number>();
  for (const [x, y, z] of SIDES) {
    let [low, high, lowest, highest] = [first, first, Infinity, -Infinity];
    for (let k = first; k < end; k++) {
      const along = position[k * 4]! * x + position[k * 4 + 1]! * y + position[k * 4 + 2]! * z;
      if (along < lowest) [low, lowest] = [k, along];
      if (along > highest) [high, highest] = [k, along];
    }
    found.add(low).add(high);
  }
  return [...found].map((k) => new Vector3().fromArray(position, k * 4).divideScalar(FULL_SCALE));
}
