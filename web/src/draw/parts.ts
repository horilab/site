// 부품 전부: 한 덩어리로 묶어 한 번에 그린다. 부품마다 보임, 색, 선이 자란 정도, 자리만 바꾼다.

import {
  BatchedMesh,
  type Box3,
  BufferGeometry,
  type Intersection,
  Matrix4,
  NodeMaterial,
  Sphere,
  Vector3,
  Vector4,
} from "three/webgpu";

import type { Part } from "../contract/guide";
import type { Bag } from "./bag";
import type { Inks } from "./ink";
import { flat } from "./palette";
import type { Shape } from "./shapes";

/** 다 자란 것은 끝까지 보인다 */
const WHOLE = 1.01;
const HOME = new Matrix4();

interface Placed {
  part: Part;
  box: Box3;
  /** 덩어리에서 몇 번째인가 */
  index: number;
  /** 색과 자란 정도 */
  paint: Vector4;
}

export class Parts {
  readonly batch: BatchedMesh;
  readonly #inks: Inks;
  readonly #bag: Bag;
  /** 깊이만 적는 재질 */
  readonly #depth = new NodeMaterial();
  readonly #placed = new Map<string, Placed>();
  readonly #order: string[] = [];
  readonly #pieces = new Map<string, BufferGeometry>();
  readonly #moved = new Set<string>();

  /** 모양은 덩어리로 옮겨 담는다. 받은 모양은 이 뒤로 쓰지 않는다 */
  constructor(shapes: ReadonlyMap<string, Shape>, inks: Inks, bag: Bag) {
    this.#inks = inks;
    this.#bag = bag;
    bag.keep(this.#depth).colorWrite = false;
    let points = 0;
    let corners = 0;
    for (const { geometry } of shapes.values()) {
      points += geometry.getAttribute("position").count;
      corners += geometry.getIndex()?.count ?? 0;
    }
    this.batch = bag.keep(new BatchedMesh(shapes.size, points, corners, inks.parts));
    this.batch.frustumCulled = false;
    this.batch.perObjectFrustumCulled = false;
    this.batch.sortObjects = false;
    for (const [id, { part, geometry, box }] of shapes) {
      const index = this.batch.addInstance(this.batch.addGeometry(geometry));
      this.#placed.set(id, { part, box, index, paint: new Vector4(1, 1, 1, WHOLE) });
      this.#order[index] = id;
      this.batch.setVisibleAt(index, false);
      this.batch.setColorAt(index, this.#of(id).paint);
    }
  }

  part(id: string): Part {
    return this.#of(id).part;
  }

  /** 제자리에서의 둘레 상자 */
  box(id: string): Box3 {
    return this.#of(id).box;
  }

  /** 제자리에서의 점들. least를 주면 고르게 그만큼만 고른다 (그보다 조금 많을 수 있다) */
  *points(id: string, least = Infinity): Generator<Vector3> {
    const { start, count } = this.#vertices(id);
    const step = Math.max(1, Math.floor(count / least));
    const position = this.batch.geometry.getAttribute("position");
    for (let i = Math.floor(step / 2); i < count; i += step)
      yield new Vector3().fromBufferAttribute(position, start + i);
  }

  /** 모두 감추고 제자리로 돌린다 */
  clear(): void {
    for (const { index } of this.#placed.values()) this.batch.setVisibleAt(index, false);
    for (const id of this.#moved) {
      this.batch.setMatrixAt(this.#of(id).index, HOME);
      this.grow(id, WHOLE);
    }
    this.#moved.clear();
  }

  show(id: string, visible: boolean): void {
    this.batch.setVisibleAt(this.#of(id).index, visible);
  }

  paint(id: string, hex: string): void {
    const { index, paint } = this.#of(id);
    const { r, g, b } = flat(hex);
    this.batch.setColorAt(index, paint.set(r, g, b, paint.w));
  }

  /** 제자리에서 이만큼 옮긴 자리에 둔다 */
  move(id: string, matrix: Matrix4): void {
    this.#moved.add(id);
    this.batch.setMatrixAt(this.#of(id).index, matrix);
  }

  /** 선을 여기까지만 보인다 (0 ~ 1) */
  grow(id: string, share: number): void {
    this.#moved.add(id);
    const { index, paint } = this.#of(id);
    paint.w = share;
    this.batch.setColorAt(index, paint);
  }

  /** 이 부품들은 빼고 깊이만 그리게 한다 */
  drawDepth(without: readonly string[], draw: () => void): void {
    for (const id of without) this.show(id, false);
    this.batch.material = this.#depth;
    draw();
    this.batch.material = this.#inks.parts;
    for (const id of without) this.show(id, true);
  }

  /**
   * 부품 하나만의 모양. 점은 덩어리의 것을 나눠 쓰고 그리는 구간만 다르다. 하나를 먼저 치우면 나눠 쓰는 점까지 지워지므로,
   * 만든 것은 화면을 떠날 때 한꺼번에 치운다.
   */
  piece(id: string): BufferGeometry {
    let piece = this.#pieces.get(id);
    if (!piece) {
      piece = this.#bag.keep(new BufferGeometry());
      piece.attributes = this.batch.geometry.attributes;
      piece.index = this.batch.geometry.index;
      const range = this.batch.getGeometryRangeAt(this.#shapeOf(id))!;
      piece.setDrawRange(range.start, range.count);
      // 적어 두지 않으면 three가 덩어리의 점을 모두 보고 셈한다
      piece.boundingBox = this.box(id);
      piece.boundingSphere = this.box(id).getBoundingSphere(new Sphere());
      this.#pieces.set(id, piece);
    }
    return piece;
  }

  /** 광선에 맞은 자리가 어느 부품인가 */
  idOf(hit: Intersection): string | null {
    return (hit.object === this.batch && this.#order[hit.batchId ?? -1]) || null;
  }

  /** 덩어리에 담은 모양의 번호 */
  #shapeOf(id: string): number {
    return this.batch.getGeometryIdAt(this.#of(id).index);
  }

  #vertices(id: string): { start: number; count: number } {
    // 형 선언에 점의 구간이 빠져 있다 (three 0.187)
    const range = this.batch.getGeometryRangeAt(this.#shapeOf(id)) as unknown as {
      vertexStart: number;
      vertexCount: number;
    };
    return { start: range.vertexStart, count: range.vertexCount };
  }

  #of(id: string): Placed {
    const placed = this.#placed.get(id);
    if (!placed) throw new Error(`부품 ${id}의 모양이 없다`);
    return placed;
  }
}
