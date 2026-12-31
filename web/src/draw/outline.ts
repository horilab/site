// 이번 것을 두드러지게: 둘레의 띠, 들어갈 자리의 옅은 자국, 가려진 부분의 비침.
//
// 이번 것만 따로 한 장에 네 칸으로 찍고(R 이번 것 전부, G 그 가운데 보이는 곳, B 들어갈 자리, A 공구), 그 장의 가장자리를
// 따라 띠를 두른다.

import {
  attribute,
  float,
  Fn,
  max,
  min,
  mix,
  screenUV,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import {
  type BufferGeometry,
  CustomBlending,
  DoubleSide,
  Group,
  type Matrix4,
  MaxEquation,
  Mesh,
  type Node,
  NodeMaterial,
  type Object3D,
  OneFactor,
  type PerspectiveCamera,
  QuadMesh,
  RenderTarget,
  Scene,
  type Texture,
  Vector2,
  type WebGPURenderer,
} from "three/webgpu";

import type { Bag } from "./bag";
import { lightness } from "./ink";
import { flat, type Lines, LINES } from "./palette";
import { OVER } from "./pile";
import { type Fades, LAID } from "./present";

/** 가려진 이번 것이 비치는 진하기 */
const HIDDEN_FILL = 0.34;
/** 띠의 가장자리를 찾아 둘러보는 방향의 수 */
const AROUND = 20;

/** 제 몸과 같은 깊이라 깜빡이지 않게 눈 쪽으로 조금 당긴다 */
const NEARER = { polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -8 };
/** 가려도 찍는다 */
const THROUGH = { depthTest: false };

/** 모양을 한 값으로 찍는 도장. 그물은 만든 것을 다시 쓴다 (단계마다 새로 만들면 그리개에 쌓인다) */
class Stamp {
  readonly #material: NodeMaterial;
  readonly #meshes: Mesh[] = [];
  #used = 0;

  constructor(value: Node, more: object, bag: Bag) {
    // 앞의 것과 견주어 큰 값만 남긴다: 겹쳐 찍어도 칸마다 제 값 그대로다
    this.#material = Object.assign(bag.keep(new NodeMaterial()), {
      fragmentNode: value,
      transparent: true,
      forceSinglePass: true,
      depthWrite: false,
      side: DoubleSide,
      blending: CustomBlending,
      blendEquation: MaxEquation,
      blendSrc: OneFactor,
      blendDst: OneFactor,
      ...more,
    });
  }

  rest(): void {
    this.#used = 0;
  }

  of(geometry: BufferGeometry): Mesh {
    const mesh = (this.#meshes[this.#used++] ??= new Mesh(geometry, this.#material));
    mesh.geometry = geometry;
    mesh.frustumCulled = false;
    mesh.position.set(0, 0, 0);
    mesh.quaternion.identity();
    return mesh;
  }
}

/** 이번 것 하나와, 찍을 때 따라갈 자리 */
interface Follower {
  now: Group;
  home: Group;
  from: Object3D;
}

/** 찍을 이번 것 */
export interface Subject {
  /** 움직이는 묶음과 그 부품들. 화살은 두르지 않는다 */
  movers: { from: Object3D; parts: BufferGeometry[] }[];
  /** 자라는 선 */
  wires: BufferGeometry[];
  tool: Group | null;
}

export class Outline {
  readonly #renderer: WebGPURenderer;
  readonly #scene = new Scene();
  readonly #stage = new Group();
  readonly #mask: RenderTarget;
  readonly #stamps;
  readonly #band: QuadMesh;
  readonly #pixel = uniform(new Vector2());
  readonly #accent = uniform(flat(LINES.light.accent));
  readonly #dark = uniform(flat(LINES.light.dark));
  readonly #width = uniform(2);
  readonly #grown = uniform(1);
  #followers: Follower[] = [];
  #tool: { stamp: Group; from: Object3D } | null = null;

  /** picture: 다 그린 그림. 띠의 색을 바탕에 맞추려고 본다 */
  constructor(renderer: WebGPURenderer, picture: Texture, fades: Fades, bag: Bag) {
    this.#renderer = renderer;
    this.#stage.matrixAutoUpdate = false;
    this.#scene.add(this.#stage);
    this.#mask = bag.keep(new RenderTarget(1, 1, { samples: 4 }));

    const stamp = (r: number, g: number, b: number, a: number, more: object) =>
      new Stamp(vec4(r, g, b, a), more, bag);
    const growing = (r: number, g: number, more: object) => {
      const value = Fn(() => {
        attribute("grown", "float").greaterThan(this.#grown).discard();
        return vec4(r, g, 0, 0);
      })();
      return new Stamp(value, more, bag);
    };
    this.#stamps = {
      all: stamp(1, 0, 0, 0, THROUGH),
      seen: stamp(0, 1, 0, 0, NEARER),
      home: stamp(0, 0, 0.42, 0, THROUGH),
      homeSeen: stamp(0, 0, 1, 0, NEARER),
      wire: growing(1, 0, THROUGH),
      wireSeen: growing(0, 1, NEARER),
      tool: stamp(0, 0, 0, 0.5, THROUGH),
      toolSeen: stamp(0, 0, 0, 1, NEARER),
    };
    const band = Object.assign(bag.keep(new NodeMaterial()), {
      ...OVER,
      ...LAID,
      fragmentNode: this.#draw(picture, fades),
    });
    this.#band = new QuadMesh(band);
  }

  setLines({ accent, dark }: Lines): void {
    this.#accent.value = flat(accent);
    this.#dark.value = flat(dark);
  }

  /** 화면의 크기 [화면 칸]와 칸 하나에 든 그림판의 칸 */
  size(width: number, height: number, ratio: number): void {
    this.#mask.setSize(Math.floor(width * ratio), Math.floor(height * ratio));
    this.#pixel.value.set(1 / width, 1 / height);
  }

  /** 이번 것을 정한다 */
  set({ movers, wires, tool }: Subject): void {
    const stamps = this.#stamps;
    for (const stamp of Object.values(stamps)) stamp.rest();
    this.#stage.clear();
    this.#followers = movers.map(({ from, parts }) => {
      const now = new Group();
      const home = new Group();
      for (const part of parts) {
        now.add(stamps.all.of(part), stamps.seen.of(part));
        home.add(stamps.home.of(part), stamps.homeSeen.of(part));
      }
      this.#stage.add(now, home);
      return { now, home, from };
    });
    for (const wire of wires) this.#stage.add(stamps.wire.of(wire), stamps.wireSeen.of(wire));
    this.#tool = tool && { stamp: this.#copy(tool), from: tool };
    if (this.#tool) this.#stage.add(this.#tool.stamp);
  }

  /**
   * 지금 자리에서 찍는다. solid: 가리는 것들을 깊이만 그리는 일, matrix: 물체 전체의 자리, entered: 묶음마다 들어온 만큼,
   * grown: 선이 자란 정도
   */
  shot(
    solid: () => void,
    camera: PerspectiveCamera,
    matrix: Matrix4,
    entered: readonly number[],
    grown: number,
  ): void {
    this.#stage.matrix.copy(matrix);
    this.#stage.matrixWorldNeedsUpdate = true;
    this.#grown.value = grown;
    this.#followers.forEach(({ now, home, from }, i) => {
      now.position.copy(from.position);
      now.quaternion.copy(from.quaternion);
      home.visible = (entered[i] ?? 1) < 0.9;
    });
    if (this.#tool) {
      const { stamp, from } = this.#tool;
      stamp.position.copy(from.position);
      stamp.quaternion.copy(from.quaternion);
      stamp.visible = from.visible;
    }
    this.#renderer.setRenderTarget(this.#mask);
    this.#renderer.autoClear = true;
    solid();
    this.#renderer.autoClear = false;
    this.#renderer.render(this.#scene, camera);
  }

  /** 올린 그림 위에 띠를 얹는다. width는 띠의 폭 [화면 칸], to는 그림을 올린 곳 (null이면 화면) */
  show(width: number, to: RenderTarget | null): void {
    this.#width.value = width;
    this.#renderer.setRenderTarget(to);
    this.#renderer.autoClear = false;
    this.#band.render(this.#renderer);
  }

  /** 공구의 덩어리마다 도장 둘 */
  #copy(tool: Group): Group {
    const copy = new Group();
    for (const node of tool.children) {
      if (!(node instanceof Mesh)) continue;
      for (const stamp of [this.#stamps.tool, this.#stamps.toolSeen]) {
        const mesh = stamp.of(node.geometry as BufferGeometry);
        mesh.position.copy(node.position);
        mesh.quaternion.copy(node.quaternion);
        copy.add(mesh);
      }
    }
    return copy;
  }

  /** 찍은 장에서 띠를 셈한다 */
  #draw(picture: Texture, fades: Fades): Node {
    return Fn(() => {
      const mask = (at: Node<"vec2">) => texture(this.#mask.texture).sample(at);
      const here = mask(screenUV).toVar();
      const near = vec3(0).toVar();
      for (let i = 0; i < AROUND; i++) {
        const angle = (i / AROUND) * 2 * Math.PI;
        const step = vec2(Math.cos(angle), Math.sin(angle)).mul(this.#pixel).mul(this.#width);
        const [far, close] = [screenUV.add(step), screenUV.add(step.mul(0.5))];
        near.assign(max(near, max(mask(far).rgb, mask(close).rgb)));
      }
      const band = max(near.r.sub(here.r), 0);
      const seen = smoothstep(0.2, 0.7, near.g);
      const through = mix(float(HIDDEN_FILL), 0, smoothstep(0, 0.6, here.g));
      const own = max(band.mul(mix(float(0.7), 1, seen)), here.r.mul(through));
      const home = max(max(near.b.sub(here.b), 0).mul(0.85), here.b.mul(0.16));
      const alpha = max(own, home.mul(here.r.oneMinus())).mul(fades.share).toVar();

      const under = texture(picture).sample(screenUV).toVar();
      const onDark = under.a.mul(smoothstep(0.2, 0.42, lightness(under.rgb)).oneMinus());
      const color = mix(this.#accent.rgb, vec3(0.5, 0.7, 1), onDark.mul(0.75));

      const edge = min(here.a.mul(2), 1).mul(smoothstep(0.5, 0.95, here.a).oneMinus());
      const tool = edge.mul(0.62).mul(here.r.oneMinus());
      return vec4(this.#dark.rgb.mul(tool), tool)
        .mul(alpha.oneMinus())
        .add(vec4(color.mul(alpha), alpha));
    })();
  }
}
