// 메인을 비추는 사진관의 빛. 크기가 있는 네모 빛 여섯을 열여섯 칸으로 나누고, 겹쳐 그릴 때마다 칸 안의 다른 점에서 비춘다.
// 겹칠수록 그늘의 가장자리가 부드러워진다. 여기는 자리와 세기를 셈하고, 그 빛을 받는 셈은 light.ts에 있다.
//
// 칸마다 그 점에서 본 깊이를 한 장(그림자 판)에 넷씩 넷 줄로 나눠 그린다. 어디를 보든 칸마다의 행렬 하나로 그 자리를 찾는다.

import {
  Color,
  MathUtils,
  Matrix4,
  PerspectiveCamera,
  Vector3,
  Vector4,
  WebGPUCoordinateSystem,
} from "three/webgpu";

import type { Vec3 } from "../contract/model";

/** 그림자 판의 한 줄에 든 칸 */
export const ROW = 4;
/** 빛을 나눈 칸의 수 */
export const CELLS = ROW * ROW;

interface Lamp {
  /** 로봇의 가운데에서 본 자리: 오른쪽, 위, 보는 쪽 [둘레 공의 반지름]. 로봇의 가운데를 바라본다 */
  at: Vec3;
  /** 폭과 높이 [둘레 공의 반지름] */
  size: readonly [number, number];
  /** 나눈 칸: 가로, 세로 */
  split: readonly [number, number];
  color: string;
  /** 로봇의 가운데에 닿는 세기: 밝은 화면, 어두운 화면 */
  power: readonly [number, number];
}

const LAMPS: readonly Lamp[] = [
  // 큰 빛: 왼쪽 위 앞
  {
    at: [-1.7, 1.9, 1.15],
    size: [1.6, 1.3],
    split: [3, 2],
    color: "#fff9f2",
    power: [2.3, 1.7],
  },
  // 위
  {
    at: [0.1, 2.6, 0.1],
    size: [2.4, 2],
    split: [2, 2],
    color: "#f8faff",
    power: [1.1, 0.6],
  },
  // 양옆의 긴 판: 둥근 옆면에 빛의 줄을 긋는다
  {
    at: [-2.3, 0.5, -0.7],
    size: [0.8, 2.4],
    split: [1, 2],
    color: "#f4f7fc",
    power: [1.1, 2.6],
  },
  {
    at: [2.3, 0.6, -0.3],
    size: [0.8, 2.4],
    split: [1, 2],
    color: "#f4f7fc",
    power: [1.3, 3],
  },
  // 뒤의 테 빛
  {
    at: [0.7, 1.6, -2.1],
    size: [2, 0.8],
    split: [1, 1],
    color: "#f8faff",
    power: [1.5, 2.6],
  },
  // 앞을 채우는 빛
  {
    at: [1.2, 0.35, 2.5],
    size: [2, 1.8],
    split: [1, 1],
    color: "#ffffff",
    power: [0.35, 0.8],
  },
];

/** 둘레 공보다 이만큼 넓게 담는다. 칸의 가장자리에서 흐리게 읽어도 옆 칸을 건드리지 않는다 */
const ROOM = 1.06;

const fraction = (x: number) => x - Math.floor(x);

export class Lamps {
  /** 칸마다: 가운데 자리 */
  readonly centers = vectors();
  /** 칸마다: 가로와 세로 쪽, 넷째 칸은 폭과 높이의 반 */
  readonly rights = Array.from({ length: CELLS }, () => new Vector4());
  readonly ups = Array.from({ length: CELLS }, () => new Vector4());
  /** 칸마다: 빛의 밝기, 넷째 칸은 넓이 */
  readonly glows = Array.from({ length: CELLS }, () => new Vector4());
  /** 칸마다: 이번에 비추는 점 */
  readonly points = vectors();
  /** 칸마다: 세계에서 그림자 판으로 가는 행렬 */
  readonly spaces = Array.from({ length: CELLS }, () => new Matrix4());

  readonly #lamps: Lamp[] = [];
  readonly #far: number[] = [];
  readonly #eye = new PerspectiveCamera();
  #radius = 1;

  constructor() {
    this.#eye.coordinateSystem = WebGPUCoordinateSystem;
    this.#eye.up.set(0, 0, 1);
    for (const lamp of LAMPS)
      for (let k = 0; k < lamp.split[0] * lamp.split[1]; k++) this.#lamps.push(lamp);
  }

  /** 로봇의 둘레 공과 보는 쪽에 맞춰 세운다. 로봇이 움직여도 빛은 제자리에 있다 */
  stand(center: Vector3, radius: number, toward: Vector3): void {
    this.#radius = radius;
    const up = new Vector3(0, 0, 1);
    const front = toward.clone().setZ(0).normalize();
    const side = new Vector3().crossVectors(up, front);
    let cell = 0;
    for (const { at, size, split } of LAMPS) {
      const middle = new Vector3()
        .addScaledVector(side, at[0])
        .addScaledVector(up, at[1])
        .addScaledVector(front, at[2])
        .multiplyScalar(radius);
      const right = new Vector3().crossVectors(up, middle).normalize();
      const rise = new Vector3().crossVectors(middle, right).normalize();
      const [halfWidth, halfHeight] = [0, 1].map((k) => (size[k]! / split[k]! / 2) * radius) as [
        number,
        number,
      ];
      for (let row = 0; row < split[1]; row++) {
        for (let column = 0; column < split[0]; column++, cell++) {
          this.centers[cell]!.copy(center)
            .add(middle)
            .addScaledVector(right, (2 * column + 1 - split[0]) * halfWidth)
            .addScaledVector(rise, (2 * row + 1 - split[1]) * halfHeight);
          this.rights[cell]!.set(right.x, right.y, right.z, halfWidth);
          this.ups[cell]!.set(rise.x, rise.y, rise.z, halfHeight);
          this.glows[cell]!.w = 4 * halfWidth * halfHeight;
          this.#far[cell] = middle.length();
        }
      }
    }
  }

  /** 밝은 화면(0)과 어두운 화면(1) 사이의 세기 */
  dim(night: number): void {
    this.#lamps.forEach(({ color, power, size }, i) => {
      const [width, height] = size;
      const area = width * height * this.#radius ** 2;
      const glow = (MathUtils.lerp(...power, night) * this.#far[i]! ** 2) / area;
      const { r, g, b } = new Color(color).multiplyScalar(glow);
      this.glows[i]!.setX(r).setY(g).setZ(b);
    });
  }

  /**
   * round번째 겹칠 때의 점으로 옮긴다. 0이면 칸의 가운데다. ball은 지금 모습의 둘레 공이고, 칸마다의 그림자가 그것을 다 담는다.
   */
  aim(round: number, ball: { center: Vector3; radius: number }): void {
    for (let i = 0; i < CELLS; i++) {
      const point = this.points[i]!.copy(this.centers[i]!);
      if (round) {
        const across = fraction(round * 0.7548776662 + i * 0.6180339887) * 2 - 1;
        const along = fraction(round * 0.569840291 + i * 0.3819660113) * 2 - 1;
        const [right, rise] = [this.rights[i]!, this.ups[i]!];
        point.addScaledVector(right as unknown as Vector3, across * right.w);
        point.addScaledVector(rise as unknown as Vector3, along * rise.w);
      }
      this.#look(point, ball);
      const { projectionMatrix, matrixWorldInverse } = this.#eye;
      this.spaces[i]!.multiplyMatrices(tile(i), projectionMatrix).multiply(matrixWorldInverse);
    }
  }

  /** 점에서 둘레 공이 꽉 차게 바라본다 */
  #look(point: Vector3, { center, radius }: { center: Vector3; radius: number }): void {
    const eye = this.#eye;
    const far = point.distanceTo(center);
    const wide = radius * ROOM;
    eye.fov = MathUtils.radToDeg(2 * Math.asin(Math.min(0.95, wide / far)));
    eye.near = Math.max(far - wide, wide / 50);
    eye.far = far + wide;
    eye.position.copy(point);
    eye.lookAt(center);
    eye.updateProjectionMatrix();
    eye.updateMatrixWorld();
  }
}

/** 화면 전체의 좌표를 그림자 판의 i번째 칸으로 옮기는 행렬 (왼쪽 위부터) */
function tile(i: number): Matrix4 {
  const column = i % ROW;
  const row = Math.floor(i / ROW);
  return new Matrix4()
    .makeScale(1 / ROW, 1 / ROW, 1)
    .setPosition((2 * column + 1) / ROW - 1, 1 - (2 * row + 1) / ROW, 0);
}

function vectors(): Vector3[] {
  return Array.from({ length: CELLS }, () => new Vector3());
}
