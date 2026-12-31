// 모양을 GLB로 쓴다. 시험용 작은 묶음이 쓰고, 진짜 로봇의 묶음은 설계 쪽(Python)이 같은 꼴로 쓴다.
//
// 꼴: 노드 이름이 부품(가이드)이나 덩어리(메인)의 이름이다. 가이드의 부품은 점마다 COLOR_0에 (면 번호 ÷ 255, 선이 자란
// 정도, 0, 1)을 싣고, 법선은 화면이 면마다 셈한다. 이름 붙인 제 칸은 gltfpack이 버리므로 표준 칸에 싣는다. 메인의
// 덩어리는 자리만 싣고 법선은 gltfpack이 만든다.
//
// gltfpack은 모양 전체에 한 눈금을 쓴다. 하나마다 제 크기로 줄여 담고 노드에 자리와 배율을 두어, 눈금이 제 크기의
// 65535분의 1이 되게 한다. 팔 전체를 한 눈금으로 하면 0.01 mm라 맞닿은 면에 얼룩이 생긴다.

import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

/** 부품이나 덩어리 하나의 모양 [mm] */
export interface Mesh {
  id: string;
  /** 점마다 x, y, z */
  points: number[];
  /** 가이드의 부품만: 점마다 면 번호 (0 ~ 254). 면이 다르면 같은 자리라도 점을 따로 둔다 */
  faces?: number[];
  /** 점마다 선이 자란 정도 (0 ~ 1) */
  grown?: number[];
  /** 세모마다 점 셋 */
  triangles: number[];
}

const ARRAY_BUFFER = 34962;
const ELEMENT_ARRAY_BUFFER = 34963;
const FLOAT = 5126;
const UNSIGNED_INT = 5125;
/** 가장 고운 눈금 [mm]. 이보다 고우면 파일만 커진다 */
const GRAIN = 0.0005;

/** 눌리지 않은 GLB */
export function glb(meshes: Mesh[]): Buffer {
  const bytes: Buffer[] = [];
  const views: object[] = [];
  const accessors: object[] = [];
  let offset = 0;

  const put = (
    data: Float32Array | Uint32Array,
    type: "SCALAR" | "VEC3" | "VEC4",
    target: number,
    range?: { min: number[]; max: number[] },
  ): number => {
    const width = { SCALAR: 1, VEC3: 3, VEC4: 4 }[type];
    const body = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    views.push({ buffer: 0, byteOffset: offset, byteLength: body.length, target });
    accessors.push({
      bufferView: views.length - 1,
      componentType: data instanceof Float32Array ? FLOAT : UNSIGNED_INT,
      count: data.length / width,
      type,
      ...range,
    });
    bytes.push(body);
    offset += body.length;
    return accessors.length - 1;
  };

  const nodes: object[] = [];
  const drawn = meshes.map((mesh, index) => {
    const color = mesh.faces?.flatMap((face, i) => [face / 255, mesh.grown?.[i] ?? 0, 0, 1]);
    const axes = [0, 1, 2].map((k) => mesh.points.filter((_, i) => i % 3 === k));
    const low = axes.map((axis) => Math.min(...axis));
    const high = axes.map((axis) => Math.max(...axis));
    const middle = low.map((v, k) => (v + high[k]!) / 2);
    const half = Math.max(GRAIN * 65535, ...high.map((v, k) => v - low[k]!)) / 2;
    const inside = (v: number, k: number) => (v - middle[k]!) / half;
    const range = { min: low.map(inside), max: high.map(inside) };
    nodes.push({ name: mesh.id, mesh: index, translation: middle, scale: [half, half, half] });
    return {
      name: mesh.id,
      primitives: [
        {
          attributes: {
            POSITION: put(
              new Float32Array(mesh.points.map((v, i) => inside(v, i % 3))),
              "VEC3",
              ARRAY_BUFFER,
              range,
            ),
            ...(color && { COLOR_0: put(new Float32Array(color), "VEC4", ARRAY_BUFFER) }),
          },
          indices: put(new Uint32Array(mesh.triangles), "SCALAR", ELEMENT_ARRAY_BUFFER),
        },
      ],
    };
  });

  const body = Buffer.concat(bytes);
  const text = JSON.stringify({
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: meshes.map((_, i) => i) }],
    nodes,
    meshes: drawn,
    accessors,
    bufferViews: views,
    buffers: [{ byteLength: body.length }],
  });
  const json = Buffer.from(text.padEnd(Math.ceil(Buffer.byteLength(text) / 4) * 4, " "));
  return Buffer.concat([
    Buffer.from("glTF"),
    words(2, 12 + 8 + json.length + 8 + body.length),
    words(json.length),
    Buffer.from("JSON"),
    json,
    words(body.length),
    Buffer.from("BIN\0"),
    body,
  ]);
}

function words(...values: number[]): Buffer {
  const out = Buffer.alloc(values.length * 4);
  values.forEach((value, i) => out.writeUInt32LE(value, i * 4));
  return out;
}

/** 누르는 설정. 자리를 16비트로, 이름은 그대로 둔다 */
const COMMON = "-cc -ce ext -kn -km -kv -vp 16".split(" ");
export const PACK = {
  /** 가이드의 부품: 색 칸도 16비트로 그대로 둔다 */
  parts: [...COMMON, "-vc", "16"],
  /** 메인의 덩어리: 0.55 rad보다 꺾인 곳을 모서리로 보고 법선을 만든다 */
  model: [...COMMON, "-vn", "8", "-gn", "31.5127"],
};

/** gltfpack으로 누른다 */
export function pack(from: string, to: string, kind: keyof typeof PACK): void {
  const cli = createRequire(import.meta.url).resolve("gltfpack/cli.js");
  execFileSync(process.execPath, [cli, "-i", from, "-o", to, ...PACK[kind]], { stdio: "pipe" });
}
