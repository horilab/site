// 빛을 받는 셈. 사진관의 빛(lamps.ts) 열여섯 칸을 하나씩 더한다.
//
// - 고루 퍼지는 빛: 칸 안의 한 점에서 온 빛으로 셈하고, 그 점이 보이는 몫을 곱한다. 겹칠 때마다 점이 옮겨 가 부드러워진다.
// - 겉에 비친 빛: 네모 빛이 얼마나 비치는지를 식 하나로 셈한다. 점으로 셈하면 매끈한 겉에 빛이 점점이 찍힌다.
// - 둘레의 빛: 위는 밝고 아래는 바닥에서 되비친 빛이 온다. 빛들이 가려진 만큼 어두워진다.

import {
  abs,
  clamp,
  cross,
  dot,
  exp2,
  float,
  Fn,
  greaterThan,
  interleavedGradientNoise,
  Loop,
  max,
  min,
  mix,
  normalize,
  reflect,
  screenCoordinate,
  select,
  sqrt,
  step,
  texture,
  uniform,
  uniformArray,
  vec2,
  vec3,
  vec4,
  vogelDiskSample,
} from "three/tsl";
import { Color, type DepthTexture, type Node } from "three/webgpu";

import { CELLS, type Lamps, ROW } from "./lamps";

/** 그늘을 한 번에 읽는 수 */
const TAPS = 2;
/** 금속이 아닌 겉이 바로 보는 쪽으로 되비추는 몫. 플라스틱(0.04)보다 크게 두어 검은 부품의 굴곡이 드러나게 한다 */
const GLOSS = 0.08;
/** 빛이 모두 가려진 곳에도 남는 둘레의 빛 */
const DEEP = 0.2;

/** 둘레의 빛: 위, 지평선, 바닥에서 되비친 빛. 밝은 화면과 어두운 화면 */
const AROUND = {
  light: { above: "#b3b5b7", level: "#a6a8a9", below: "#a3a4a5" },
  dark: { above: "#858b92", level: "#72787f", below: "#3a3e42" },
} as const;

type F = Node<"float">;
type V3 = Node<"vec3">;

/** 번호마다 하나씩인 값을 셰이더에 넘긴다. 값을 고치면 다음 그리기에 저절로 올라간다 */
export function listed<T extends string>(values: unknown[], type: T): (i: Node) => Node<T> {
  const array = uniformArray(values, type);
  return (i) => array.element(i) as unknown as Node<T>;
}

/** 빛을 받는 겉 한 점 */
export interface Spot {
  at: V3;
  normal: V3;
  color: V3;
  rough: F;
  metal: F;
  /** 눈의 자리 */
  eye: V3;
}

export class Light {
  /** 그늘을 흐리는 반지름 [그림자 판의 칸]: 로봇의 겉과 바닥 */
  readonly soft = uniform(2);
  readonly softFloor = uniform(2);
  /** 겹칠 때마다 바꾸는 무늬의 각 [rad] */
  readonly turn = uniform(0);
  /** 그림자 판의 칸 하나가 몇 mm인가 (로봇의 가운데에서) */
  readonly grain = uniform(2);
  readonly #above = uniform(new Color());
  readonly #level = uniform(new Color());
  readonly #below = uniform(new Color());
  readonly #lamps: Lamps;
  readonly #shadows: DepthTexture;
  readonly #cells;

  constructor(lamps: Lamps, shadows: DepthTexture) {
    this.#lamps = lamps;
    this.#shadows = shadows;
    this.#cells = {
      center: listed(lamps.centers, "vec3"),
      right: listed(lamps.rights, "vec4"),
      rise: listed(lamps.ups, "vec4"),
      glow: listed(lamps.glows, "vec4"),
      point: listed(lamps.points, "vec3"),
      space: listed(lamps.spaces, "mat4"),
    };
  }

  dim(night: number): void {
    this.#lamps.dim(night);
    const { light, dark } = AROUND;
    for (const [target, key] of [
      [this.#above, "above"],
      [this.#level, "level"],
      [this.#below, "below"],
    ] as const) {
      target.value.set(light[key]).lerp(new Color(dark[key]), night);
    }
  }

  /** 겉 한 점의 색 */
  shade({ at, normal, color, rough, metal, eye }: Spot): V3 {
    const { center, right, rise, glow } = this.#cells;
    return Fn(() => {
      const toEye = normalize(eye.sub(at)).toVar();
      const facing = clamp(dot(normal, toEye), 0.001, 1).toVar();
      const away = reflect(toEye.negate(), normal).toVar();
      const blur = rough.mul(rough).mul(2).toVar();
      const angle = this.#angle().toVar();
      const spread = vec3(0).toVar();
      const shine = vec3(0).toVar();
      const open = float(0).toVar();
      // 겉에서 흐리는 만큼 띄워 읽는다: 제 겉에 제 그늘이 지지 않는다
      const near = at.add(normal.mul(this.grain.mul(this.soft.add(1)))).toVar();

      Loop(CELLS, ({ i }) => {
        const seen = this.#seen(i, near, angle, this.soft).toVar();
        const light = glow(i).toVar();
        const wide = right(i).toVar();
        const tall = rise(i).toVar();
        const out = cross(wide.xyz, tall.xyz).toVar();
        spread.addAssign(light.xyz.mul(this.#reach(i, at, normal, out).mul(light.w).mul(seen)));
        // 비친 쪽으로 간 빛이 네모의 어디에 닿나. 겉이 거칠수록 닿는 자리가 흐려진다
        const off = center(i).sub(at).toVar();
        const far = dot(off, out)
          .div(max(dot(away, out), 0.001))
          .toVar();
        const hit = away.mul(far).sub(off).toVar();
        const width = far.mul(blur).add(0.001).toVar();
        const cover = part(dot(hit, wide.xyz), wide.w, width).mul(
          part(dot(hit, tall.xyz), tall.w, width),
        );
        shine.addAssign(light.xyz.mul(cover.mul(step(0.001, dot(away, out))).mul(seen)));
        open.addAssign(seen.div(CELLS));
      });

      const under = clamp(normal.z.mul(-0.5).add(0.5), 0, 1);
      const around = mix(this.#above.rgb, this.#below.rgb, under).mul(mix(DEEP, 1, open));
      const matte = color.mul(metal.oneMinus()).mul(spread.div(Math.PI).add(around));
      const mirror = this.#mirrored(away)
        .mul(mix(DEEP, 1, open))
        .add(shine);
      return matte.add(mirror.mul(gleam(mix(vec3(GLOSS), color, metal), rough, facing)));
    })();
  }

  /** 바닥 한 점: 가려진 빛의 몫 (0 ~ 1)과 닿는 빛의 세기 */
  floor(at: V3): Node<"vec2"> {
    const { right, rise, glow } = this.#cells;
    return Fn(() => {
      const up = vec3(0, 0, 1);
      const angle = this.#angle().toVar();
      const all = float(0).toVar();
      const lost = float(0).toVar();
      Loop(CELLS, ({ i }) => {
        const light = glow(i).toVar();
        const out = cross(right(i).xyz, rise(i).xyz);
        const power = this.#reach(i, at, up, out).mul(light.w).mul(light.y).toVar();
        all.addAssign(power);
        lost.addAssign(power.mul(this.#seen(i, at, angle, this.softFloor).oneMinus()));
      });
      return vec2(lost.div(all), all.sub(lost));
    })();
  }

  /** 비친 쪽에 아무 빛도 없을 때 보이는 둘레 */
  #mirrored(away: V3): V3 {
    const height = away.z;
    return select(
      greaterThan(height, 0),
      mix(this.#level.rgb, this.#above.rgb, sqrt(max(height, 0))),
      mix(this.#level.rgb, this.#below.rgb, sqrt(max(height.negate(), 0))),
    );
  }

  /** i번째 칸의 점에서 온 빛이 이 면에 닿는 정도 (밝기와 넓이에 곱한다) */
  #reach(i: Node<"int">, at: V3, normal: V3, out: V3): F {
    const ray = this.#cells.point(i).sub(at).toVar();
    const square = dot(ray, ray).toVar();
    const landed = max(dot(normal, ray), 0).mul(max(dot(ray, out), 0));
    return landed.div(square.mul(square));
  }

  /** 화면의 칸마다, 겹칠 때마다 달라지는 각 */
  #angle(): F {
    return interleavedGradientNoise(screenCoordinate)
      .mul(Math.PI * 2)
      .add(this.turn);
  }

  /** 이 자리가 i번째 칸의 점을 보나 (0 ~ 1) */
  #seen(i: Node<"int">, at: V3, angle: F, soft: F): F {
    const place = this.#cells.space(i).mul(vec4(at, 1)).toVar();
    const flat = place.xyz.div(place.w).toVar();
    const uv = vec2(flat.x.mul(0.5).add(0.5), flat.y.mul(-0.5).add(0.5)).toVar();
    const side = float(this.#shadows.image.width);
    const lit = float(0).toVar();
    for (let k = 0; k < TAPS; k++) {
      const shift = vogelDiskSample(float(k), float(TAPS), angle.add(float(i))).mul(soft);
      const tap = texture(this.#shadows, uv.add(shift.div(side))).compare(min(flat.z, 1) as F);
      lit.addAssign((tap as unknown as Node<"vec4">).x.div(TAPS));
    }
    // 제 칸의 밖이면 로봇에 가려질 수 없는 자리다
    const column = float(i.mod(ROW));
    const row = float(i.div(ROW));
    const inner = abs(uv.mul(ROW).sub(vec2(column, row)).sub(0.5));
    const outside = max(inner.x, inner.y).greaterThan(0.495).or(place.w.lessThanEqual(0));
    return select(outside, float(1), lit);
  }
}

/** 가운데에서 along만큼 떨어진 흐린 점이 폭의 반이 half인 띠에 든 몫 (0 ~ 1) */
function part(along: F, half: F, blur: F): F {
  const until = (x: F) => x.div(sqrt(x.mul(x).add(1))).mul(0.5);
  return until(along.add(half).div(blur)).sub(until(along.sub(half).div(blur)));
}

/** 거친 겉이 둘레를 되비추는 몫 (Karis의 어림식) */
function gleam(straight: V3, rough: F, facing: F): V3 {
  const r = rough
    .mul(vec4(-1, -0.0275, -0.572, 0.022))
    .add(vec4(1, 0.0425, 1.04, -0.04))
    .toVar();
  const edge = min(r.x.mul(r.x), exp2(facing.mul(-9.28)))
    .mul(r.x)
    .add(r.y)
    .toVar();
  return straight.mul(edge.mul(-1.04).add(r.z)).add(edge.mul(1.04).add(r.w));
}
