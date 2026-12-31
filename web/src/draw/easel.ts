// 그리는 판. 장면을 반 칸씩 흔들어 여러 번 그리고, 그때마다 선을 그어 겹친다. 겹칠수록 선과 테두리가 매끈해진다.
//
// 한 번 그릴 때 두 장이 나온다: 색, 그리고 번호와 깊이. 선은 둘째 장을 보고 긋는다.
// - 부품 번호가 다른 칸이 만나면 테두리 (굵게)
// - 같은 부품에서 면 번호가 다르면 모서리 (가늘게)
// - 같은 부품에서 깊이가 갑자기 꺾여도 테두리 (제 몸이 제 몸을 가리는 곳)

import {
  ConstantAlphaFactor,
  CustomBlending,
  FloatType,
  GLSL3,
  HalfFloatType,
  Mesh,
  NearestFilter,
  OneMinusConstantAlphaFactor,
  OrthographicCamera,
  type PerspectiveCamera,
  PlaneGeometry,
  RGFormat,
  Scene,
  ShaderMaterial,
  type Texture,
  Vector2,
  type WebGLRenderer,
  WebGLRenderTarget,
} from "three";

import type { Bag } from "./bag";
import { flat, type Lines, LINES } from "./palette";

/** 화면 전체를 덮는 네모에 쓰는 꼭짓점 셈 */
export const FULL_VERTEX = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/** 깊이를 보지 않고 덮는 재질의 설정 */
export const OVER = { depthTest: false, depthWrite: false, toneMapped: false } as const;

/** 같은 부품에서 면이 바뀌는 모서리의 진하기 */
const EDGE = 0.62;

const LINE_FRAGMENT = `
uniform highp sampler2D colors, numbers, before;
uniform float perDepth, jump, edge, onDark;
uniform int reach;
uniform vec3 dark, light;
uniform vec2 share;
layout(location = 0) out vec4 outColor;
ivec2 last;
vec2 at(ivec2 p) { return texelFetch(numbers, clamp(p, ivec2(0), last), 0).rg; }
bool isDark(vec4 c) { return c.a > 0.5 ? dot(c.rgb, vec3(0.3, 0.59, 0.11)) < 0.33 : onDark > 0.5; }
void main() {
  last = textureSize(numbers, 0) - 1;
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 near[4] = ivec2[4](ivec2(reach, 0), ivec2(0, reach), ivec2(-reach, 0), ivec2(0, -reach));
  vec4 color = texelFetch(colors, p, 0);
  vec2 here = at(p);
  float part = floor(here.x / 256.0), outline = 0.0, corner = 0.0, depth[4];
  bool allDark = share.y == 1.0 && isDark(color);
  for (int i = 0; i < 4; i++) {
    vec2 there = at(p + near[i]);
    depth[i] = there.y;
    if (floor(there.x / 256.0) != part) {
      outline = 1.0;
      allDark = allDark && isDark(texelFetch(colors, clamp(p + near[i], ivec2(0), last), 0));
    } else if (i < 2 && there.x != here.x) {
      corner = edge;
    }
  }
  float bend = max(abs(depth[0] + depth[2] - 2.0 * here.y), abs(depth[1] + depth[3] - 2.0 * here.y));
  if (outline < 1.0 && part > 0.0 && bend * perDepth > jump) outline = 1.0;
  if (share.y < 1.0) {
    float front = part > 0.0 ? here.y : 9.0;
    for (int i = 0; i < 4; i++) if (depth[i] > 0.0) front = min(front, depth[i]);
    vec2 solid = texelFetch(before, p, 0).rg;
    if (solid.x > 0.0 && solid.y < front) { outColor = vec4(0.0); return; }
  }
  float line = max(outline, corner), alpha = color.a * share.x;
  outColor = vec4(
    mix(color.rgb * alpha, (allDark ? light : dark) * share.y, line),
    mix(alpha, share.y, line));
}`;

/** 한 장을 그릴 때 알아야 하는 것 */
export interface Sheet {
  /** 화면의 크기 [화면 칸] */
  width: number;
  height: number;
  /** 화면 가운데에서 그림 가운데까지 [화면 칸] */
  offset: readonly [number, number];
  /** 선의 굵기 [그림판의 칸] */
  stroke: number;
  /** 깊이 값 1이 몇 mm인가 */
  perDepth: number;
  /** 화면 한 칸이 몇 mm인가 */
  perPixel: number;
}

const fraction = (x: number) => x - Math.floor(x);
/** 반 칸 안에서 고르게 흩어지는 자리 */
const jitter = (i: number): [number, number] => [
  fraction((i + 9) * 0.7320508) - 0.5,
  fraction((i + 9) * 0.2360679) - 0.5,
];

const NEAREST = { minFilter: NearestFilter, magFilter: NearestFilter } as const;

/** 색 한 장과 번호·깊이 한 장 */
interface Pair {
  target: WebGLRenderTarget;
  colors: Texture;
  numbers: Texture;
}

export class Easel {
  readonly #renderer: WebGLRenderer;
  readonly #bag: Bag;
  readonly #quad: Mesh;
  readonly #flatScene = new Scene();
  readonly #flatCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  readonly #line: ShaderMaterial;
  #width = 0;
  #height = 0;
  #solid: Pair | null = null;
  #sum: WebGLRenderTarget | null = null;
  #glass: Pair | null = null;
  #glassSum: WebGLRenderTarget | null = null;

  constructor(renderer: WebGLRenderer, bag: Bag) {
    this.#renderer = renderer;
    this.#bag = bag;
    renderer.setClearColor(0, 0);
    renderer.autoClear = false;
    renderer.localClippingEnabled = true;
    this.#line = bag.keep(
      new ShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: FULL_VERTEX,
        fragmentShader: LINE_FRAGMENT,
        ...OVER,
        uniforms: {
          colors: { value: null },
          numbers: { value: null },
          before: { value: null },
          perDepth: { value: 1 },
          jump: { value: 1 },
          edge: { value: EDGE },
          onDark: { value: 0 },
          reach: { value: 1 },
          dark: { value: flat(LINES.light.dark) },
          light: { value: flat(LINES.light.light) },
          share: { value: new Vector2(1, 1) },
        },
        transparent: true,
        blending: CustomBlending,
        blendSrc: ConstantAlphaFactor,
        blendDst: OneMinusConstantAlphaFactor,
        blendSrcAlpha: ConstantAlphaFactor,
        blendDstAlpha: OneMinusConstantAlphaFactor,
        blendAlpha: 1,
      }),
    );
    this.#quad = new Mesh(bag.keep(new PlaneGeometry(2, 2)), this.#line);
    this.#quad.frustumCulled = false;
    this.#flatScene.add(this.#quad);
  }

  setLines({ dark, light, onDark }: Lines): void {
    const { uniforms } = this.#line;
    uniforms.dark!.value = flat(dark);
    uniforms.light!.value = flat(light);
    uniforms.onDark!.value = onDark;
  }

  /** 그림판의 크기 [칸] */
  size(width: number, height: number): void {
    if (width === this.#width && height === this.#height) return;
    this.#width = width;
    this.#height = height;
    for (const target of [this.#solid?.target, this.#glass?.target]) this.#bag.drop(target);
    for (const target of [this.#sum, this.#glassSum]) this.#bag.drop(target);
    this.#solid = this.#pair();
    this.#sum = this.#heap();
    this.#glass = this.#glassSum = null;
  }

  /** i번째 장을 그려 앞의 것에 겹친다 (0이면 새로 시작한다). glass: 투명하게 한 부품의 장면 */
  shot(scene: Scene, camera: Lens, i: number, sheet: Sheet, glass: Scene | null = null): void {
    if (!this.#solid || !this.#sum) return;
    const { width, height, offset } = sheet;
    const scale = width / this.#width;
    const [x, y] = jitter(i);
    camera.setViewOffset(
      width,
      height,
      offset[0] + x * scale,
      offset[1] + y * scale,
      width,
      height,
    );
    camera.updateProjectionMatrix();
    const { uniforms } = this.#line;
    uniforms.reach!.value = sheet.stroke;
    uniforms.perDepth!.value = sheet.perDepth;
    uniforms.jump!.value = 1.2 + 9 * sheet.perPixel;
    this.#line.blendAlpha = 1 / (i + 1);
    this.#put(scene, camera, this.#solid, this.#sum, 1, 1);
    if (glass) {
      this.#glass ??= this.#pair();
      this.#glassSum ??= this.#heap();
      this.#put(glass, camera, this.#glass, this.#glassSum, 0.07, 0.42);
    }
  }

  /** 겹친 그림 */
  get picture(): Texture | null {
    return this.#sum?.texture ?? null;
  }

  /** 투명하게 한 부품만의 그림 */
  get glass(): Texture | null {
    return this.#glassSum?.texture ?? null;
  }

  /** 화면 전체를 덮는 재질 하나를 그린다 */
  cover(material: ShaderMaterial, target: WebGLRenderTarget | null): void {
    this.#quad.material = material;
    this.#renderer.setRenderTarget(target);
    this.#renderer.render(this.#flatScene, this.#flatCamera);
  }

  /** 장면을 두 장에 그리고, 선을 그어 겹친다. fill과 line은 면과 선의 진하기다 */
  #put(
    scene: Scene,
    camera: Lens,
    from: Pair,
    to: WebGLRenderTarget,
    fill: number,
    line: number,
  ): void {
    const { uniforms } = this.#line;
    this.#renderer.setRenderTarget(from.target);
    this.#renderer.clear();
    this.#renderer.render(scene, camera);
    uniforms.colors!.value = from.colors;
    uniforms.numbers!.value = from.numbers;
    uniforms.before!.value = from === this.#solid ? null : this.#solid?.numbers;
    (uniforms.share!.value as Vector2).set(fill, line);
    this.cover(this.#line, to);
  }

  #pair(): Pair {
    const target = this.#bag.keep(
      new WebGLRenderTarget(this.#width, this.#height, { ...NEAREST, count: 2 }),
    );
    const [colors, numbers] = target.textures as [Texture, Texture];
    // 번호가 16비트를 넘고 깊이도 고와야 해서 이 장만 32비트다
    Object.assign(numbers, { type: FloatType, format: RGFormat });
    return { target, colors, numbers };
  }

  #heap(): WebGLRenderTarget {
    return this.#bag.keep(
      new WebGLRenderTarget(this.#width, this.#height, {
        ...NEAREST,
        type: HalfFloatType,
        depthBuffer: false,
      }),
    );
  }
}

type Lens = PerspectiveCamera | OrthographicCamera;
