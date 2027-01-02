// 부품의 모양을 뒤져 찾는 것: 묶음의 앞쪽 끝, 이번 것을 가리는 부품

import {
  Box3,
  type BufferGeometry,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  Raycaster,
  Vector3,
} from "three/webgpu";

import type { Vec3 } from "../contract/guide";
import type { Parts } from "./parts";

/** 광선이 묶음의 앞쪽 이만큼 안에서 맞으면 앞쪽 끝을 지나는 것이다 [mm]와 묶음 길이의 몫 */
const FRONT = { depth: 4, share: 0.35 };
/** 앞쪽 끝으로 치는 두께 */
const RIM = { depth: 2, share: 0.12 };
/** 가려졌는지 보는 점의 수와, 가리는 것으로 치는 몫 */
const LOOKS = 48;
const HIDES = 0.08;
/** 제 겉에 맞지 않게 띄우는 거리 [mm] */
const CLEAR = 0.3;

const probe = new Mesh<BufferGeometry>(undefined, new MeshBasicMaterial({ side: DoubleSide }));

/**
 * 묶음이 들어가는 화살의 끝이 놓일 자리: middle을 지나고 out과 곧은 면에서 찾는다. 앞쪽은 out의 반대쪽이다.
 *
 * middle에서 앞쪽을 보아 묶음이 있으면 middle 그대로다. 고리나 ㄷ자처럼 비어 있으면 화살이 허공을 가리키므로, 앞쪽 끝에 있는
 * 것들의 가운데로 옮긴다.
 */
export function nose(
  parts: Pick<Parts, "points" | "piece">,
  ids: readonly string[],
  middle: Vec3,
  out: Vec3,
): Vec3 {
  const axis = new Vector3(...out);
  const from = new Vector3(...middle);
  const [front, back] = span(parts, ids, out);
  const depth = back - front;

  const start = from.clone().addScaledVector(axis, front - 1 - from.dot(axis));
  const ray = new Raycaster(start, axis, 0, depth + 2);
  const met = ids.flatMap((id) => {
    probe.geometry = parts.piece(id);
    return ray.intersectObject(probe).map(({ distance }) => distance - 1);
  });
  if (Math.min(...met) < Math.max(FRONT.depth, FRONT.share * depth)) return middle;

  const rim = new Box3();
  const edge = front + Math.max(RIM.depth, RIM.share * depth);
  for (const id of ids)
    for (const point of parts.points(id)) if (point.dot(axis) < edge) rim.expandByPoint(point);
  const center = rim.getCenter(new Vector3());
  return center.addScaledVector(axis, from.dot(axis) - center.dot(axis)).toArray();
}

/** 묶음이 out을 따라 어디서 어디까지인가. 기울여 놓인 부품은 둘레 상자가 제 모양보다 커서, 점으로 잰다 */
export function span(
  parts: Pick<Parts, "points">,
  ids: readonly string[],
  out: Vec3,
): [number, number] {
  const axis = new Vector3(...out);
  let [near, far] = [Infinity, -Infinity];
  for (const id of ids)
    for (const point of parts.points(id)) {
      const at = point.dot(axis);
      near = Math.min(near, at);
      far = Math.max(far, at);
    }
  return [near, far];
}

/** eye(장면의 좌표)에서 볼 때 ids의 제자리를 가리는 부품들. can: 비켜 줄 수 있는 것 */
export function hiding(
  parts: Parts,
  ids: readonly string[],
  eye: Vector3,
  can: (id: string) => boolean,
): string[] {
  const { batch } = parts;
  const seen = new Map<string, number>();
  let looks = 0;
  for (const id of ids)
    for (const point of parts.points(id, Math.max(3, LOOKS / ids.length))) {
      looks++;
      const toward = eye.clone().sub(point.applyMatrix4(batch.matrixWorld));
      const far = toward.length();
      toward.divideScalar(far);
      const ray = new Raycaster(point.addScaledVector(toward, CLEAR), toward, 0, far);
      const met = new Set(ray.intersectObject(batch).map((hit) => parts.idOf(hit)));
      for (const other of met) if (other && can(other)) seen.set(other, (seen.get(other) ?? 0) + 1);
    }
  return [...seen].filter(([, count]) => count > looks * HIDES).map(([id]) => id);
}
