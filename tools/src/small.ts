// 시험용 작은 묶음을 만든다 (`fixtures/small/`): 상자 다섯, 단계 넷. 시즌 2의 3D와 단계는 공개 레포에 넣지 않으므로
// 시험은 모두 이것으로 돈다. 가이드의 갈래가 한 번씩은 들어 있다: 앞에서 만든 묶음을 올리기, 손으로 누르기, 렌치로
// 조이기, 뒤집어 선 잇기.
//
//     corepack pnpm small

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import type { Guide, Vec3 } from "../../web/src/contract/guide.ts";
import { glb, type Mesh, pack } from "./glb.ts";

/** 면 여섯을 가진 상자. `slices`로 나누면 x를 따라 자라는 선이 된다 */
function box(id: string, center: Vec3, size: Vec3, slices = 0): Mesh {
  const mesh: Mesh = { id, points: [], faces: [], triangles: [] };
  if (slices) mesh.grown = [];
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
        mesh.grown?.push((sign[0] + 1) / 2);
      }
      mesh.triangles.push(start, start + 1, start + 2, start, start + 2, start + 3);
    }
  }
  return mesh;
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

const meshes = [
  box("base", [0, 0, 5], [40, 30, 10]),
  box("servo", [0, 0, 15], [20, 12, 10]),
  box("lid", [0, 0, 21], [30, 20, 2]),
  box("screw", [10, 6, 21], [3, 3, 8]),
  box("lead", [-30, 0, 5], [20, 4, 2], 12),
];

const guide: Guide = {
  format: 1,
  robot: "small",
  guide: "boxes",
  title: "상자 다섯",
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

const out = resolve(import.meta.dirname, "../../fixtures/small");
const scratch = mkdtempSync(join(tmpdir(), "small-"));
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "guide.json"), JSON.stringify(guide, null, 1) + "\n");
writeFileSync(join(scratch, "parts.glb"), glb(meshes));
pack(join(scratch, "parts.glb"), join(out, "parts.glb"));
rmSync(scratch, { recursive: true });
console.log(`${out}: 부품 ${meshes.length}, 단계 ${guide.chapters.flatMap((c) => c.steps).length}`);
