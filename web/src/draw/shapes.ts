// 부품 모양: `parts.glb`를 풀어 그릴 수 있게 만든다.
//
// 선 긋기는 점마다 실린 번호(부품 번호 × 256 + 면 번호)로 한다: 번호가 다른 칸이 만나는 곳이 선이 된다. 면이 다르면 점이
// 갈라져 있어서, 법선을 셈하면 면 안은 매끈하고 면끼리 만나는 모서리는 선다.

import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  type Matrix4,
  type Mesh,
  Vector3,
} from "three/webgpu";

import type { Part } from "../contract/guide";
import { unpack } from "./unpack";

/** 부품 번호 사이의 간격. 면 번호는 0 ~ 254이고 255는 잘린 면이다 */
export const FACES = 256;
/** 이 각도보다 꺾이면 모서리로 본다 [rad] */
export const CREASE = 0.55;

/** 부품 하나의 모양 (세계 좌표, mm) */
export interface Shape {
  part: Part;
  /**
   * position, normal, number(면 번호까지 더한 번호), grown(선이 자란 어디쯤인가. 선이 아니면 0). 한 덩어리로 묶으려고(parts.ts)
   * 모두 같은 칸을 갖는다
   */
  geometry: BufferGeometry;
  box: Box3;
  /** 둘레 상자의 꼭짓점 여덟 */
  corners: Vector3[];
}

export type Shapes = ReadonlyMap<string, Shape>;

export async function readShapes(data: ArrayBuffer, parts: Part[]): Promise<Shapes> {
  const find = await unpack(data);
  const shapes = new Map<string, Shape>();
  parts.forEach((part, i) => {
    const geometry = toGeometry(find(part.id), (i + 1) * FACES, part.grows ?? false);
    geometry.computeBoundingBox();
    const box = geometry.boundingBox ?? new Box3();
    shapes.set(part.id, { part, geometry, box, corners: cornersOf(box) });
  });
  return shapes;
}

/** 눌린 칸을 mm로 풀고 번호를 붙인다. 자라는 것은 세모마다 점을 따로 두어 어디서 끊어도 매끈하게 한다 */
function toGeometry(mesh: Mesh, number: number, grows: boolean): BufferGeometry {
  const packed = mesh.geometry as BufferGeometry;
  const color = packed.getAttribute("color");
  const count = color.count;
  const numbers = new Float32Array(count);
  const grown = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    numbers[i] = number + Math.round(color.getX(i) * 255);
    if (grows) grown[i] = color.getY(i);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions(packed, mesh.matrixWorld), 3));
  geometry.setAttribute("number", new BufferAttribute(numbers, 1));
  geometry.setAttribute("grown", new BufferAttribute(grown, 1));
  geometry.setIndex(packed.getIndex());
  if (!grows) {
    geometry.computeVertexNormals();
    return geometry;
  }
  const loose = toCreasedNormals(geometry, CREASE);
  const corners = loose.getAttribute("position").count;
  return loose.setIndex(Array.from({ length: corners }, (_, i) => i));
}

function positions(packed: BufferGeometry, matrix: Matrix4): Float32Array {
  const from = packed.getAttribute("position");
  const out = new Float32Array(from.count * 3);
  const point = new Vector3();
  for (let i = 0; i < from.count; i++) {
    point
      .fromBufferAttribute(from, i)
      .applyMatrix4(matrix)
      .toArray(out, i * 3);
  }
  return out;
}

function cornersOf({ min, max }: Box3): Vector3[] {
  return [0, 1, 2, 3, 4, 5, 6, 7].map(
    (i) => new Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z),
  );
}
