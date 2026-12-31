// 겹쳐 쌓는 판. 조금씩 다르게 그린 장들의 평균이 남는다: 가장자리와 그늘이 겹칠수록 고와진다.

import {
  ConstantColorFactor,
  CustomBlending,
  HalfFloatType,
  NearestFilter,
  type Node,
  NodeMaterial,
  OneMinusConstantColorFactor,
  QuadMesh,
  RenderTarget,
  type Texture,
  type TextureDataType,
  type WebGPURenderer,
} from "three/webgpu";

import type { Bag } from "./bag";

/** 깊이를 보지 않고 화면 전체를 덮는 재질의 설정 */
export const OVER = { depthTest: false, depthWrite: false } as const;

const fraction = (x: number) => x - Math.floor(x);
/** i번째 장을 흔드는 자리: 반 칸 안에서 고르게 흩어진다 */
export const jitter = (i: number): [number, number] => [
  fraction((i + 9) * 0.7320508) - 0.5,
  fraction((i + 9) * 0.2360679) - 0.5,
];

export class Pile {
  readonly #sum: RenderTarget;
  readonly #material = new NodeMaterial();
  readonly #quad = new QuadMesh(this.#material);

  /** sheet: 쌓을 한 장. 화면 칸마다의 값이다 */
  constructor(sheet: Node, bag: Bag, type: TextureDataType = HalfFloatType) {
    const nearest = { minFilter: NearestFilter, magFilter: NearestFilter } as const;
    this.#sum = bag.keep(new RenderTarget(1, 1, { ...nearest, type, depthBuffer: false }));
    bag.keep(this.#material);
    Object.assign(this.#material, {
      ...OVER,
      fragmentNode: sheet,
      transparent: true,
      blending: CustomBlending,
      blendSrc: ConstantColorFactor,
      blendDst: OneMinusConstantColorFactor,
    });
  }

  get picture(): Texture {
    return this.#sum.texture;
  }

  size(width: number, height: number): void {
    this.#sum.setSize(width, height);
  }

  /** i번째 장을 1 / (i + 1)만큼 섞는다 (0이면 새로 시작한다). 언제 보아도 지금까지 쌓은 것의 평균이다 */
  add(renderer: WebGPURenderer, i: number): void {
    const share = 1 / (i + 1);
    this.#material.blendColor.setScalar(share);
    this.#material.blendAlpha = share;
    renderer.setRenderTarget(this.#sum);
    renderer.autoClear = false;
    this.#quad.render(renderer);
  }
}
