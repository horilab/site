// 이번 것을 두드러지게: 둘레의 띠, 들어갈 자리의 옅은 자국, 가려진 부분의 비침.
//
// 이번 것만 따로 한 장에 세 칸으로 찍고(R 이번 것 전부, G 그 가운데 보이는 곳, B 들어갈 자리, A 공구), 그 장의 가장자리를
// 따라 띠를 두른다.

import {
  type BatchedMesh,
  type BufferGeometry,
  Color,
  CustomBlending,
  DoubleSide,
  Group,
  MaxEquation,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  OneFactor,
  OneMinusSrcAlphaFactor,
  type PerspectiveCamera,
  Scene,
  ShaderMaterial,
  type Texture,
  Vector2,
  type WebGLRenderer,
  WebGLRenderTarget,
} from "three";

import type { Bag } from "./bag";
import { type Easel, FULL_VERTEX, OVER } from "./easel";
import type { Inks } from "./ink";
import { flat, type Lines, LINES } from "./palette";
import { FADE, type Fades } from "./present";

/** 가려진 이번 것이 비치는 진하기 */
const HIDDEN_FILL = 0.34;

const FRAGMENT = `
uniform sampler2D mask, picture;
uniform vec2 pixel;
uniform vec3 accent, dark;
uniform float width, hidden;
varying vec2 vUv;
${FADE}
void main() {
  vec4 here = texture2D(mask, vUv);
  vec3 near = vec3(0.0);
  for (int i = 0; i < 20; i++) {
    float angle = float(i) * 0.31415927;
    vec2 step_ = pixel * width * vec2(cos(angle), sin(angle));
    near = max(near, max(texture2D(mask, vUv + step_).rgb, texture2D(mask, vUv + step_ * 0.5).rgb));
  }
  float band = max(near.r - here.r, 0.0), seen = smoothstep(0.2, 0.7, near.g);
  float home = max(near.b - here.b, 0.0);
  float alpha = max(band * mix(0.7, 1.0, seen), here.r * mix(hidden, 0.0, smoothstep(0.0, 0.6, here.g)));
  alpha = max(alpha, max(home * 0.85, here.b * 0.16) * (1.0 - here.r));
  vec4 under = texture2D(picture, vUv);
  float onDark = under.a * (1.0 - smoothstep(0.2, 0.42, dot(under.rgb, vec3(0.3, 0.59, 0.11))));
  vec3 color = mix(accent, vec3(0.5, 0.7, 1.0), 0.75 * onDark);
  alpha *= fade(vUv);
  float tool = min(1.0, here.a * 2.0) * (1.0 - smoothstep(0.5, 0.95, here.a)) * 0.62 * (1.0 - here.r);
  gl_FragColor = vec4(dark * tool, tool) * (1.0 - alpha) + vec4(color * alpha, alpha);
}`;

/** 앞의 것과 견주어 큰 값만 남기는 재질. 겹쳐 그려도 칸마다 0과 1만 있다 */
function stamp(r: number, g: number, b: number, a = 0): MeshBasicMaterial {
  return new MeshBasicMaterial({
    color: new Color(r, g, b),
    opacity: a,
    transparent: true,
    toneMapped: false,
    depthWrite: false,
    side: DoubleSide,
    blending: CustomBlending,
    blendEquation: MaxEquation,
    blendSrc: OneFactor,
    blendDst: OneFactor,
  });
}

/** 제 몸과 같은 깊이라 깜빡이지 않게 눈 쪽으로 조금 당긴다 */
const NEARER = { polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -8 };

/** 이번 것 하나와, 찍을 때 따라갈 자리 */
interface Follower {
  now: Group;
  home: Group;
  from: Object3D;
}

export class Outline {
  readonly #renderer: WebGLRenderer;
  readonly #bag: Bag;
  readonly #scene = new Scene();
  readonly #stage = new Group();
  readonly #edge: ShaderMaterial;
  readonly #stamps;
  #target: WebGLRenderTarget | null = null;
  #followers: Follower[] = [];
  #tool: { stamp: Group; from: Object3D } | null = null;

  constructor(renderer: WebGLRenderer, inks: Inks, fades: Fades, bag: Bag) {
    this.#renderer = renderer;
    this.#bag = bag;
    this.#stage.matrixAutoUpdate = false;
    this.#scene.add(this.#stage);
    const keep = (material: MeshBasicMaterial, more: object = {}) =>
      bag.keep(Object.assign(material, more));
    this.#stamps = {
      all: keep(stamp(1, 0, 0), { depthTest: false }),
      seen: keep(stamp(0, 1, 0), NEARER),
      home: keep(stamp(0, 0, 0.42), { depthTest: false }),
      homeSeen: keep(stamp(0, 0, 1), NEARER),
      wire: keep(growing(stamp(1, 0, 0), inks), { depthTest: false }),
      wireSeen: keep(growing(stamp(0, 1, 0), inks), NEARER),
      tool: keep(stamp(0, 0, 0, 0.5), { depthTest: false }),
      toolSeen: keep(stamp(0, 0, 0, 1), NEARER),
      depth: keep(new MeshBasicMaterial({ colorWrite: false })),
    };
    this.#edge = bag.keep(
      new ShaderMaterial({
        vertexShader: FULL_VERTEX,
        fragmentShader: FRAGMENT,
        ...OVER,
        uniforms: {
          ...fades,
          mask: { value: null },
          picture: { value: null },
          pixel: { value: new Vector2() },
          accent: { value: flat(LINES.light.accent) },
          dark: { value: flat(LINES.light.dark) },
          width: { value: 2 },
          hidden: { value: HIDDEN_FILL },
        },
        transparent: true,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
      }),
    );
  }

  setLines({ accent, dark }: Lines): void {
    this.#edge.uniforms.accent!.value = flat(accent);
    this.#edge.uniforms.dark!.value = flat(dark);
  }

  /** 화면의 크기 [화면 칸]와 칸 하나에 든 그림판의 칸 */
  size(width: number, height: number, ratio: number): void {
    this.#bag.drop(this.#target);
    this.#target = this.#bag.keep(
      new WebGLRenderTarget(width * ratio, height * ratio, { samples: 4 }),
    );
    (this.#edge.uniforms.pixel!.value as Vector2).set(1 / width, 1 / height);
  }

  /** 이번 것을 정한다. movers의 안에 든 부품만 띠를 두르고 화살은 두르지 않는다 */
  set(movers: { from: Object3D; parts: BufferGeometry[] }[], wires: Mesh[], tool: Object3D | null) {
    this.#stage.clear();
    const { all, seen, home, homeSeen, wire, wireSeen, tool: toolAll, toolSeen } = this.#stamps;
    this.#followers = movers.map(({ from, parts }) => {
      const now = new Group().add(...parts.flatMap((g) => [new Mesh(g, all), new Mesh(g, seen)]));
      const there = new Group().add(
        ...parts.flatMap((g) => [new Mesh(g, home), new Mesh(g, homeSeen)]),
      );
      this.#stage.add(now, there);
      return { now, home: there, from };
    });
    for (const { geometry } of wires) {
      this.#stage.add(new Mesh(geometry, wire), new Mesh(geometry, wireSeen));
    }
    this.#tool = null;
    if (tool) {
      const copy = new Group();
      tool.traverse((node) => {
        if (!(node instanceof Mesh)) return;
        for (const material of [toolAll, toolSeen]) {
          const mesh = new Mesh(node.geometry as BufferGeometry, material);
          mesh.position.copy(node.position);
          mesh.quaternion.copy(node.quaternion);
          copy.add(mesh);
        }
      });
      this.#stage.add(copy);
      this.#tool = { stamp: copy, from: tool };
    }
    this.#stage.traverse((node) => {
      node.frustumCulled = false;
    });
  }

  /** 지금 자리에서 찍는다. solid: 가리는 것들의 장면, hide: 그 장면에서 이번 것 */
  shot(
    solid: { scene: Scene; stage: Object3D; batch: BatchedMesh; wires: Mesh[]; hide: Object3D[] },
    camera: PerspectiveCamera,
    entered: readonly number[],
  ): void {
    this.#stage.matrix.copy(solid.stage.matrix);
    this.#stage.matrixWorldNeedsUpdate = true;
    this.#followers.forEach(({ now, home, from }, i) => {
      now.position.copy(from.position);
      now.quaternion.copy(from.quaternion);
      home.visible = (entered[i] ?? 1) < 0.9;
    });
    if (this.#tool) {
      const { stamp: copy, from } = this.#tool;
      copy.position.copy(from.position);
      copy.quaternion.copy(from.quaternion);
      copy.visible = from.visible;
    }

    // 가리는 것들은 깊이만 적는다: 재질을 잠깐 바꿔 그리고 되돌린다
    const swapped = [solid.batch, ...solid.wires].map((mesh) => [mesh, mesh.material] as const);
    const hidden = solid.hide.filter((object) => object.visible);
    for (const [mesh] of swapped) mesh.material = this.#stamps.depth;
    for (const object of hidden) object.visible = false;
    this.#renderer.setRenderTarget(this.#target);
    this.#renderer.clear();
    this.#renderer.render(solid.scene, camera);
    for (const [mesh, material] of swapped) mesh.material = material;
    for (const object of hidden) object.visible = true;
    this.#renderer.render(this.#scene, camera);
  }

  /** 그림 위에 띠를 얹는다. width는 띠의 폭 [화면 칸] */
  show(easel: Easel, picture: Texture | null, width: number): void {
    const { uniforms } = this.#edge;
    uniforms.mask!.value = this.#target?.texture ?? null;
    uniforms.picture!.value = picture;
    uniforms.width!.value = width;
    easel.cover(this.#edge, null);
  }
}

/** 자란 데까지만 찍는다 */
function growing(material: MeshBasicMaterial, inks: Inks): MeshBasicMaterial {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.length_ = inks.grown;
    shader.vertexShader = shader.vertexShader.replace(
      "void main() {",
      "attribute float grown;\nvarying float vGrown;\nvoid main() {\n vGrown = grown;",
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "void main() {",
      "uniform float length_;\nvarying float vGrown;\nvoid main() {\n if (vGrown > length_) discard;",
    );
  };
  material.customProgramCacheKey = () => "growing";
  return material;
}
