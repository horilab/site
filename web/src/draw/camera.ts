// 보는 자리. 카메라는 늘 -y 쪽에 있고, 물체를 돌려 위와 보는 쪽을 맞춘다 (손에 든 것을 돌리듯이).

import { MathUtils, Matrix4, PerspectiveCamera, Quaternion, Vector3 } from "three/webgpu";

import type { View } from "../contract/guide";
import type { Eye, Room } from "./moment";

/** 비출 때 가장자리에 남기는 여백을 뺀 몫 */
const FILL = 0.88;
/** 위아래로 돌릴 수 있는 끝 [rad] */
const LOWEST = -1.3;
const HIGHEST = 1.5;

/** 물체를 놓는 법 하나 */
export interface Aim {
  /** 위와 보는 쪽을 맞추는 돌림 */
  turn: Quaternion;
  center: Vector3;
  /** 눈의 높이 [rad] */
  height: number;
  /** 화면 높이에 담을 길이 [mm] */
  need: number;
}

export function newAim(): Aim {
  return { turn: new Quaternion(), center: new Vector3(), height: 0, need: 100 };
}

/** 위와 보는 쪽을 맞추는 돌림과 눈의 높이 */
export function turnOf(view: Pick<View, "up" | "toward">): Pick<Aim, "turn" | "height"> {
  const up = new Vector3(...view.up);
  const toward = new Vector3(...view.toward);
  const rise = toward.dot(up);
  const back = toward.addScaledVector(up, -rise).normalize().negate();
  const right = new Vector3().crossVectors(back, up);
  const basis = new Matrix4().makeBasis(right, back, up).transpose();
  return { turn: new Quaternion().setFromRotationMatrix(basis), height: Math.asin(rise) };
}

export function aimAt(view: View, room: Room): Aim {
  const need = Math.max(
    (view.height * room.height) / (room.bottom - room.top),
    (view.width * room.height) / (room.right - room.left),
  );
  return { ...turnOf(view), center: new Vector3(...view.center), need: need / FILL };
}

/** 이 자리에서 위아래로 더 돌릴 수 있는 끝 [rad] */
export const tiltsAt = ({ height }: Aim): [number, number] => [LOWEST - height, HIGHEST - height];

/** 두 자리 사이 */
export function between(from: Aim, to: Aim, share: number): Aim {
  return {
    turn: from.turn.clone().slerp(to.turn, share),
    center: from.center.clone().lerp(to.center, share),
    height: MathUtils.lerp(from.height, to.height, share),
    need: MathUtils.lerp(from.need, to.need, share),
  };
}

export class Lens {
  readonly camera = new PerspectiveCamera(17, 1, 30, 9000);
  /** 물체 전체에 주는 행렬 */
  readonly placed = new Matrix4();
  /** 화면 가운데에서 그림 가운데까지 [화면 칸] */
  offset: readonly [number, number] = [0, 0];
  /** 화면 한 칸이 몇 mm인가 */
  perPixel = 1;
  /** 깊이 값 1이 몇 mm인가 */
  perDepth = 1;

  constructor() {
    this.camera.up.set(0, 0, 1);
  }

  set(aim: Aim, eye: Eye, room: Room): void {
    const spin = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), eye.yaw);
    const turn = spin.multiply(aim.turn);
    const center = aim.center.clone().applyQuaternion(turn).negate();
    this.placed.compose(center, turn, new Vector3(1, 1, 1));

    const { camera } = this;
    const height = MathUtils.clamp(aim.height + eye.tilt, LOWEST, HIGHEST);
    const need = aim.need / eye.zoom;
    const far = need / 2 / Math.tan(MathUtils.degToRad(camera.fov / 2));
    camera.position.set(0, -Math.cos(height), Math.sin(height)).multiplyScalar(far);
    camera.lookAt(0, 0, 0);
    camera.aspect = room.width / room.height;
    camera.near = Math.max(5, far - 900);
    camera.far = far + 1500;
    this.perPixel = need / room.height;
    this.perDepth = (far * far * (camera.far - camera.near)) / (camera.far * camera.near);
    this.offset = [
      room.width / 2 - (room.left + room.right) / 2 - eye.pan[0],
      room.height / 2 - (room.top + room.bottom) / 2 - eye.pan[1],
    ];
  }

  /** 흔들지 않은 자리로 맞춘다 (겹쳐 그린 뒤 표를 놓거나 눌린 자리를 찾을 때) */
  steady({ width, height }: Room): PerspectiveCamera {
    this.camera.setViewOffset(width, height, ...this.offset, width, height);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    return this.camera;
  }
}
