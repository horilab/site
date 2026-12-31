// 메인 그림만 띄우는 시험용 쪽. 빛과 겉을 보며 맞추고 그리는 시간을 잴 때 쓴다. 만든 화면(dist)에는 들어가지 않는다.
//
//     window.studio.shot({ id, night, posture, layers }) → 그 자리에서 다 그린 그림 (data URL)

import type { Index } from "../src/contract/index";
import type { Model } from "../src/contract/model";
import { type Posture, STANDING } from "../src/draw/figure";
import { Frame } from "../src/draw/frame";
import { Studio } from "../src/draw/studio";

const get = async (path: string) => {
  const response = await fetch(`/bundles/${path}`);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response;
};

const started = performance.now();
const index = (await (await get("index.json")).json()) as Index;
const frame = new Frame(document.getElementById("root")!);
await frame.ready;
const studio = new Studio(frame.renderer);
const spent: Record<string, number> = { ready: performance.now() - started };
for (const { id, model } of index.robots) {
  const folder = `${id}/model/${model.print}`;
  const [json, glb] = await Promise.all([get(`${folder}/model.json`), get(`${folder}/model.glb`)]);
  const [parsed, data] = [(await json.json()) as Model, await glb.arrayBuffer()];
  const t = performance.now();
  await studio.add(id, parsed, data);
  spent[id] = performance.now() - t;
}

interface Ask {
  /** 없으면 모두 모인 그림 */
  id?: string;
  night?: number;
  posture?: Partial<Posture>;
  /** 겹치는 수. 없으면 끝까지 */
  layers?: number;
}

function area() {
  const [width, height] = [innerWidth, innerHeight];
  const left = 0.4;
  return {
    width,
    height,
    left: width * left,
    right: width * 0.965,
    top: height * 0.075,
    bottom: height * 0.925,
  };
}

function set({ id, night = 0, posture = {} }: Ask): void {
  studio.resize(area(), devicePixelRatio);
  studio.show(id ?? null);
  studio.dim(night);
  studio.pose({ ...STANDING, ...posture });
  studio.turn(1, 0);
}

const tools = {
  spent,
  ids: index.robots.map((robot) => robot.id),
  frame,
  studio,
  set,
  shot(ask: Ask): string {
    set(ask);
    studio.first(1);
    const more = ask.layers ? Math.max(0, (ask.layers - 4) / 2) : Infinity;
    for (let i = 0; i < more && !studio.finished; i++) studio.more();
    return document.querySelector("canvas")!.toDataURL();
  },
  /** 돌리는 동안 한 장에 드는 시간 [ms]: 부르는 데, 그래픽 카드까지 다, 그리고 이어 돌릴 때 장 사이 */
  async time(ask: Ask, share = 1, frames = 60) {
    set(ask);
    const middle = (list: number[], at = 0.5) =>
      +[...list].sort((a, b) => a - b)[Math.floor((list.length - 1) * at)]!.toFixed(1);
    const yaw = (i: number) =>
      studio.pose({ ...STANDING, ...ask.posture, yaw: 0.4 * Math.sin(i / 12) });
    const [call, all, still, gap]: number[][] = [[], [], [], []];
    const settle = settler();
    for (let i = 0; i < 24; i++) {
      await settle();
      yaw(i);
      const t = performance.now();
      studio.first(share);
      call!.push(performance.now() - t);
      await settle();
      all!.push(performance.now() - t);
      const u = performance.now();
      studio.more();
      await settle();
      still!.push(performance.now() - u);
    }
    let last = await next();
    for (let i = 0; i < frames; i++) {
      yaw(i);
      studio.first(share);
      const now = await next();
      gap!.push(now - last);
      last = now;
    }
    return {
      call: middle(call!),
      all: middle(all!),
      still: middle(still!),
      gap: middle(gap!),
      gap95: middle(gap!, 0.95),
    };
  },
};
const next = () => new Promise<number>((done) => requestAnimationFrame(done));
/** 그래픽 카드가 맡은 일을 다 할 때까지 기다린다 */
function settler(): () => Promise<unknown> {
  const { device, gl } = frame.renderer.backend as unknown as {
    device?: { queue: { onSubmittedWorkDone(): Promise<unknown> } };
    gl?: WebGL2RenderingContext;
  };
  const pixel = new Uint8Array(4);
  return async () =>
    device
      ? device.queue.onSubmittedWorkDone()
      : gl!.readPixels(0, 0, 1, 1, gl!.RGBA, gl!.UNSIGNED_BYTE, pixel);
}
export type Tools = typeof tools;
Object.assign(window, { studio: tools });
