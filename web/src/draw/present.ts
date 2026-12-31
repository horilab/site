// 다 그린 그림을 화면에 올린다. 글이 있는 쪽으로는 그림이 서서히 사라져 글을 가리지 않는다.

import {
  CustomBlending,
  NoBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  Vector2,
} from "three";

import type { Bag } from "./bag";
import { type Easel, FULL_VERTEX, OVER } from "./easel";
import type { Room } from "./moment";

/** 가장자리에서 사라지는 몫 */
export const FADE = `
uniform vec2 fadeLeft, fadeBottom, fadeTop;
float fade(vec2 at) {
  return smoothstep(fadeLeft.x, fadeLeft.y, at.x)
    * smoothstep(fadeBottom.x, fadeBottom.y, at.y)
    * (1.0 - smoothstep(1.0 - fadeTop.y, 1.0 - fadeTop.x, at.y));
}`;

const FRAGMENT = `
uniform sampler2D picture;
varying vec2 vUv;
${FADE}
void main() { gl_FragColor = texture2D(picture, vUv) * fade(vUv); }`;

/** 그림과 띠가 같이 쓰는 흐려지는 자리 */
export type Fades = Record<"fadeLeft" | "fadeBottom" | "fadeTop", { value: Vector2 }>;

export function newFades(): Fades {
  return {
    fadeLeft: { value: new Vector2(-2, -1) },
    fadeBottom: { value: new Vector2(-2, -1) },
    fadeTop: { value: new Vector2(0, 0.001) },
  };
}

export function setFades(fades: Fades, room: Room): void {
  fades.fadeLeft.value.set(...room.fadeLeft);
  fades.fadeBottom.value.set(...room.fadeBottom);
  fades.fadeTop.value.set(...room.fadeTop);
}

export class Present {
  readonly #under: ShaderMaterial;
  readonly #over: ShaderMaterial;

  constructor(fades: Fades, bag: Bag) {
    const make = (blending: object) =>
      bag.keep(
        new ShaderMaterial({
          vertexShader: FULL_VERTEX,
          fragmentShader: FRAGMENT,
          ...OVER,
          uniforms: { ...fades, picture: { value: null } },
          ...blending,
        }),
      );
    this.#under = make({ blending: NoBlending });
    this.#over = make({
      transparent: true,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
    });
  }

  show(easel: Easel): void {
    this.#under.uniforms.picture!.value = easel.picture;
    easel.cover(this.#under, null);
  }

  /** 투명하게 한 부품을 그 위에 얹는다 */
  showGlass(easel: Easel): void {
    this.#over.uniforms.picture!.value = easel.glass;
    easel.cover(this.#over, null);
  }
}
