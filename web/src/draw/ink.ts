// 부품을 칠하는 재질. 그림자 없이 옅은 명암만 두고, 색과 함께 번호와 깊이를 옆 장에 적는다 (선은 easel이 그 장을 보고 긋는다).

import {
  attribute,
  batchColor,
  cameraFar,
  cameraNear,
  dot,
  float,
  floor,
  Fn,
  frontFacing,
  materialColor,
  materialReference,
  mix,
  normalWorldGeometry,
  outputStruct,
  positionView,
  positionWorld,
  select,
  smoothstep,
  uniform,
  varying,
  vec3,
  vec4,
  viewZToPerspectiveDepth,
} from "three/tsl";
import {
  type Color,
  DoubleSide,
  FrontSide,
  InterpolationSamplingMode,
  InterpolationSamplingType,
  type Node,
  NodeMaterial,
  Vector4,
} from "three/webgpu";

import type { Cut } from "../contract/guide";
import type { Bag } from "./bag";
import { flat, LINES } from "./palette";
import { FACES } from "./shapes";

/** 눈에 보이는 밝기 */
export const lightness = (color: Node<"vec3">) => dot(color, vec3(0.3, 0.59, 0.11));

const number = varying(attribute("number", "float")).setInterpolation(
  InterpolationSamplingType.FLAT,
  InterpolationSamplingMode.EITHER,
);

/**
 * 색 하나를 두 장에 적을 값으로 바꾼다.
 *
 * 명암은 정한 쪽에서 오는 빛 하나로 셈한 옅은 몫이고, 어두운 색일수록 몫을 키워 면이 구별되게 한다. 뒷면은 명암 없이 한 색이고,
 * 번호의 면 자리를 255로 적는다.
 */
function painted(color: Node<"vec3">): Node {
  const facing = dot(normalWorldGeometry, vec3(-0.075, -0.03, 0.16)).sub(0.16);
  const deeper = mix(float(1.9), float(1), smoothstep(0.22, 0.5, lightness(color)));
  const shade = select(frontFacing, facing.mul(deeper), float(0)).add(1);
  const inside = floor(number.div(FACES))
    .mul(FACES)
    .add(FACES - 1);
  const depth = viewZToPerspectiveDepth(positionView.z, cameraNear, cameraFar);
  return outputStruct(
    vec4(color.mul(shade), 1),
    vec4(select(frontFacing, number, inside), depth, 0, 1),
  );
}

/** 색 하나로 칠하는 재질. 셈은 모두 같고 색만 다르다 */
class Ink extends NodeMaterial {
  constructor(
    readonly color: Color,
    paint: Node,
  ) {
    super();
    this.fragmentNode = paint;
  }
}

/** 잘라 보는 재질. 자른 자리로 보이는 속은 cap으로 메운다 */
class CutInk extends NodeMaterial {
  override readonly side = DoubleSide;

  constructor(
    readonly color: Color,
    readonly cap: Color,
    paint: Node,
  ) {
    super();
    this.fragmentNode = paint;
  }
}

/** 화면 하나가 쓰는 재질 */
export class Inks {
  /** 부품 덩어리의 재질. 부품마다 색과 자란 정도가 따로 있다 (parts.ts) */
  readonly parts = new NodeMaterial();
  readonly #cap = uniform(flat(LINES.light.cap));
  /** 자르는 면: 방향과 원점에서의 거리 */
  readonly #plane = uniform(new Vector4());
  readonly #plain: Node;
  readonly #cut: Node;
  readonly #made = new Map<string, NodeMaterial>();
  readonly #bag: Bag;

  constructor(bag: Bag) {
    this.#bag = bag;
    // 뒷면이 보이면 잘린 자리나 속이다: 한 색으로 메운다
    const filled = (own: Node<"vec3">) => select(frontFacing, own, this.#cap.rgb);
    const part = Fn(() => {
      const share = batchColor.a;
      attribute("grown", "float").greaterThan(share).discard();
      // 뒷면은 자라는 중인 선에서만 그린다 (끊긴 자리로 속이 보인다). 다 자란 선은 급하게 꺾인 안쪽에서 뒤집힌 면이 앞면과
      // 같은 자리에 놓여, 같이 그리면 얼룩이 된다
      frontFacing.not().and(share.greaterThanEqual(1)).discard();
      return filled(batchColor.rgb);
    });
    this.parts.fragmentNode = painted(part());
    this.parts.side = DoubleSide;
    bag.keep(this.parts);
    this.#plain = painted(filled(materialColor));
    const cut = Fn(() => {
      dot(positionWorld, this.#plane.xyz).add(this.#plane.w).lessThan(0).discard();
      return select(
        frontFacing,
        materialColor,
        materialReference("cap", "color") as unknown as Node<"vec3">,
      );
    });
    this.#cut = painted(cut());
  }

  setCap(hex: string): void {
    this.#cap.value = flat(hex);
  }

  /** 한 색의 재질. bothSides: 뒷면도 그린다 (얇은 것) */
  of(hex: string, bothSides = false): NodeMaterial {
    return this.#once(`${hex}${bothSides ? " both" : ""}`, () => {
      const ink = new Ink(flat(hex), this.#plain);
      ink.side = bothSides ? DoubleSide : FrontSide;
      return ink;
    });
  }

  /** 잘라 보는 재질. 어디를 자르는지는 cutAt으로 정한다 */
  cut(hex: string, cap: string): NodeMaterial {
    return this.#once(`${hex} ${cap}`, () => new CutInk(flat(hex), flat(cap), this.#cut));
  }

  cutAt({ dir, d }: Cut): void {
    this.#plane.value.set(...dir, d);
  }

  /** 같은 것은 한 번만 만든다 */
  #once(key: string, make: () => NodeMaterial): NodeMaterial {
    let ink = this.#made.get(key);
    if (!ink) this.#made.set(key, (ink = this.#bag.keep(make())));
    return ink;
  }
}
