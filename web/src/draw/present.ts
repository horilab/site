// 다 그린 그림을 화면에 올린다. 글이 있는 쪽으로는 그림이 서서히 사라져 글을 가리지 않는다. 다른 그림으로 넘어갈 때는 앞의
// 그림이 새 그림 위에서 사라진다.

import { screenUV, smoothstep, texture, uniform } from "three/tsl";
import {
  CustomBlending,
  NoBlending,
  type Node,
  NodeMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  QuadMesh,
  RenderTarget,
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

/** 그림 한 장을 화면에 올리는 네모. share: 자리마다 남는 몫 */
class Pane {
  readonly #picture: TextureNode;
  readonly #quad: QuadMesh;

  constructor(picture: Texture, share: Node<"float">, blending: object, bag: Bag) {
    this.#picture = texture(picture);
    const material = bag.keep(new NodeMaterial());
    const fragmentNode = this.#picture.sample(screenUV).mul(share);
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
    this.#under = new Pane(picture, fades.share, { blending: NoBlending }, bag);
  }

  /** 비우고 그림을 올린다. to가 null이면 화면이다. glass: 투명하게 한 부품의 그림 */
  show(glass: Texture | null, to: RenderTarget | null): void {
    this.#renderer.setRenderTarget(to);
    this.#renderer.autoClear = true;
    this.#under.render(this.#renderer);
    this.#renderer.autoClear = false;
    if (!glass) return;
    this.#over ??= new Pane(glass, this.#fades.share, LAID, this.#bag);
    this.#over.render(this.#renderer);
  }
}

/** 앞의 그림: 떠 두었다가 새 그림 위에서 사라지게 한다 */
export class Leaving {
  /** 떠 둘 판 */
  readonly picture: RenderTarget;
  readonly #renderer: WebGPURenderer;
  readonly #pane: Pane;
  readonly #share = uniform(0);
  /** 사라지는 시간 [ms]. 0이면 남은 것이 없다 */
  #length = 0;
  /** 새 그림 위에 처음 얹은 때. 새 그림을 그리는 데 오래 걸려도 끊겨 보이지 않게 거기서부터 센다 */
  #began: number | null = null;

  constructor(renderer: WebGPURenderer, bag: Bag) {
    this.#renderer = renderer;
    this.picture = bag.keep(new RenderTarget(1, 1, { depthBuffer: false }));
    this.#pane = new Pane(this.picture.texture, this.#share, LAID, bag);
  }

  size(width: number, height: number): void {
    this.picture.setSize(width, height);
    this.#length = 0;
  }

  /** 떠 둔 그림이 length [ms] 동안 사라진다 */
  begin(length: number): void {
    this.#length = length;
    this.#began = null;
  }

  /** 아직 남아 있나 */
  get stays(): boolean {
    return this.#length > 0;
  }

  /** 화면의 새 그림 위에 남은 만큼 얹는다 */
  show(now: number): void {
    if (!this.stays) return;
    this.#began ??= now;
    const left = 1 - (now - this.#began) / this.#length;
    if (left <= 0) {
      this.#length = 0;
      return;
    }
    this.#share.value = left ** 2;
    this.#renderer.setRenderTarget(null);
    this.#renderer.autoClear = false;
    this.#pane.render(this.#renderer);
  }
}
