// 그리는 판. 장면을 반 칸씩 흔들어 여러 번 그리고, 그때마다 선을 그어 겹친다. 겹칠수록 선과 테두리가 매끈해진다.
//
// 한 번 그릴 때 두 장이 나온다: 색, 그리고 번호와 깊이 (ink.ts). 선은 둘째 장을 보고 긋는다.
// - 부품 번호가 다른 칸이 만나면 테두리 (굵게)
// - 같은 부품에서 면 번호가 다르면 모서리 (가늘게)
// - 같은 부품에서 깊이가 갑자기 꺾여도 테두리 (제 몸이 제 몸을 가리는 곳)

import {
  abs,
  bool,
  clamp,
  float,
  floor,
  Fn,
  ivec2,
  max,
  min,
  mix,
  screenCoordinate,
  screenSize,
  select,
  texture,
  uniform,
  vec2,
  vec4,
} from "three/tsl";
import {
  FloatType,
  NearestFilter,
  type Node,
  type OrthographicCamera,
  type PerspectiveCamera,
  RenderTarget,
  RGFormat,
  type Scene,
  type Texture,
  type WebGPURenderer,
} from "three/webgpu";

import type { Bag } from "./bag";
import { lightness } from "./ink";
import { flat, type Lines, LINES } from "./palette";
import { jitter, Pile } from "./pile";
import { FACES } from "./shapes";

/** 같은 부품에서 면이 바뀌는 모서리의 진하기 */
const EDGE = 0.62;
/** 투명하게 한 부품의 면과 선의 진하기 */
const GLASS = { fill: 0.07, line: 0.42 } as const;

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

/** 선을 긋는 데 쓰는 값. 두 벌이 같이 쓴다 */
class Pen {
  readonly reach = uniform(1);
  readonly perDepth = uniform(1);
  /** 깊이가 이만큼 넘게 꺾이면 선이다 [mm] */
  readonly jump = uniform(1);
  readonly dark = uniform(flat(LINES.light.dark));
  readonly light = uniform(flat(LINES.light.light));
  readonly onDark = uniform(0);
}

/**
 * 두 장을 보고 선까지 그은 색. behind는 투명한 부품을 그릴 때만 있다: 단단한 부품의 번호와 깊이이고, 그보다 뒤에 있는 칸은
 * 비운다.
 */
function lined(colors: Texture, numbers: Texture, pen: Pen, behind: Texture | null) {
  return Fn(() => {
    const p = ivec2(screenCoordinate).toVar();
    // 오른쪽, 위, 왼쪽, 아래. 모서리는 한 번만 긋도록 앞의 둘과만 견준다
    const near = [
      vec2(pen.reach, 0),
      vec2(0, pen.reach.negate()),
      vec2(pen.reach.negate(), 0),
      vec2(0, pen.reach),
    ].map((step) => ivec2(clamp(screenCoordinate.add(step), vec2(0), screenSize.sub(1))).toVar());
    const color = texture(colors).load(p).toVar();
    const here = texture(numbers).load(p).xy.toVar();
    const there = near.map((q) => texture(numbers).load(q).xy.toVar());
    const partOf = (value: Node<"vec2">) => floor(value.x.div(FACES));
    const part = partOf(here).toVar();
    const isDark = (c: Node<"vec4">) =>
      select(c.a.greaterThan(0.5), lightness(c.rgb).lessThan(0.33), pen.onDark.greaterThan(0.5));

    let outline: Node<"bool"> = bool(false);
    let corner: Node<"bool"> = bool(false);
    let allDark: Node<"bool"> = behind ? bool(false) : isDark(color);
    there.forEach((other, i) => {
      const parted = partOf(other).notEqual(part).toVar();
      outline = outline.or(parted);
      if (i < 2) corner = corner.or(parted.not().and(other.x.notEqual(here.x)));
      if (!behind) allDark = allDark.and(parted.not().or(isDark(texture(colors).load(near[i]!))));
    });
    const [right, up, left, down] = there.map((other) => other.y) as [D, D, D, D];
    const bend = max(abs(right.add(left).sub(here.y.mul(2))), abs(up.add(down).sub(here.y.mul(2))));
    const bent = part.greaterThan(0).and(bend.mul(pen.perDepth).greaterThan(pen.jump));
    const strength = select(outline.or(bent), float(1), select(corner, float(EDGE), float(0)));

    const { fill, line } = behind ? GLASS : { fill: 1, line: 1 };
    const alpha = color.a.mul(fill);
    const stroke = select(allDark, pen.light, pen.dark).mul(line);
    const drawn = vec4(mix(color.rgb.mul(alpha), stroke, strength), mix(alpha, line, strength));
    if (!behind) return drawn;

    const front = there.reduce<D>(
      (depth, other) => select(other.y.greaterThan(0), min(depth, other.y), depth),
      select(part.greaterThan(0), here.y, float(9)),
    );
    const solid = texture(behind).load(p).xy;
    return select(solid.x.greaterThan(0).and(solid.y.lessThan(front)), vec4(0), drawn);
  })();
}
type D = Node<"float">;

/** 장면 하나를 두 장에 그리고, 선을 그어 겹쳐 쌓는 한 벌 */
class Layer {
  readonly #drawn: RenderTarget;
  readonly #pile: Pile;

  constructor(width: number, height: number, pen: Pen, behind: Texture | null, bag: Bag) {
    const nearest = { minFilter: NearestFilter, magFilter: NearestFilter } as const;
    this.#drawn = bag.keep(new RenderTarget(width, height, { ...nearest, count: 2 }));
    // 번호가 16비트를 넘고 깊이도 고와야 해서 이 장만 32비트다
    Object.assign(this.numbers, { type: FloatType, format: RGFormat });
    this.#pile = new Pile(lined(this.#drawn.textures[0]!, this.numbers, pen, behind), bag);
    this.#pile.size(width, height);
  }

  get numbers(): Texture {
    return this.#drawn.textures[1]!;
  }

  get picture(): Texture {
    return this.#pile.picture;
  }

  size(width: number, height: number): void {
    this.#drawn.setSize(width, height);
    this.#pile.size(width, height);
  }

  shot(renderer: WebGPURenderer, scene: Scene, camera: Camera, i: number): void {
    renderer.setRenderTarget(this.#drawn);
    renderer.autoClear = true;
    renderer.render(scene, camera);
    this.#pile.add(renderer, i);
  }
}

export class Easel {
  readonly #renderer: WebGPURenderer;
  readonly #bag: Bag;
  readonly #pen = new Pen();
  readonly #solid: Layer;
  /** 투명하게 한 부품이 처음 나올 때 만든다 */
  #glass: Layer | null = null;
  #width = 1;
  #height = 1;

  constructor(renderer: WebGPURenderer, bag: Bag) {
    this.#renderer = renderer;
    this.#bag = bag;
    this.#solid = new Layer(1, 1, this.#pen, null, bag);
  }

  setLines({ dark, light, onDark }: Lines): void {
    this.#pen.dark.value = flat(dark);
    this.#pen.light.value = flat(light);
    this.#pen.onDark.value = onDark;
  }

  /** 그림판의 크기 [칸] */
  size(width: number, height: number): void {
    this.#width = width;
    this.#height = height;
    this.#solid.size(width, height);
    this.#glass?.size(width, height);
  }

  /** i번째 장을 그려 앞의 것에 겹친다 (0이면 새로 시작한다). glass: 투명하게 한 부품의 장면 */
  shot(scene: Scene, camera: Camera, i: number, sheet: Sheet, glass: Scene | null = null): void {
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
    this.#pen.reach.value = sheet.stroke;
    this.#pen.perDepth.value = sheet.perDepth;
    this.#pen.jump.value = 1.2 + 9 * sheet.perPixel;
    this.#solid.shot(this.#renderer, scene, camera, i);
    if (!glass) return;
    this.#glass ??= new Layer(this.#width, this.#height, this.#pen, this.#solid.numbers, this.#bag);
    this.#glass.shot(this.#renderer, glass, camera, i);
  }

  /** 겹친 그림 */
  get picture(): Texture {
    return this.#solid.picture;
  }

  /** 투명하게 한 부품만의 그림 */
  get glass(): Texture | null {
    return this.#glass?.picture ?? null;
  }
}

type Camera = PerspectiveCamera | OrthographicCamera;
