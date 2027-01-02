// 메인의 바탕과 마무리. 빛의 양으로 그린 그림을 화면의 색으로 바꾸어 바탕 위에 얹고, 로봇을 넘길 때는 옛 그림과 새 그림을 바꿔 준다.

import {
  float,
  Fn,
  interleavedGradientNoise,
  ivec2,
  length,
  max,
  mix,
  neutralToneMapping,
  screenCoordinate,
  screenSize,
  screenUV,
  smoothstep,
  sRGBTransferEOTF,
  sRGBTransferOETF,
  step,
  texture,
  uniform,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import {
  NoBlending,
  type Node,
  NodeMaterial,
  QuadMesh,
  type Texture,
  type TextureNode,
  Vector2,
  type WebGPURenderer,
} from "three/webgpu";

import type { Bag } from "./bag";
import type { Area } from "./moment";
import { flat } from "./palette";
import { OVER } from "./pile";

/** 바탕: 그림의 뒤와 가장자리. 화면에 나갈 값 그대로다 */
const GROUND = {
  light: { middle: "#d1d4d4", edge: "#e9eaea" },
  dark: { middle: "#282a2c", edge: "#0b0c0d" },
} as const;

/** 넘길 때 옛 그림이 밀려나는 거리와 새 그림이 들어오는 거리 (화면 높이의 몫) */
const SLIDE = { old: 0.05, now: 0.06 } as const;

type F = Node<"float">;
type V3 = Node<"vec3">;
/** 화면의 칸마다 그림의 색 (진하기를 곱해 둔 값) */
type Picture = (at: Node<"ivec2">) => Node<"vec4">;

export class Backdrop {
  /** 밝은 화면 0, 어두운 화면 1 */
  readonly night = uniform(0);
  /** 새 그림으로 넘어온 만큼 (0 ~ 1) */
  readonly turned = uniform(1);
  /** 아래로 넘기면 1, 위로 넘기면 -1, 밀지 않으면 0 */
  readonly way = uniform(0);
  /** 고운 그림이 보이는 몫 (0 ~ 1) */
  readonly refined = uniform(0);
  /** 바탕이 밝아지는(어두운 화면에서는 어두워지는) 가운데와 반지름. 화면의 몫이다 */
  readonly #middle = uniform(new Vector2());
  readonly #reach = uniform(new Vector2(1, 1));
  readonly #now: TextureNode;
  readonly #fine: TextureNode;
  readonly #old: TextureNode;
  readonly #quad: QuadMesh;

  /** empty: 그림이 오기 전에 자리를 잡아 둘 것 */
  constructor(empty: Texture, bag: Bag) {
    [this.#now, this.#fine, this.#old] = [texture(empty), texture(empty), texture(empty)];
    const material = bag.keep(new NodeMaterial());
    Object.assign(material, { ...OVER, blending: NoBlending, fragmentNode: this.#drawn() });
    this.#quad = new QuadMesh(material);
  }

  /** 바탕의 가운데를 그림 뒤에 둔다. 그림이 폭을 다 쓰면(폰) 바탕도 폭보다 넓게 퍼진다 */
  place({ width, height, left, right, top, bottom }: Area): void {
    this.#middle.value.set((left + right) / 2 / width, (top + bottom) / 2 / height);
    if (right - left > 0.8 * width) this.#reach.value.set(1.15, 0.72);
    else this.#reach.value.set(0.72, 0.86);
  }

  show(
    renderer: WebGPURenderer,
    { now, fine, old }: Record<"now" | "fine" | "old", Texture>,
  ): void {
    this.#now.value = now;
    this.#fine.value = fine;
    this.#old.value = old;
    renderer.setRenderTarget(null);
    renderer.autoClear = true;
    this.#quad.render(renderer);
  }

  #drawn(): Node {
    return Fn(() => {
      const away = length(screenUV.sub(this.#middle).div(this.#reach));
      const ground = (theme: "light" | "dark") => {
        const { middle, edge } = GROUND[theme];
        return mix(uniform(flat(middle)).rgb, uniform(flat(edge)).rgb, smoothstep(0, 1, away));
      };
      const drawn = vec3(linear(mix(ground("light"), ground("dark"), this.night))).toVar();
      const { turned, way } = this;
      for (const [picture, shift, share] of [
        // 옛 그림은 더 빨리 사라진다: 둘이 오래 겹쳐 보이지 않게
        [(at) => this.#old.load(at), turned.mul(-SLIDE.old), turned.oneMinus().pow(2.2)],
        [
          (at) => mix(this.#now.load(at), this.#fine.load(at), this.refined),
          turned.oneMinus().mul(SLIDE.now),
          turned,
        ],
      ] as [Picture, F, F][]) {
        const laid = this.#taken(picture, shift.mul(way), share).toVar();
        drawn.assign(drawn.mul(laid.a.oneMinus()).add(laid.rgb));
      }
      // 어두운 바탕의 옅은 변화가 띠로 보이지 않게 반 칸 안에서 흔든다
      const grain = interleavedGradientNoise(screenCoordinate).sub(0.5).div(255);
      return vec4(encoded(drawn).add(grain), 1);
    })();
  }

  /** 세로로 shift만큼 민 그림에서 이 칸의 색. 색은 진하기를 곱해 둔 값이다 */
  #taken(picture: Picture, shift: F, share: F): Node<"vec4"> {
    const at = screenCoordinate.sub(vec2(0, shift.mul(screenSize.y))).toVar();
    const inside = step(0, at.y).mul(step(at.y, screenSize.y.sub(1)));
    const { rgb, a } = picture(ivec2(at)).toVar();
    const color = neutralToneMapping(rgb.div(max(a, 1e-4)), float(1)) as V3;
    return vec4(color.mul(a), a).mul(inside.mul(share));
  }
}

const linear = (color: V3) => sRGBTransferEOTF(color) as V3;
const encoded = (color: V3) => sRGBTransferOETF(color) as V3;
