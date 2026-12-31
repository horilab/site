// 다 그린 그림을 화면에 올린다. 글이 있는 쪽으로는 그림이 서서히 사라져 글을 가리지 않는다.

import { screenUV, smoothstep, texture, uniform } from "three/tsl";
import {
  CustomBlending,
  NoBlending,
  NodeMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  QuadMesh,
  type Texture,
  type TextureNode,
  Vector2,
  type WebGPURenderer,
} from "three/webgpu";

import type { Bag } from "./bag";
import type { Room } from "./moment";
import { OVER } from "./pile";

/** 그림과 띠가 같이 쓰는 흐려지는 자리 */
export class Fades {
  readonly #left = uniform(new Vector2(-2, -1));
  readonly #bottom = uniform(new Vector2(-2, -1));
  readonly #top = uniform(new Vector2(0, 0.001));
  /** 화면의 이 자리에서 남는 몫 (0 ~ 1) */
  readonly share = smoothstep(this.#left.x, this.#left.y, screenUV.x)
    .mul(smoothstep(this.#bottom.x, this.#bottom.y, screenUV.y.oneMinus()))
    .mul(smoothstep(this.#top.x, this.#top.y, screenUV.y));

  set(room: Room): void {
    this.#left.value.set(...room.fadeLeft);
    this.#bottom.value.set(...room.fadeBottom);
    this.#top.value.set(...room.fadeTop);
  }
}

/** 앞서 그린 것 위에 곱해 둔 색으로 얹는 섞기 */
export const LAID = {
  transparent: true,
  blending: CustomBlending,
  blendSrc: OneFactor,
  blendDst: OneMinusSrcAlphaFactor,
} as const;

/** 그림 한 장을 화면에 올리는 네모 */
class Pane {
  readonly #picture: TextureNode;
  readonly #quad: QuadMesh;

  constructor(picture: Texture, fades: Fades, blending: object, bag: Bag) {
    this.#picture = texture(picture);
    const material = bag.keep(new NodeMaterial());
    const fragmentNode = this.#picture.sample(screenUV).mul(fades.share);
    this.#quad = new QuadMesh(Object.assign(material, { ...OVER, ...blending, fragmentNode }));
  }

  render(renderer: WebGPURenderer): void {
    this.#quad.render(renderer);
  }
}

export class Present {
  readonly #renderer: WebGPURenderer;
  readonly #fades: Fades;
  readonly #bag: Bag;
  readonly #under: Pane;
  #over: Pane | null = null;

  constructor(renderer: WebGPURenderer, picture: Texture, fades: Fades, bag: Bag) {
    this.#renderer = renderer;
    this.#fades = fades;
    this.#bag = bag;
    this.#under = new Pane(picture, fades, { blending: NoBlending }, bag);
  }

  /** 화면을 비우고 그림을 올린다. glass: 투명하게 한 부품의 그림 */
  show(glass: Texture | null): void {
    this.#renderer.setRenderTarget(null);
    this.#renderer.autoClear = true;
    this.#under.render(this.#renderer);
    this.#renderer.autoClear = false;
    if (!glass) return;
    this.#over ??= new Pane(glass, this.#fades, LAID, this.#bag);
    this.#over.render(this.#renderer);
  }
}
