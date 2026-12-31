// 시험용 작은 선반을 만든다 (`fixtures/small/`). 진짜 로봇의 3D와 단계는 공개 레포에 넣지 않으므로 시험은 모두 이것으로
// 돈다.
//
// - 상자 팔(boxarm): 관절 둘. 상자 다섯, 단계 넷짜리 가이드가 있다. 가이드의 갈래가 한 번씩은 들어 있다: 앞에서 만든
//   묶음을 올리기, 손으로 누르기, 렌치로 조이기, 뒤집어 선 잇기.
// - 상자 차(boxcar): 관절도 가이드도 없다.
// - 전체 지도: 작은 레포 둘을 그린 것이다 (small-repos.ts).
//
//     corepack pnpm small

import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import type { Guide, Vec3 } from "../../web/src/contract/guide.ts";
import type { Model } from "../../web/src/contract/model.ts";
import { glb, type Mesh, pack } from "./glb.ts";
import { make } from "./map/draw.ts";
import { smallRepos } from "./small-repos.ts";

/** 면 여섯을 가진 상자. `slices`로 나누면 x를 따라 자라는 선이 된다 */
function box(id: string, center: Vec3, size: Vec3, slices = 0): Mesh {
  const mesh: Required<Mesh> = { id, points: [], faces: [], triangles: [], grown: [] };
  const at = (sign: Vec3): Vec3 => [
    center[0] + (sign[0] * size[0]) / 2,
    center[1] + (sign[1] * size[1]) / 2,
    center[2] + (sign[2] * size[2]) / 2,
  ];
  for (let face = 0; face < 6; face++) {
    const axis = face >> 1;
    const side = face % 2 ? 1 : -1;
    const [u, v] = side > 0 ? [(axis + 1) % 3, (axis + 2) % 3] : [(axis + 2) % 3, (axis + 1) % 3];
    const cuts = slices && axis !== 0 ? slices : 1;
    for (let i = 0; i < cuts; i++) {
      const start = mesh.points.length / 3;
      for (const [a, b] of [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ] as const) {
        const sign: Vec3 = [0, 0, 0];
        sign[axis] = side;
        sign[u!] = a * 2 - 1;
        sign[v!] = b * 2 - 1;
        if (cuts > 1) sign[0] = ((i + (sign[0] > 0 ? 1 : 0)) / cuts) * 2 - 1;
        const point = at(sign);
        mesh.points.push(...point);
        mesh.faces.push(face);
        mesh.grown.push((sign[0] + 1) / 2);
      }
      mesh.triangles.push(start, start + 1, start + 2, start, start + 2, start + 3);
    }
  }
  return slices ? mesh : { ...mesh, grown: undefined };
}

/** 점 여덟을 나눠 쓰는 상자. 법선은 누를 때 만든다 */
function block(id: string, center: Vec3, size: Vec3): Mesh {
  const corners = [0, 1, 2, 3, 4, 5, 6, 7];
  return {
    id,
    points: corners.flatMap((i) =>
      center.map((c, k) => c + (((i >> k) & 1) - 0.5) * size[k as 0 | 1 | 2]),
    ),
    // 면마다 네 점을 바깥에서 보아 시계 반대로
    triangles: [
      [0, 2, 3, 1],
      [4, 5, 7, 6],
      [0, 1, 5, 4],
      [2, 6, 7, 3],
      [0, 4, 6, 2],
      [1, 3, 7, 5],
    ].flatMap(([a, b, c, d]) => [a!, b!, c!, a!, c!, d!]),
  };
}

const UP: Vec3 = [0, 0, 1];
const DOWN: Vec3 = [0, 0, -1];
const FRONT: Vec3 = [0.2706, -0.6533, 0.7071];
const view = (up: Vec3, toward: Vec3, center: Vec3) => ({
  up,
  toward,
  center,
  width: 60,
  height: 50,
});

const parts = [
  box("base", [0, 0, 5], [40, 30, 10]),
  box("servo", [0, 0, 15], [20, 12, 10]),
  box("lid", [0, 0, 21], [30, 20, 2]),
  box("screw", [10, 6, 21], [3, 3, 8]),
  box("lead", [-30, 0, 5], [20, 4, 2], 12),
];

const guide: Guide = {
  format: 1,
  robot: "boxarm",
  guide: "boxes",
  title: "상자 다섯",
  made_at: "2026-12-31T05:51:00+09:00",
  parts: [
    { id: "base", name: "받침", look: "black" },
    { id: "servo", name: "서보", look: "servo" },
    { id: "lid", name: "뚜껑", look: "white" },
    { id: "screw", name: "볼트 M3 × 8", look: "metal" },
    { id: "lead", name: "선", look: "wire", grows: true },
  ],
  chapters: [
    {
      id: "bottom",
      title: "아래",
      about: "받침에 서보를 넣습니다",
      steps: [
        {
          id: "servo-into-base",
          print: "0000000000000001",
          title: "서보 넣기",
          todo: "위에서 곧게 내립니다.",
          placed: ["base"],
          moves: [{ parts: ["servo"], path: [{ dir: UP, length: 20 }] }],
          view: view(UP, FRONT, [0, 0, 15]),
          uses: [{ kind: "part", name: "서보", count: 1, parts: ["servo"] }],
          joins: true,
        },
        {
          id: "lid-on-servo",
          print: "0000000000000002",
          title: "뚜껑 누르기",
          todo: "두 곳을 같이 누릅니다.",
          caution: "가운데는 누르지 않습니다.",
          placed: ["base", "servo"],
          moves: [{ parts: ["lid"], path: [{ dir: UP, length: 14 }] }],
          view: view(UP, FRONT, [0, 0, 20]),
          uses: [{ kind: "part", name: "뚜껑", count: 1, parts: ["lid"] }],
          marks: [
            { kind: "push", moves: 0, at: [-12, 0, 22], axis: UP, radius: 1.2 },
            { kind: "push", moves: 0, at: [12, 0, 22], axis: UP, radius: 1.2 },
            { kind: "avoid", moves: 0, at: [0, 0, 22] },
          ],
          compare: {
            around: ["base", "servo"],
            shown: ["lid"],
            view: { toward: [0, -1, 0], right: [1, 0, 0], center: [0, 0, 18], half: 22 },
            wrong: { tilt: { axis: [0, 1, 0], center: [0, 0, 20], angle: 8 }, shift: [0, 0, 2] },
          },
        },
      ],
    },
    {
      id: "top",
      title: "위",
      about: "뚜껑을 조이고 선을 잇습니다",
      steps: [
        {
          id: "lid-screw",
          print: "0000000000000003",
          title: "뚜껑 조이기",
          todo: "닿은 뒤 살짝만 더 돌립니다.",
          placed: ["base", "servo", "lid"],
          moves: [{ parts: ["screw"], path: [{ dir: UP, length: 18 }] }],
          view: view(UP, FRONT, [4, 0, 26]),
          uses: [
            { kind: "screw", name: "볼트", spec: "M3 × 8", count: 1, parts: ["screw"] },
            { kind: "tool", name: "육각렌치", spec: "2 mm", count: 0 },
          ],
          tool: {
            kind: "hex_key",
            size: 2,
            long: 30,
            short: 14,
            turns: [{ at: [10, 6, 25], axis: UP, zero: [1, 0, 0], from: 0, arc: 360, moves: 0 }],
          },
          marks: [{ kind: "word", text: "살짝만" }],
        },
        {
          id: "lead-to-base",
          print: "0000000000000004",
          title: "선 잇기",
          todo: "뒤집어 선을 옆으로 뺍니다.",
          placed: ["base", "servo", "lid", "screw"],
          moves: [],
          wires: ["lead"],
          view: view(DOWN, [0.2706, -0.6533, -0.7071], [-10, 0, 8]),
          uses: [{ kind: "part", name: "선", count: 1, parts: ["lead"] }],
          flips: true,
          marks: [{ kind: "to", at: [-40, 0, 5], dir: [-1, 0, 0], text: "전원으로" }],
        },
      ],
    },
  ],
  overview: { up: UP, toward: FRONT, center: [-5, 0, 13], width: 80, height: 60 },
};

const move = (x: number, y: number, z: number) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1];

const arm: Model = {
  format: 1,
  robot: "boxarm",
  title: "상자 팔",
  order: 1,
  made_at: "2026-12-31T05:51:00+09:00",
  pieces: [
    { id: "base", look: "black", link: 0 },
    { id: "hub", look: "metal", link: 0, turns: true },
    { id: "lower", look: "white", link: 1 },
    { id: "upper", look: "servo", link: 2 },
  ],
  joints: [
    { axis: UP, center: [0, 0, 0], zero: move(0, 0, 60) },
    { axis: [0, 1, 0], center: [0, 0, 100], zero: move(0, 0, 100) },
  ],
  stand: { pose: [20, 60] },
  enter: { pose: [20, 120] },
  across: { pose: [8, 0] },
  down: { pose: [0, 6] },
  view: { toward: [0.4575, -0.8824, 0.1108], fill: 0.9 },
  gather: { at: [0, 60, 0], turn: 0, scale: 1 },
};
const armShapes = [
  block("base", [0, 0, 25], [80, 80, 50]),
  block("hub", [0, 0, 55], [40, 40, 10]),
  block("lower", [0, 0, 50], [30, 30, 100]),
  block("upper", [0, 0, 45], [24, 24, 90]),
];

const car: Model = {
  format: 1,
  robot: "boxcar",
  title: "상자 차",
  order: 2,
  made_at: "2026-12-30T21:00:00+09:00",
  pieces: [
    { id: "body", look: "white", link: 0 },
    { id: "window", look: "glass", link: 0 },
  ],
  stand: {},
  enter: { at: [-80, 0, 0] },
  across: { turn: [0, 0, 7] },
  down: {},
  view: { toward: [0.7639, -0.5942, 0.2517], fill: 0.8 },
  gather: { at: [130, -90, 0], turn: -35, scale: 1 },
};
const carShapes = [
  block("body", [0, 0, 30], [120, 60, 40]),
  block("window", [10, 0, 60], [50, 50, 20]),
];

const ROOT = resolve(import.meta.dirname, "../..");
const SHELF = join(ROOT, "fixtures/small");
const site = (...args: string[]) =>
  execFileSync("cargo", ["run", "-q", "--bin", "site", "--", ...args], { cwd: ROOT })
    .toString()
    .trim();

/** 판 하나를 만들어 내용의 지문으로 이름 지은 폴더에 놓는다. fill은 빈 폴더(edition)를 채우고, scratch는 마음껏 쓴다 */
async function put(place: string, fill: (edition: string, scratch: string) => unknown) {
  const scratch = mkdtempSync(join(tmpdir(), "small-"));
  const folder = join(scratch, "edition");
  mkdirSync(folder);
  await fill(folder, scratch);
  site("check", folder);
  cpSync(folder, join(SHELF, place, site("print", folder)), { recursive: true });
  rmSync(scratch, { recursive: true });
}

/** 3D 하나와 그 설명 */
const solid =
  (name: string, kind: "parts" | "model", inside: object, shapes: Mesh[]) =>
  (folder: string, scratch: string) => {
    writeFileSync(join(folder, `${name}.json`), JSON.stringify(inside, null, 1) + "\n");
    writeFileSync(join(scratch, "raw.glb"), glb(shapes));
    pack(join(scratch, "raw.glb"), join(folder, `${kind}.glb`), kind);
  };

rmSync(SHELF, { recursive: true, force: true });
await put("boxarm/boxes", solid("guide", "parts", guide, parts));
await put("boxarm/model", solid("model", "model", arm, armShapes));
await put("boxcar/model", solid("model", "model", car, carShapes));
await put("map", async (folder, scratch) => make(await smallRepos(scratch), folder));
console.log(site("index", SHELF));
