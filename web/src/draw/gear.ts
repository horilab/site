// 부품이 아닌 것: 육각렌치, 육각 드라이버, 손으로 누르는 자리의 굵은 화살.
//
// 단계마다 새로 만들지 않는다. 한 번 만든 것을 장부에 두고 다시 쓴다 (단계를 넘길 때마다 모양이 쌓이지 않게).

import {
  BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  Quaternion,
  Vector3,
} from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import type { Tool } from "../contract/guide";
import type { Bag } from "./bag";
import type { Inks } from "./ink";
import { GEAR } from "./palette";
import { CREASE, FACES } from "./shapes";

/** 공구의 번호는 부품 번호보다 뒤에서 센다 */
const FIRST_NUMBER = 6000;

export class Gear {
  readonly #inks: Inks;
  readonly #bag: Bag;
  readonly #tools = new Map<string, Group>();
  readonly #arrows: Group[] = [];
  #next = FIRST_NUMBER;

  constructor(inks: Inks, bag: Bag) {
    this.#inks = inks;
    this.#bag = bag;
  }

  /** 공구 하나. 끝이 원점이고 긴 쪽이 z, 렌치의 짧은 팔이 x를 가리킨다 */
  tool({ kind, size, long, short }: Pick<Tool, "kind" | "size" | "long" | "short">): Group {
    const key = [kind, size, long, short].join("/");
    let group = this.#tools.get(key);
    if (!group) {
      group = kind === "hex_driver" ? this.#driver(size, long, short) : new Group();
      if (kind === "hex_key") {
        group.add(this.#solid(hexKey(size, long, short), GEAR.key, hexKeyFace));
      }
      this.#tools.set(key, group);
    }
    return group;
  }

  /** i번째 누르는 화살. 끝이 원점이고 꼬리가 `axis` 쪽이다. radius는 몸통의 반지름 [mm] */
  arrow(i: number, radius: number, axis: Vector3): Group {
    let group = this.#arrows[i];
    if (!group) {
      const cone = this.#solid(new ConeGeometry(2.5, 4, 32), GEAR.push);
      const bar = this.#solid(new CylinderGeometry(1, 1, 7, 24), GEAR.push);
      cone.position.y = -2;
      bar.position.y = -7.4;
      group = this.#arrows[i] = new Group().add(cone, bar);
    }
    group.scale.setScalar(radius);
    group.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, -1, 0), axis));
    return group;
  }

  #driver(size: number, long: number, short: number): Group {
    const group = new Group();
    const put = (geometry: BufferGeometry, z: number, color: string) => {
      const mesh = this.#solid(geometry.rotateX(Math.PI / 2), color);
      mesh.position.z = z;
      group.add(mesh);
    };
    const across = size / Math.sqrt(3);
    put(new CylinderGeometry(across, across, 14, 6), 5.8, GEAR.blade);
    put(new CylinderGeometry(1.9, 1.9, long - 12, 24), 11.6 + (long - 12) / 2, GEAR.blade);
    put(new CapsuleGeometry(short, 44, 10, 40), long + 31, GEAR.handle);
    put(new CylinderGeometry(4.2, 4.2, 6, 32), long + 1, GEAR.handle);
    return group;
  }

  /** 면 번호를 스스로 매긴 덩어리. 번호를 주지 않으면 모양에 든 묶음(옆면, 윗면 …)이 면이다 */
  #solid(geometry: BufferGeometry, color: string, face?: (triangle: number) => number): Mesh {
    const number = this.#next++ * FACES;
    const loose = geometry.index ? geometry.toNonIndexed() : geometry;
    const count = loose.getAttribute("position").count;
    const numbers = new Float32Array(count).fill(number);
    if (face) for (let i = 0; i < count; i++) numbers[i] = number + face(Math.floor(i / 3));
    else {
      for (const { start, count: length, materialIndex = 0 } of loose.groups) {
        numbers.fill(number + 1 + materialIndex, start, Math.min(count, start + length));
      }
    }
    loose.setAttribute("number", new BufferAttribute(numbers, 1));
    loose.clearGroups();
    const mesh = new Mesh(
      this.#bag.keep(toCreasedNormals(loose, CREASE)),
      this.#inks.of(color, { bothSides: true }),
    );
    mesh.frustumCulled = false;
    return mesh;
  }
}

/** 렌치의 굽은 자리를 나눈 수 */
const BEND_STEPS = 10;

/** ㄱ자 육각렌치: 육각 단면이 길을 따라간다 */
function hexKey(size: number, long: number, short: number): BufferGeometry {
  const radius = size / Math.sqrt(3);
  const bend = 4;
  const tip = -1.2; // 나사 머리의 홈에 들어간 깊이
  const path = [new Vector3(0, 0, tip)];
  for (let i = 0; i <= BEND_STEPS; i++) {
    const angle = ((i / BEND_STEPS) * Math.PI) / 2;
    path.push(
      new Vector3(bend - bend * Math.cos(angle), 0, long + tip - bend + bend * Math.sin(angle)),
    );
  }
  path.push(new Vector3(short, 0, long + tip));

  const side = new Vector3(0, 1, 0);
  const rings = path.map((point, i) => {
    const along = path[Math.min(i + 1, path.length - 1)]!.clone()
      .sub(path[Math.max(i - 1, 0)]!)
      .normalize();
    const other = new Vector3().crossVectors(along, side);
    return [0, 1, 2, 3, 4, 5].map((k) =>
      point
        .clone()
        .addScaledVector(side, radius * Math.sin((k * Math.PI) / 3))
        .addScaledVector(other, radius * Math.cos((k * Math.PI) / 3)),
    );
  });

  const points: Vector3[] = [];
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < 6; j++) {
      const [a, b] = [rings[i]![j]!, rings[i]![(j + 1) % 6]!];
      const [d, c] = [rings[i + 1]![j]!, rings[i + 1]![(j + 1) % 6]!];
      points.push(a, c, b, a, d, c);
    }
  }
  const [first, end] = [rings[0]!, rings.at(-1)!];
  for (let j = 1; j < 5; j++) points.push(first[0]!, first[j]!, first[j + 1]!);
  for (let j = 1; j < 5; j++) points.push(end[0]!, end[j + 1]!, end[j]!);
  return new BufferGeometry().setFromPoints(points);
}

/** 렌치의 면 번호: 옆면 여섯은 길을 따라 이어지고, 양 끝이 하나씩이다 */
function hexKeyFace(triangle: number): number {
  const sides = (BEND_STEPS + 2) * 12;
  if (triangle < sides) return (Math.floor(triangle / 2) % 6) + 1;
  return triangle < sides + 4 ? 9 : 8;
}
