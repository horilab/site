// 팔의 관절: 관절각에서 링크마다의 자리를 셈하고, 손끝을 한 점으로 뻗는 관절각을 푼다.
//
// 뻗을 수 있는 팔은 첫 관절이 세로로 서서 팔 전체를 돌리고, 그 뒤의 축이 나란한 관절 셋(어깨, 팔꿈치, 손목)이 한 면 안에서 굽는
// 팔이다. 나머지 관절은 받은 모습 그대로 둔다. 되풀이해 다가가지 않고 바로 푼다: 같은 점이면 늘 같은 모습이다.

import { MathUtils, Matrix4, Vector2, Vector3 } from "three/webgpu";

import type { Joint } from "../contract/model";

/** 어깨에서 손목까지의 거리로 쓰는 몫: 다 접지도 곧게 펴지도 않는다 */
const SPAN = [0.42, 0.97] as const;
/** 첫 관절이 도는 끝 [도]. 뒤쪽은 비운다: 반 바퀴를 넘으면 거꾸로 한 바퀴를 돌아와야 한다 */
const TURNS = 160;
const UP = new Vector3(0, 0, 1);

/** 관절각마다의 링크 자리. turns[i]는 i번째 관절만큼 돌았지만 아직 다음 링크로 가지 않은 자리다 */
interface Placed {
  links: Matrix4[];
  turns: Matrix4[];
}

export class Joints {
  readonly #joints: { axis: Vector3; center: Vector3; back: Matrix4; zero: Matrix4 }[];

  constructor(joints: Joint[] = []) {
    this.#joints = joints.map(({ center, axis, zero }) => {
      const [x, y, z] = center;
      return {
        axis: new Vector3(...axis),
        center: new Vector3(x, y, z),
        back: new Matrix4().makeTranslation(-x, -y, -z),
        zero: new Matrix4().fromArray(zero).transpose(),
      };
    });
  }

  get count(): number {
    return this.#joints.length;
  }

  place(pose: readonly number[], root = new Matrix4()): Placed {
    const links = [root];
    const turns: Matrix4[] = [];
    this.#joints.forEach(({ axis, center, back, zero }, i) => {
      const spin = new Matrix4().makeRotationAxis(axis, MathUtils.degToRad(pose[i] ?? 0));
      const turned = links[i]!.clone().multiply(spin.setPosition(center)).multiply(back);
      turns.push(turned);
      links.push(turned.clone().multiply(zero));
    });
    return { links, turns };
  }

  /** 관절마다의 가운데와 축 */
  axes({ links }: Placed): { center: Vector3; axis: Vector3 }[] {
    return this.#joints.map(({ center, axis }, i) => ({
      center: center.clone().applyMatrix4(links[i]!),
      axis: axis.clone().transformDirection(links[i]!),
    }));
  }
}

export class Arm {
  readonly #joints: Joints;
  /** 손끝, 맨 끝 링크의 좌표 */
  readonly #tip: Vector3;
  /** 한 면 안에서 굽는 관절 셋의 번호 */
  readonly #bends: readonly [number, number, number];
  /** 옆으로 가장 멀리 뻗는 거리 [mm] */
  readonly long: number;

  /** 뻗을 수 있는 팔이 아니면 null이다 */
  static of(joints: Joints, pose: readonly number[], tip: Vector3): Arm | null {
    const axes = joints.axes(joints.place(pose));
    const [first, second] = axes;
    if (!first || !second || Math.abs(first.axis.z) < 0.999) return null;
    const bends = axes.flatMap(({ axis }, i) =>
      Math.abs(axis.dot(second.axis)) > 0.999 ? [i] : [],
    );
    if (bends.length !== 3) return null;
    return new Arm(joints, tip, bends as [number, number, number], pose);
  }

  private constructor(
    joints: Joints,
    tip: Vector3,
    bends: readonly [number, number, number],
    pose: readonly number[],
  ) {
    this.#joints = joints;
    this.#tip = tip;
    this.#bends = bends;
    const { shoulder, elbow, wrist, hand } = this.#seen(pose);
    const arm = shoulder.distanceTo(elbow) + elbow.distanceTo(wrist);
    this.long = shoulder.x + arm * SPAN[1] + hand.x - wrist.x;
  }

  /** 팔이 굽는 면에서 본 자리들. x는 첫 관절의 축에서 손끝 쪽으로, y는 굽는 관절이 + 쪽으로 도는 쪽이다 */
  #seen(pose: readonly number[]) {
    const placed = this.#joints.place(pose);
    const axes = this.#joints.axes(placed);
    const tip = this.#tip.clone().applyMatrix4(placed.links.at(-1)!);
    const [a, b, c] = this.#bends;
    const around = axes[a]!.axis;
    const middle = axes[0]!.center;
    const out = new Vector3().crossVectors(UP, around);
    if (tip.clone().sub(middle).dot(out) < 0) out.negate();
    const turned = new Vector3().crossVectors(around, out);
    const flat = (at: Vector3) => {
      const from = at.clone().sub(middle);
      return new Vector2(from.dot(out), from.dot(turned));
    };
    return {
      ...{ axes, around, middle, out, turned },
      shoulder: flat(axes[a]!.center),
      elbow: flat(axes[b]!.center),
      wrist: flat(axes[c]!.center),
      hand: flat(tip),
      /** 손끝이 이 면에서 벗어난 거리 */
      aside: tip.clone().sub(middle).dot(around),
    };
  }

  /** 손끝이 이 점(받침의 좌표)에 오는 관절각. 손의 기울기는 받은 모습의 것이다. 멀면 그쪽으로 뻗기만 한다 */
  reach(pose: readonly number[], to: Vector3): number[] {
    const seen = this.#seen(pose);
    const { axes, around, middle, out, turned, shoulder, elbow, wrist, hand, aside } = seen;
    const far = Math.hypot(to.x - middle.x, to.y - middle.y);
    const grip = hand.clone().sub(wrist);
    const goal = new Vector2(
      Math.sqrt(Math.max(far * far - aside * aside, 1)),
      (to.z - middle.z) * turned.z,
    )
      .sub(grip)
      .sub(shoulder);

    const upper = elbow.clone().sub(shoulder);
    const lower = wrist.clone().sub(elbow);
    const [a, b] = [upper.length(), lower.length()];
    const span = MathUtils.clamp(goal.length(), SPAN[0] * (a + b), SPAN[1] * (a + b));
    // 팔꿈치는 받은 모습에서 나와 있던 쪽에 둔다
    const side = Math.sign(wrist.clone().sub(shoulder).cross(upper));
    const open = Math.acos((a * a + span * span - b * b) / (2 * a * span));
    const toward = Math.atan2(goal.y, goal.x);
    const bent = new Vector2(a, 0).rotateAround(new Vector2(), toward + side * open);
    const end = new Vector2(span, 0).rotateAround(new Vector2(), toward);
    const turn = (to: Vector2, from: Vector2) => wrapped(to.angle() - from.angle());
    const [first, second] = [turn(bent, upper), turn(end.clone().sub(bent), lower)];

    const next = [...pose];
    const add = (i: number, by: number, along: number) => {
      next[i] = (next[i] ?? 0) + MathUtils.radToDeg(by) * Math.sign(along);
    };
    [first, second - first, -second].forEach((by, k) => {
      const i = this.#bends[k]!;
      add(i, by, axes[i]!.axis.dot(around));
    });
    const now = out
      .clone()
      .multiplyScalar(shoulder.x + end.x + grip.x)
      .addScaledVector(around, aside);
    const spin = Math.atan2(to.y - middle.y, to.x - middle.x) - Math.atan2(now.y, now.x);
    add(0, spin, axes[0]!.axis.z);
    const whole = MathUtils.radToDeg(wrapped(MathUtils.degToRad(next[0]!)));
    next[0] = MathUtils.clamp(whole, -TURNS, TURNS);
    return next;
  }

  /** 이 관절각일 때의 손끝 */
  tip(pose: readonly number[]): Vector3 {
    return this.#tip.clone().applyMatrix4(this.#joints.place(pose).links.at(-1)!);
  }
}

/** -반 바퀴에서 반 바퀴 사이로 [rad] */
const wrapped = (angle: number) =>
  MathUtils.euclideanModulo(angle + Math.PI, 2 * Math.PI) - Math.PI;
