// 서 있는 부품: 모두 한 덩어리로 묶어 한 번에 그린다. 부품마다 보임과 색만 바꾼다.

import { BatchedMesh, type Intersection, Mesh, type Object3D, type Raycaster } from "three";

import type { Bag } from "./bag";
import type { Inks } from "./ink";
import { flat } from "./palette";
import type { Shapes } from "./shapes";

export class Standing {
  /** 자라지 않는 부품 전부 */
  readonly batch: BatchedMesh;
  readonly #shapes: Shapes;
  readonly #instances = new Map<string, number>();
  readonly #ids: string[] = [];
  /** 자라는 것(선)은 칸이 더 있어 따로 둔다. 처음 쓰일 때 만든다 */
  readonly #wires = new Map<string, Mesh>();
  readonly #home: Object3D;

  constructor(shapes: Shapes, inks: Inks, home: Object3D, bag: Bag) {
    this.#shapes = shapes;
    this.#home = home;
    const solid = [...shapes.values()].filter((shape) => !shape.part.grows);
    const points = solid.reduce((n, s) => n + s.geometry.getAttribute("position").count, 0);
    const corners = solid.reduce((n, s) => n + (s.geometry.getIndex()?.count ?? 0), 0);
    this.batch = new BatchedMesh(solid.length, points, corners, inks.make("#ffffff"));
    Object.assign(this.batch, {
      frustumCulled: false,
      perObjectFrustumCulled: false,
      sortObjects: false,
    });
    for (const { part, geometry } of solid) {
      const instance = this.batch.addInstance(this.batch.addGeometry(geometry));
      this.#instances.set(part.id, instance);
      this.#ids[instance] = part.id;
      this.batch.setVisibleAt(instance, false);
    }
    bag.keep(this.batch);
    home.add(this.batch);
  }

  /** 자라는 부품 하나 */
  wire(id: string): Mesh {
    let mesh = this.#wires.get(id);
    if (!mesh) {
      mesh = new Mesh(shapeOf(this.#shapes, id).geometry);
      mesh.name = id;
      mesh.frustumCulled = false;
      this.#home.add(mesh);
      this.#wires.set(id, mesh);
    }
    return mesh;
  }

  get wires(): Iterable<Mesh> {
    return this.#wires.values();
  }

  /** 모두 감춘다 */
  clear(): void {
    for (const instance of this.#instances.values()) this.batch.setVisibleAt(instance, false);
    for (const mesh of this.#wires.values()) mesh.visible = false;
  }

  isWire(id: string): boolean {
    return shapeOf(this.#shapes, id).part.grows ?? false;
  }

  /** 자라지 않는 부품 하나를 보이거나 감춘다 */
  setVisible(id: string, visible: boolean): void {
    const instance = this.#instances.get(id);
    if (instance !== undefined) this.batch.setVisibleAt(instance, visible);
  }

  setColor(id: string, hex: string): void {
    const instance = this.#instances.get(id);
    if (instance !== undefined) this.batch.setColorAt(instance, flat(hex));
  }

  /** 광선에 맞은 부품. 가까운 것부터 */
  hits(ray: Raycaster): string[] {
    return ray.intersectObject(this.batch, false).map((hit) => this.idOf(hit) ?? "");
  }

  /** 광선에 맞은 자리가 어느 부품인가 */
  idOf(hit: Intersection): string | null {
    if (hit.object === this.batch) return this.#ids[hit.batchId ?? -1] ?? null;
    return this.#wires.has(hit.object.name) ? hit.object.name : null;
  }
}

export function shapeOf(shapes: Shapes, id: string) {
  const shape = shapes.get(id);
  if (!shape) throw new Error(`부품 ${id}의 모양이 없다`);
  return shape;
}
