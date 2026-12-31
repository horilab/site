// 부품을 칠하는 재질. 그림자 없이 옅은 명암만 두고, 색과 함께 번호와 깊이를 옆 장에 적는다 (선은 easel이 그 장을 보고 긋는다).

import {
  BatchedMesh,
  type Color,
  DoubleSide,
  FrontSide,
  GLSL3,
  type Plane,
  ShaderMaterial,
} from "three";

import type { Bag } from "./bag";
import { flat, LINES } from "./palette";

const VERTEX = `
#include <batching_pars_vertex>
#include <clipping_planes_pars_vertex>
attribute float number;
flat varying float vNumber;
varying vec3 vNormalW, vColor;
uniform vec3 color;
#ifdef GROWS
attribute float grown;
varying float vGrown;
#endif
void main() {
  vNumber = number;
  vNormalW = mat3(modelMatrix) * normal;
  vColor = color;
#ifdef USE_BATCHING_COLOR
  vColor = getBatchingColor(getIndirectIndex(gl_DrawID)).rgb;
#endif
#ifdef GROWS
  vGrown = grown;
#endif
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
#include <clipping_planes_vertex>
}`;

// 명암은 정한 쪽에서 오는 빛 하나로 셈한 옅은 몫이다. 어두운 색일수록 몫을 키워 면이 구별되게 한다.
// 뒷면이 보이면 잘린 자리나 속이라 한 색(cap)으로 메우고, 번호의 면 자리를 255로 적는다.
const FRAGMENT = `
#include <clipping_planes_pars_fragment>
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outNumber;
flat varying float vNumber;
varying vec3 vNormalW, vColor;
uniform vec3 cap;
#ifdef GROWS
varying float vGrown;
uniform float length_;
#endif
void main() {
#include <clipping_planes_fragment>
#ifdef GROWS
  if (vGrown > length_) discard;
#endif
  vec3 color = vColor;
  float number = vNumber, shade;
  if (gl_FrontFacing) {
    shade = 0.84 + dot(normalize(vNormalW), vec3(-0.075, -0.03, 0.16));
  } else {
    color = cap;
    shade = 1.0;
    number = floor(vNumber / 256.0) * 256.0 + 255.0;
  }
  float light = dot(color, vec3(0.3, 0.59, 0.11));
  shade = 1.0 + (shade - 1.0) * mix(1.9, 1.0, smoothstep(0.22, 0.5, light));
  outColor = vec4(color * shade, 1.0);
  outNumber = vec4(number, gl_FragCoord.z, 0.0, 1.0);
}`;

interface Options {
  /** 선처럼 자라는 것 */
  grows?: boolean;
  /** 잘라 볼 면과 잘린 자리의 색 */
  cut?: { planes: Plane[]; cap: string };
  /** 뒷면도 그린다 (얇은 것) */
  bothSides?: boolean;
}

/** 화면 하나가 쓰는 재질. 같은 색은 한 번만 만들어 다시 쓴다 */
export class Inks {
  /** 자라는 것이 어디까지 그려지나 (0 ~ 1). 1보다 크면 전부 */
  readonly grown = { value: 1 };
  readonly #cap: { value: Color } = { value: flat(LINES.light.cap) };
  readonly #made = new Map<string, ShaderMaterial>();
  readonly #bag: Bag;

  constructor(bag: Bag) {
    this.#bag = bag;
  }

  setCap(hex: string): void {
    this.#cap.value = flat(hex);
    for (const material of this.#made.values()) material.uniforms.cap = this.#cap;
  }

  /** 한 색의 재질 */
  of(hex: string, options: Pick<Options, "grows" | "bothSides"> = {}): ShaderMaterial {
    const key = `${hex}${options.grows ? " grows" : ""}${options.bothSides ? " both" : ""}`;
    let material = this.#made.get(key);
    if (!material) this.#made.set(key, (material = this.make(hex, options)));
    return material;
  }

  /** 다시 쓰지 않는 재질 (자르는 면이 든 것, 색을 부품마다 따로 주는 것) */
  make(hex: string, { grows = false, cut, bothSides = false }: Options = {}): ShaderMaterial {
    return this.#bag.keep(
      new ShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: {
          color: { value: flat(hex) },
          cap: cut ? { value: flat(cut.cap) } : this.#cap,
          length_: this.grown,
        },
        defines: grows ? { GROWS: 1 } : {},
        side: cut || grows || bothSides ? DoubleSide : FrontSide,
        clipping: cut !== undefined,
        clippingPlanes: cut?.planes ?? null,
      }),
    );
  }
}

/** 부품마다 색을 따로 주는 덩어리인가 */
export function isBatch(object: unknown): object is BatchedMesh {
  return object instanceof BatchedMesh;
}
