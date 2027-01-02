// 메인의 그림. 로봇 하나(또는 모두)를 사진관에 세우고, 빛을 조금씩 옮겨 가며 겹쳐 그린다.
//
// 움직이는 동안은 몇 장만 겹쳐 바로 보인다. 멈추면 보이지 않는 곳에서 고운 그림을 끝까지 겹친 뒤, 보이던 그림과 천천히 바꾼다:
// 겹치는 도중을 보이면 겉이 자글거리다 바뀐다.
// 바닥에는 그림자와 함께 로봇이 비친다: 같은 모형을 바닥 아래로 뒤집어 한 번 더 그린다.

import {
  attribute,
  cameraProjectionMatrix,
  cameraViewMatrix,
  exp,
  float,
  fract,
  fwidth,
  instanceIndex,
  int,
  ivec2,
  length,
  max,
  min,
  mix,
  normalize,
  positionGeometry,
  screenCoordinate,
  smoothstep,
  step,
  texture,
  uniform,
  varying,
  vec3,
  vec4,
} from "three/tsl";
import {
  BackSide,
  Box3,
  type BufferGeometry,
  Color,
  CustomBlending,
  DepthTexture,
  DoubleSide,
  FloatType,
  FrontSide,
  HalfFloatType,
  LessEqualCompare,
  LinearFilter,
  MathUtils,
  Matrix4,
  Mesh,
  NearestFilter,
  NoBlending,
  type Node,
  NodeMaterial,
  OneFactor,
  OneMinusDstAlphaFactor,
  OneMinusSrcAlphaFactor,
  PerspectiveCamera,
  PlaneGeometry,
  RedFormat,
  RenderTarget,
  Scene,
  Vector2,
  Vector3,
  Vector4,
  WebGLCoordinateSystem,
  type WebGPURenderer,
} from "three/webgpu";

import type { Model, Stance } from "../contract/model";
import { Backdrop } from "./backdrop";
import { Bag } from "./bag";
import { Figure, leaning } from "./figure";
import type { Drawing } from "./frame";
import { CELLS, Lamps, ROW } from "./lamps";
import { Light, listed } from "./light";
import type { Area } from "./moment";
import { jitter, Pile } from "./pile";

/** 고운 그림에 겹치는 수와, 멈춘 뒤 장마다 더하는 수 */
const FULL = 112;
const MORE = 2;
/** 움직이는 동안 한 장에 겹치는 수 */
const QUICK = 4;
/** 고운 그림이 나타나는 시간과, 다시 움직일 때 사라지는 시간 [초] */
const REFINE = { come: 0.6, go: 0.15 } as const;
/** 가장자리를 재는 점의 수 (그림판의 칸마다) */
const SAMPLES = 4;
/** 그림자 판의 한 변 [칸] */
const ATLAS = 2048;
/**
 * 그늘을 흐리는 반지름 [그림자 판의 칸]: 로봇의 겉과 바닥. 움직이는 동안에는 겹치는 수가 적어 그늘이 하나씩 따로 보이므로 넓게
 * 흐려 섞는다: 바닥은 로봇에서 멀어 더 넓게 흐린다
 */
const SOFT = { quick: [3, 20], fine: [1.4, 1.4] } as const;

/** 모두 모인 그림을 보는 쪽과 채우는 몫 */
const GATHERED = { toward: [560, -1080, 470], fill: 0.95 } as const;
/** 바닥에 비친 모습의 진하기: 밝은 화면, 어두운 화면 */
const MIRROR = [0.24, 0.36] as const;
/** 비친 모습이 옅어지는 빠르기 (둘레 공의 반지름만큼 높아질 때)와, 번쩍이는 자리의 밝기의 끝 */
const FADE = 5;
const BRIGHT = 1.4;
/** 한 장에 감당하는 몫이 이보다 작은 기계에서는 움직이는 동안 바닥에 비친 모습을 그리지 않는다 */
const MIRRORED = 0.25;
/** 바닥 그림자의 진하기: 밝은 화면, 어두운 화면 */
const SHADE = [0.85, 0.8] as const;
/** 바닥에 떨어진 빛의 진하기와 그 밝기. 어두운 화면에서 검은 부품이 바탕에 묻히지 않게 한다 */
const POOL = [0, 0.13] as const;
const LIT = "#4f5356";

/**
 * 손을 뻗는 면: 로봇의 한가운데를 가리키면 앞으로 이만큼 나오고, 옆으로 이만큼 벗어나면 로봇의 바로 옆이다 (가장 멀리 뻗는 길이의
 * 몫). 그리고 이보다 낮은 데로는 뻗지 않는다: 받침 둘레에는 손이 들어갈 자리가 없다
 */
const REACH = { ahead: 0.55, aside: 0.9, low: 0.36 } as const;

/** 둘레 공 */
interface Ball {
  center: Vector3;
  radius: number;
}

/** 장면에 선 모형 하나 */
interface Cast {
  figure: Figure;
  /** 보이는 것들과 (그 가운데 바닥에 비친 것), 그림자를 재는 것들 */
  meshes: Mesh[];
  mirrored: Mesh;
  shadows: Mesh[];
}

export class Studio implements Drawing {
  readonly #renderer: WebGPURenderer;
  readonly #bag = new Bag();
  readonly #scene = new Scene();
  readonly #shadowScene = new Scene();
  readonly #camera = new PerspectiveCamera(17, 1, 50, 12000);
  readonly #lamps = new Lamps();
  readonly #light: Light;
  readonly #atlas: RenderTarget;
  readonly #one: RenderTarget;
  readonly #backdrop: Backdrop;
  /** 움직이는 동안의 그림, 멈춘 뒤의 고운 그림, 넘길 때 밀려나는 옛 그림 */
  #now: Pile;
  #fine: Pile;
  #old: Pile;
  readonly #casts = new Map<string, Cast>();

  readonly #eye = uniform(new Vector3());
  readonly #space = listed(this.#lamps.spaces, "mat4");
  /** 바닥: 가운데 x, y와 반지름, 눈금 줄의 진하기 */
  readonly #floor = uniform(new Vector4(0, 0, 1, 0));
  readonly #ink = uniform(0);
  readonly #shade = uniform(0);
  readonly #pool = uniform(0);
  readonly #mirror = uniform(0);
  /** 비친 모습을 흐리는 어긋남: 높이 1에 옆으로 얼마, 위아래로 얼마 */
  readonly #smear = uniform(new Vector2());
  readonly #webgl: boolean;

  /** 보이는 로봇. null이면 모두 모인다 */
  #shown: string | null = null;
  #area: Area | null = null;
  #offset: readonly [number, number] = [0, 0];
  #ratio = 1;
  /** 로봇마다의 모습(없으면 서 있다)과, 끌어서 돌린 각 */
  #stances: ReadonlyMap<string, Stance> = new Map();
  #yaw = 0;
  #ball: Ball = { center: new Vector3(), radius: 1 };
  /** 고운 그림에 겹친 수와, 그것이 보이는 몫 (0 ~ 1) */
  #drawn = 0;
  #refined = 0;
  #last = 0;

  constructor(renderer: WebGPURenderer) {
    this.#renderer = renderer;
    this.#webgl = renderer.coordinateSystem === WebGLCoordinateSystem;
    this.#camera.up.set(0, 0, 1);
    const bag = this.#bag;

    const depth = new DepthTexture(ATLAS, ATLAS, FloatType);
    depth.compareFunction = LessEqualCompare;
    depth.minFilter = depth.magFilter = LinearFilter;
    this.#atlas = bag.keep(
      new RenderTarget(ATLAS, ATLAS, { depthTexture: depth, format: RedFormat }),
    );
    this.#light = new Light(this.#lamps, depth);

    const nearest = { minFilter: NearestFilter, magFilter: NearestFilter } as const;
    this.#one = bag.keep(
      new RenderTarget(1, 1, { ...nearest, type: HalfFloatType, samples: SAMPLES }),
    );
    const sheet = texture(this.#one.texture).load(ivec2(screenCoordinate));
    const type = renderer.hasFeature("float32-blendable") ? FloatType : HalfFloatType;
    const pile = () => new Pile(sheet, bag, type);
    [this.#now, this.#fine, this.#old] = [pile(), pile(), pile()];
    this.#backdrop = new Backdrop(this.#now.picture, bag);
    this.#scene.add(this.#ground());
  }

  dispose(): void {
    this.#bag.dispose();
  }

  /** 로봇 하나를 들인다. 고르기 전에는 보이지 않는다 */
  async add(id: string, model: Model, data: ArrayBuffer): Promise<void> {
    const figure = await Figure.read(model, data, this.#bag);
    const cast = this.#cast(figure);
    this.#casts.set(id, cast);
    this.#scene.add(...cast.meshes);
    this.#shadowScene.add(...cast.shadows);
    this.#choose();
  }

  has(id: string): boolean {
    return this.#casts.has(id);
  }

  /** 화면의 크기와 그림의 자리. ratio는 화면 한 칸에 든 그림판의 칸이다 */
  resize(area: Area, ratio: number): void {
    const [width, height] = [area.width, area.height].map((x) => Math.floor(x * ratio)) as [
      number,
      number,
    ];
    if (width !== this.#one.width || height !== this.#one.height) {
      this.#one.setSize(width, height);
      for (const pile of [this.#now, this.#fine, this.#old]) pile.size(width, height);
      this.#refined = 0;
    }
    this.#area = area;
    this.#ratio = ratio;
    this.#backdrop.place(area);
    this.#aim();
  }

  /** 로봇 하나를 보이거나(이름) 모두 모은다(null). 지금 그림은 옛 그림으로 남아 넘길 때 쓴다 */
  show(id: string | null): void {
    this.#shown = id;
    if (this.#refined > 0.5) [this.#fine, this.#old] = [this.#old, this.#fine];
    else [this.#now, this.#old] = [this.#old, this.#now];
    this.#refined = 0;
    this.#choose();
  }

  /** 로봇마다의 모습과, 끌어서 돌린 각 [rad] */
  pose(stances: ReadonlyMap<string, Stance>, yaw: number): void {
    this.#stances = stances;
    this.#yaw = yaw;
    this.#set();
  }

  #set(standing = false): void {
    const points: Vector3[] = [];
    for (const { figure } of this.#visible()) {
      const { model } = figure;
      const stance = (!standing && this.#stances.get(model.robot)) || model.stand;
      const yaw = standing ? 0 : this.#yaw;
      figure.set({ stance, yaw, gathered: this.#shown === null });
      points.push(...figure.ends());
    }
    if (points.length) this.#ball = ballOf(points, new Box3());
  }

  /** 화면의 이 자리를 가리킬 때 로봇이 갈 모습. 팔은 손끝을 그리로 뻗고, 팔이 아닌 것은 그쪽으로 간다 */
  toward(id: string, [x, y]: readonly [number, number]): Stance | null {
    const cast = this.#casts.get(id);
    if (!cast || !this.#area) return null;
    const { model, arm, home, middle } = cast.figure;
    const { width, height, left, right, top, bottom } = this.#area;
    const camera = this.#camera;
    camera.setViewOffset(width, height, ...this.#offset, width, height);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const root = new Matrix4().makeRotationZ(this.#yaw);
    if (this.#shown === null) root.premultiply(home);

    // 로봇이 서 있는 자리에서 벗어난 만큼 간다: 로봇을 바로 가리키면 그대로 서 있다
    const own = middle.clone().applyMatrix4(root).project(camera);
    const share = (at: number, whole: number, mine: number, room: number) =>
      MathUtils.clamp(((at / whole) * 2 - 1 - mine) / (room / whole), -1, 1);
    const aside = share(x, width, own.x, right - left);
    const look = leaning(model, arm ? 0 : aside, share(y, height, -own.y, bottom - top));
    if (!arm) return look;

    // 손은 그림의 자리 안에서만 움직인다: 글 위로 나가지 않는다
    const [across, along] = [MathUtils.clamp(x, left, right), MathUtils.clamp(y, top, bottom)];
    const from = camera.position;
    const ray = new Vector3((across / width) * 2 - 1, 1 - (along / height) * 2, 0.5)
      .unproject(camera)
      .sub(from);
    const foot = new Vector3().setFromMatrixPosition(root);
    const long = arm.long * root.getMaxScaleOnAxis();
    const out = from.clone().sub(foot).setZ(0).normalize();
    const at = (ahead: number) =>
      from.clone().addScaledVector(ray, (ahead - from.clone().sub(foot).dot(out)) / ray.dot(out));
    const beside = at(0).sub(foot).cross(out).z / (REACH.aside * long);
    const to = at(REACH.ahead * long * Math.max(0, 1 - beside * beside));
    to.applyMatrix4(root.invert());
    to.z = Math.max(to.z, REACH.low * arm.long);
    return { ...look, pose: arm.reach(look.pose ?? [], to) };
  }

  /** 밝은 화면(0)과 어두운 화면(1) 사이 */
  dim(night: number): void {
    this.#light.dim(night);
    this.#backdrop.night.value = night;
    this.#mirror.value = MathUtils.lerp(...MIRROR, night);
    this.#shade.value = MathUtils.lerp(...SHADE, night);
    this.#pool.value = MathUtils.lerp(...POOL, night);
    this.#ink.value = night;
  }

  /** 새 그림으로 넘어온 만큼 (0 ~ 1). way: 아래로 넘기면 1, 위로 넘기면 -1, 밀지 않으면 0 */
  turn(turned: number, way: number): void {
    this.#backdrop.turned.value = turned;
    this.#backdrop.way.value = way;
  }

  first(share: number): void {
    if (!this.#area) return;
    this.#drawn = 0;
    const count = Math.max(1, Math.round(QUICK * share));
    this.#reflect(share >= MIRRORED);
    for (let i = 0; i < count; i++) this.#shot(this.#now, i, SOFT.quick);
    this.#reflect(true);
    this.#present(-1 / REFINE.go);
  }

  more(): void {
    if (!this.#area) return;
    // 보이는 그림 위에는 겹치지 않는다: 앞의 고운 그림이 사라진 뒤에 새로 겹친다
    if (!this.#drawn && this.#refined) this.#present(-1 / REFINE.go);
    for (let k = 0; k < MORE && !this.#refined && this.#drawn < FULL; k++)
      this.#shot(this.#fine, this.#drawn++, SOFT.fine);
    if (this.#drawn >= FULL) this.#present(1 / REFINE.come);
  }

  get finished(): boolean {
    return this.#drawn >= FULL && this.#refined >= 1;
  }

  /** 화면에 올린다. speed: 고운 그림이 나타나는(음수면 사라지는) 빠르기 [1/초] */
  #present(speed: number): void {
    const now = performance.now();
    const gap = Math.min((now - this.#last) / 1000, 0.05);
    this.#last = now;
    this.#refined = MathUtils.clamp(this.#refined + gap * speed, 0, 1);
    this.#backdrop.refined.value = MathUtils.smoothstep(this.#refined, 0, 1);
    this.#backdrop.show(this.#renderer, {
      now: this.#now.picture,
      fine: this.#fine.picture,
      old: this.#old.picture,
    });
  }

  #reflect(on: boolean): void {
    for (const cast of this.#visible()) cast.mirrored.visible = on;
  }

  #visible(): Cast[] {
    if (this.#shown === null) return [...this.#casts.values()];
    const cast = this.#casts.get(this.#shown);
    return cast ? [cast] : [];
  }

  #choose(): void {
    const visible = new Set(this.#visible());
    for (const cast of this.#casts.values())
      for (const mesh of [...cast.meshes, ...cast.shadows]) mesh.visible = visible.has(cast);
    this.#aim();
  }

  /** 서 있는 모습이 자리에 꽉 차게 겨누고, 그 둘레에 빛을 세운다 */
  #aim(): void {
    const casts = this.#visible();
    if (!this.#area || !casts.length) return;
    const { width, height, left, right, top, bottom } = this.#area;
    const { toward, fill } = this.#shown === null ? GATHERED : casts[0]!.figure.model.view;
    this.#set(true);
    const points = casts.flatMap(({ figure }) => figure.ends());
    const out = new Vector3(...toward).normalize();
    const side = new Vector3().crossVectors(this.#camera.up, out).normalize();
    const rise = new Vector3().crossVectors(out, side);
    const seen = new Box3().setFromPoints(
      points.map((p) => new Vector3(p.dot(side), p.dot(rise), p.dot(out))),
    );
    const size = seen.getSize(new Vector3());
    const middle = seen.getCenter(new Vector3());
    const need =
      Math.max((size.y * height) / (bottom - top), (size.x * height) / (right - left)) / fill;

    const camera = this.#camera;
    const center = new Vector3()
      .addScaledVector(side, middle.x)
      .addScaledVector(rise, middle.y)
      .addScaledVector(out, middle.z);
    const far = need / 2 / Math.tan(MathUtils.degToRad(camera.fov / 2));
    camera.position.copy(center).addScaledVector(out, far);
    camera.lookAt(center);
    camera.aspect = width / height;
    camera.near = Math.max(10, far - 3 * this.#ball.radius);
    camera.far = far + 12 * this.#ball.radius;
    this.#eye.value.copy(camera.position);
    this.#offset = [width / 2 - (left + right) / 2, height / 2 - (top + bottom) / 2];

    const { center: middleOf, radius } = this.#ball;
    this.#lamps.stand(middleOf, radius, out);
    this.dim(this.#backdrop.night.value);
    this.#floor.value.set(middleOf.x, middleOf.y, radius, this.#shown === null ? 1 : 0);
    this.#set();
  }

  /** i번째 장을 그려 pile에 겹친다. 장마다 빛의 점을 옮겨 그림자를 새로 잰다 */
  #shot(pile: Pile, i: number, [soft, softFloor]: readonly [number, number]): void {
    const renderer = this.#renderer;
    renderer.autoClear = true;
    this.#lamps.aim(i, this.#ball);
    renderer.setRenderTarget(this.#atlas);
    renderer.render(this.#shadowScene, this.#camera);
    this.#light.soft.value = soft;
    this.#light.softFloor.value = softFloor;
    this.#light.turn.value = i * 2.399963;
    this.#light.grain.value = (2.3 * this.#ball.radius * ROW) / ATLAS;

    const { width, height } = this.#area!;
    const [x, y] = jitter(i);
    const [left, top] = this.#offset;
    const step = 1 / this.#ratio;
    this.#camera.setViewOffset(width, height, left + x * step, top + y * step, width, height);
    this.#camera.updateProjectionMatrix();
    const [across, along] = jitter(i * 7 + 3);
    this.#smear.value.set(across * 0.07, along * 0.16);
    renderer.setRenderTarget(this.#one);
    renderer.render(this.#scene, this.#camera);
    pile.add(renderer, i);
  }

  /** 모형 하나를 그리는 것들: 그대로, 바닥에 비친 것, 비치는 조각, 그리고 그림자를 재는 것 */
  #cast(figure: Figure): Cast {
    const packed = attribute("position", "vec4");
    const piece = int(packed.w.mul(65535).add(0.5));
    const place = listed(figure.places, "mat4")(piece);
    const at = place.mul(vec4(packed.xyz, 1)).xyz;
    const straight = place.mul(vec4(attribute("normal", "vec4").xyz, 0)).xyz;
    const spot = {
      at: varying(at),
      normal: normalize(varying(straight)),
      look: varying(listed(figure.looks, "vec4")(piece)),
    };
    const shaded = (eye: Node<"vec3">) => {
      const { look } = spot;
      const [rough, metal] = [look.w.abs(), step(look.w, 0)];
      return this.#light.shade({ ...spot, color: look.rgb, rough, metal, eye });
    };
    const clip = (world: Node<"vec3">) =>
      cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(world, 1));

    const make = (geometry: BufferGeometry, order: number, material: Partial<NodeMaterial>) => {
      const made = Object.assign(this.#bag.keep(new NodeMaterial()), material);
      const mesh = new Mesh(geometry, made);
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      return mesh;
    };

    const solid = make(figure.solid.fine, 0, {
      vertexNode: clip(at),
      fragmentNode: vec4(shaded(this.#eye), 1),
      blending: NoBlending,
      side: FrontSide,
    });

    // 바닥에 비친 것: 높은 곳일수록 옅고 흐리다
    const shift = this.#smear.mul(at.z);
    const under = vec3(
      at.x.add(shift.x),
      at.y.add(shift.x.mul(0.7)),
      at.z.negate().sub(shift.y.abs()),
    );
    const below = vec3(this.#eye.x, this.#eye.y, this.#eye.z.negate());
    const share = exp(spot.at.z.div(this.#floor.z).mul(-FADE)).mul(this.#mirror);
    const mirrored = make(figure.solid.fine, 1, {
      vertexNode: clip(under),
      fragmentNode: vec4(min(shaded(below), BRIGHT).mul(share), share),
      blending: NoBlending,
      side: BackSide,
    });

    const meshes = [solid, mirrored];
    const shadows = [this.#shadow(figure.solid.coarse, at, CELLS)];
    if (figure.clear) {
      const cover = float(0.66);
      meshes.push(
        make(figure.clear.fine, 3, {
          vertexNode: clip(at),
          fragmentNode: vec4(shaded(this.#eye).mul(cover), cover),
          transparent: true,
          blending: CustomBlending,
          blendSrc: OneFactor,
          blendDst: OneMinusSrcAlphaFactor,
        }),
      );
      // 비치는 것은 두 칸에 하나꼴로만 그늘을 만들어 반만 가린다
      shadows.push(this.#shadow(figure.clear.coarse, at, CELLS / 2));
    }
    return { figure, meshes, mirrored, shadows };
  }

  /** 빛의 칸마다 본 깊이를 그림자 판의 제 자리에 그린다 */
  #shadow(geometry: BufferGeometry, at: Node<"vec3">, count: number): Mesh {
    const cell = int(instanceIndex).mul(CELLS / count);
    const place = this.#space(cell).mul(vec4(at, 1));
    // WebGL의 깊이는 -1 ~ 1이다
    const depth = this.#webgl ? place.z.mul(2).sub(place.w) : place.z;
    const material = Object.assign(this.#bag.keep(new NodeMaterial()), {
      vertexNode: vec4(place.xy, depth, place.w),
      fragmentNode: vec4(0),
      side: DoubleSide,
    });
    const mesh = new Mesh(geometry, material);
    mesh.count = count;
    mesh.frustumCulled = false;
    return mesh;
  }

  /** 바닥: 그림자를 바탕 위에 얹고, 모두 모인 그림에서는 눈금 줄을 긋는다 */
  #ground(): Mesh {
    const flat = positionGeometry.xy.mul(this.#floor.z.mul(5)).add(this.#floor.xy);
    const at = varying(vec3(flat, 0));
    const away = length(at.xy.sub(this.#floor.xy)).div(this.#floor.z);
    const near = smoothstep(1.4, 3.2, away).oneMinus();
    const light = this.#light.floor(at).toVar();
    const shade = light.x.mul(this.#shade).mul(near);
    const pool = min(light.y.mul(this.#pool), 1).mul(exp(away.mul(away).mul(-1.1)));
    const rule = (every: number, wide: number) => {
      const cell = at.xy.div(every);
      const off = fract(cell.sub(0.5)).sub(0.5).abs().div(fwidth(cell));
      return smoothstep(wide, wide + 1, min(off.x, off.y)).oneMinus();
    };
    const line = max(rule(50, 0).mul(0.3), rule(250, 0.25))
      .mul(this.#floor.w)
      .mul(mix(0.17, 0.13, this.#ink))
      .mul(smoothstep(0.5, 1.5, away).oneMinus());
    const material = Object.assign(this.#bag.keep(new NodeMaterial()), {
      vertexNode: cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(flat, 0, 1)),
      // 그늘 위에 떨어진 빛, 그 위에 눈금 줄
      fragmentNode: mix(
        vec4(uniform(new Color(LIT)).rgb.mul(pool), mix(shade, 1, pool)),
        vec4(vec3(this.#ink), 1),
        line,
      ),
      transparent: true,
      depthWrite: false,
      blending: CustomBlending,
      // 비친 모습의 밑에 깐다: 비친 모습은 그늘에 어두워지지 않는다
      blendSrc: OneMinusDstAlphaFactor,
      blendDst: OneFactor,
    });
    const mesh = new Mesh(this.#bag.keep(new PlaneGeometry(2, 2)), material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    return mesh;
  }
}

function ballOf(points: Vector3[], box: Box3): Ball {
  const center = box.setFromPoints(points).getCenter(new Vector3());
  const radius = Math.sqrt(Math.max(...points.map((point) => point.distanceToSquared(center))));
  return { center, radius: radius * 1.04 };
}
