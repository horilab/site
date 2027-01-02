import { Box3, Vector3 } from "three/webgpu";
import { describe, expect, it } from "vitest";

import type { Model, Stance } from "../src/contract/model";
import { Bag } from "../src/draw/bag";
import { coarse } from "../src/draw/coarse";
import { Figure, leaning, PIECES } from "../src/draw/figure";
import { CELLS, Lamps, ROW } from "../src/draw/lamps";
import { models } from "./small";

const { arm, car } = models;
const stood = (model: Model, stand: Stance): Model => ({ ...model, stand });

/** 이 모습으로 섰을 때 차지하는 자리 */
async function space(model: Model, shapes: ArrayBuffer, gathered = false): Promise<number[]> {
  const figure = await Figure.read(model, shapes, new Bag());
  figure.set({ stance: model.stand, yaw: 0, gathered });
  const { min, max } = new Box3().setFromPoints(figure.ends());
  return [...min.toArray(), ...max.toArray()];
}
function near(found: number[], wanted: number[]): void {
  expect(found).toHaveLength(wanted.length);
  found.forEach((value, i) => expect(value).toBeCloseTo(wanted[i]!, 1));
}

describe("관절각대로 세운다", () => {
  it("모두 0도면 곧게 선다", async () => {
    const model = stood(arm.model, { pose: [0, 0] });
    near(await space(model, arm.shapes()), [-40, -40, 0, 40, 40, 250]);
    const { middle } = await Figure.read(model, arm.shapes(), new Bag());
    near(middle.toArray(), [0, 0, 125]);
  });

  it("둘째 관절이 눕고 첫 관절이 그 쪽을 돌린다", async () => {
    // 눕힌 위 상자는 160 mm 높이에서 옆으로 90 mm 뻗는다
    const lying = await space(stood(arm.model, { pose: [0, 90] }), arm.shapes());
    near(lying, [-40, -40, 0, 90, 40, 172]);
    const turned = await space(stood(arm.model, { pose: [90, 90] }), arm.shapes());
    near(turned, [-40, -40, 0, 40, 90, 172]);
  });

  it("다음 관절과 같이 도는 조각은 그 관절만큼 돈다", async () => {
    const read = (pose: number[]) =>
      Figure.read(stood(arm.model, { pose }), arm.shapes(), new Bag());
    const corner = async (pose: number[], piece: string) => {
      const figure = await read(pose);
      const at = figure.model.pieces.findIndex(({ id }) => id === piece);
      return figure.places[at]!.elements.slice(0, 2);
    };
    // 받침은 그대로 있고, 받침에 든 출력 쪽은 따라 돈다
    expect(await corner([90, 0], "base")).toEqual(await corner([0, 0], "base"));
    expect(await corner([90, 0], "hub")).not.toEqual(await corner([0, 0], "hub"));
  });

  it("모일 때는 제가 설 자리에 선다", async () => {
    const [x, y, z] = arm.model.gather.at;
    const lying = stood(arm.model, { pose: [0, 90], turn: [0, 0, 90] });
    near(await space(lying, arm.shapes(), true), [x - 40, y - 40, z, x + 40, y + 90, z + 172]);
  });
});

describe("가리키는 쪽으로 간다", () => {
  it("벗어난 만큼 옆과 아래의 모습을 더하고, 바로 가리키면 그대로 선다", () => {
    expect(leaning(arm.model, 0, 0, 0).pose).toEqual(arm.model.stand.pose);
    expect(leaning(arm.model, 1, -1, 0).pose).toEqual([28, 54]);
    expect(leaning(car.model, -0.5, 1, 0).turn).toEqual([0, 0, -3.5]);
  });

  it("반 바퀴 돌려세운 로봇은 거꾸로 돌아 가리키는 쪽을 본다", () => {
    expect(leaning(car.model, -0.5, 1, Math.PI).turn).toEqual([0, 0, 3.5]);
  });

  it("끌어서 돌린 각은 간 자리에서 더 돈다", async () => {
    const figure = await Figure.read(arm.model, arm.shapes(), new Bag());
    const stance: Stance = { pose: [0, 90], at: [10, 0, 0] };
    figure.set({ stance, yaw: Math.PI / 2 });
    const { min, max } = new Box3().setFromPoints(figure.ends());
    near([...min.toArray(), ...max.toArray()], [-30, -40, 0, 50, 90, 172]);
  });
});

describe("한 덩어리로 묶는다", () => {
  it("뒤가 비치는 조각만 따로 묶는다", async () => {
    const plain = await Figure.read(car.model, car.shapes(), new Bag());
    expect(plain.clear).toBeNull();
    const pieces = car.model.pieces.map((piece) =>
      piece.id === "window" ? { ...piece, look: "frost" as const } : piece,
    );
    const { solid, clear } = await Figure.read({ ...car.model, pieces }, car.shapes(), new Bag());
    const corners = [plain.solid, solid, clear!].map(({ fine }) => fine.getIndex()!.count);
    expect(corners).toEqual([72, 36, 36]);
  });

  it("만든 것은 장부로 다 치운다", async () => {
    const bag = new Bag();
    const { solid } = await Figure.read(car.model, car.shapes(), bag);
    let gone = 0;
    for (const geometry of [solid.fine, solid.coarse])
      geometry.addEventListener("dispose", () => gone++);
    bag.dispose();
    expect(gone).toBe(2);
  });

  it("조각이 너무 많으면 까닭을 말한다", async () => {
    const pieces = Array.from({ length: PIECES + 1 }, () => car.model.pieces[0]!);
    await expect(Figure.read({ ...car.model, pieces }, car.shapes(), new Bag())).rejects.toThrow(
      /조각/,
    );
  });
});

describe("그림자에 쓰는 성긴 모양", () => {
  // 한 변이 100인 네모를 열 칸씩 나눈 판 두 장. 두 장은 같은 자리에 있고 조각만 다르다
  const side = 11;
  const starts = [0, side * side, 2 * side * side];
  const position = new Uint16Array(starts[2]! * 4);
  const index: number[] = [];
  for (let k = 0; k < starts[2]!; k++) {
    const [x, y] = [k % side, Math.floor(k / side) % side];
    position.set([x * 10, y * 10, 0, 0], k * 4);
    if (x < side - 1 && y < side - 1) index.push(k, k + 1, k + side, k + 1, k + side + 1, k + side);
  }
  const all = Uint32Array.from(index);

  it("칸이 점 사이보다 잘면 그대로다", () => {
    expect(coarse({ position, starts }, all, [5, 5])).toEqual(all);
  });

  it("칸이 크면 세모가 줄고, 조각끼리는 섞이지 않는다", () => {
    const less = coarse({ position, starts }, all, [30, 5]);
    const [first, second] = [0, 1].map(
      (piece) => less.filter((k) => k >= starts[piece]! && k < starts[piece + 1]!).length,
    );
    expect(first).toBeLessThan(all.length / 2 / 4);
    expect(first).toBeGreaterThan(0);
    expect(second).toBe(all.length / 2);
  });

  it("조각보다 큰 칸이면 아무것도 남지 않는다", () => {
    expect(coarse({ position, starts }, all, [200, 200])).toHaveLength(0);
  });
});

describe("빛의 칸", () => {
  const ball = { center: new Vector3(20, -30, 200), radius: 260 };
  const lamps = new Lamps();
  lamps.stand(ball.center, ball.radius, new Vector3(0.46, -0.88, 0.11));

  it("어느 점에서 비추든 로봇이 제 그림자 칸에 다 든다", () => {
    for (const round of [0, 1, 7, 50, 111]) {
      lamps.aim(round, ball);
      for (let cell = 0; cell < CELLS; cell++) {
        for (const way of SPHERE) {
          const at = ball.center.clone().addScaledVector(way, ball.radius);
          const { x, y, z } = at.applyMatrix4(lamps.spaces[cell]!);
          const [column, row] = [((x + 1) / 2) * ROW, ((1 - y) / 2) * ROW];
          expect(Math.floor(column)).toBe(cell % ROW);
          expect(Math.floor(row)).toBe(Math.floor(cell / ROW));
          expect(z).toBeGreaterThanOrEqual(0);
          expect(z).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it("겹칠 때마다 점이 옮겨 가되 제 칸을 벗어나지 않는다", () => {
    const seen = new Set<string>();
    for (let round = 1; round <= 20; round++) {
      lamps.aim(round, ball);
      seen.add(lamps.points[0]!.toArray().join());
      lamps.points.forEach((point, cell) => {
        const off = point.clone().sub(lamps.centers[cell]!);
        for (const { x, y, z, w } of [lamps.rights[cell]!, lamps.ups[cell]!])
          expect(Math.abs(off.dot(new Vector3(x, y, z)))).toBeLessThanOrEqual(w * 1.0001);
      });
    }
    expect(seen.size).toBe(20);
  });
});

/** 둥근 겉을 고르게 덮는 쪽 이백 개 */
const SPHERE = Array.from({ length: 200 }, (_, i) => {
  const z = 1 - (2 * i + 1) / 200;
  const angle = i * 2.399963;
  return new Vector3(Math.cos(angle), Math.sin(angle), 0)
    .multiplyScalar(Math.sqrt(1 - z * z))
    .setZ(z);
});
