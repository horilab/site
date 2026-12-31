// 손으로 돌리고 옮기고 키우기, 글 쪽으로 사라지는 자리

import { describe, expect, it } from "vitest";

import type { Area, Eye } from "../src/draw/moment";
import { moved, strayed, turned, wheeled, zoomed } from "../src/guide/logic/eye";
import { roomOf } from "../src/guide/logic/room";

const REST: Eye = { yaw: 0, tilt: 0, zoom: 1, pan: [0, 0] };
const TILTS = [-1, 0.5] as const;

/** 그림 가운데에서 잰 물체의 자리(키우기 전)가 화면의 어디에 보이나 */
const seen = ({ zoom, pan }: Eye, [x, y]: readonly [number, number]) => [
  x * zoom + pan[0],
  y * zoom + pan[1],
];

describe("돌리고 옮기고 키우기", () => {
  it("오른쪽으로 끌면 오른쪽으로, 끈 만큼 돈다", () => {
    const { yaw, tilt } = turned(REST, [100, 0], TILTS);
    expect(yaw).toBeCloseTo(0.8);
    expect(tilt).toBe(0);
    expect(turned(turned(REST, [40, 0], TILTS), [60, 0], TILTS).yaw).toBeCloseTo(yaw);
  });

  it("위아래로는 끝에서 멎고, 되돌리면 바로 돌아온다", () => {
    const end = turned(REST, [0, 1000], TILTS);
    expect(end.tilt).toBe(0.5);
    // 끝을 넘겨 끈 만큼 헛돌지 않는다
    expect(turned(end, [0, -10], TILTS).tilt).toBeCloseTo(0.44);
    expect(turned(REST, [0, -1000], TILTS).tilt).toBe(-1);
  });

  it("키우면 마우스가 가리키던 곳이 그 자리에 남는다", () => {
    const start = moved(REST, [30, -20]);
    const at = [120, 80] as const;
    const under = [at[0] - 30, at[1] + 20] as const;
    expect(seen(start, under)).toEqual([...at]);
    const big = zoomed(start, 2.5, at);
    expect(big.zoom).toBe(2.5);
    seen(big, under).forEach((v, i) => expect(v).toBeCloseTo(at[i]!));
  });

  it("끝없이 키우거나 줄이지 않고, 끝에서는 그림이 밀리지 않는다", () => {
    const most = zoomed(REST, 100, [50, 50]);
    expect(most.zoom).toBe(12);
    expect(zoomed(most, 2, [10, 10])).toEqual(most);
    expect(zoomed(REST, 0.001, [0, 0]).zoom).toBe(0.4);
  });

  it("휠을 위로 굴리면 커지고, 올렸다 내리면 제자리다", () => {
    expect(wheeled(-100)).toBeGreaterThan(1);
    expect(wheeled(-100) * wheeled(100)).toBeCloseTo(1);
  });

  it("손을 댔을 때만 처음대로 돌릴 것이 있다", () => {
    expect(strayed(REST)).toBe(false);
    for (const eye of [turned(REST, [5, 0], TILTS), moved(REST, [0, 3]), zoomed(REST, 1.1, [0, 0])])
      expect(strayed(eye)).toBe(true);
  });
});

describe("그림이 사라지는 자리", () => {
  const wide: Area = { width: 1000, height: 800, left: 340, right: 965, top: 92, bottom: 668 };
  const tall: Area = { width: 400, height: 800, left: 20, right: 380, top: 78, bottom: 352 };

  it("글이 왼쪽에 있으면 왼쪽과 아래로 사라진다", () => {
    const { fadeLeft, fadeBottom, fadeTop } = roomOf(wide, 1, false);
    expect(fadeLeft[0]).toBeCloseTo(0.29);
    expect(fadeLeft[1]).toBeLessThan(0.34);
    expect(fadeBottom[1]).toBeCloseTo(0.165);
    expect(fadeTop[1]).toBeGreaterThan(fadeTop[0]);
  });

  it("좁은 화면은 글이 아래에 있어 왼쪽으로는 사라지지 않는다", () => {
    const { fadeLeft, fadeBottom } = roomOf(tall, 1, false);
    expect(fadeLeft[1]).toBeLessThan(0);
    expect(fadeBottom[1]).toBeCloseTo(1 - 352 / 800);
  });

  it("차례 화면은 어디로도 사라지지 않는다", () => {
    const { fadeLeft, fadeBottom, fadeTop } = roomOf(wide, 1, true);
    for (const [, all] of [fadeLeft, fadeBottom]) expect(all).toBeLessThan(0);
    expect(fadeTop[1]).toBeLessThan(0.01);
  });
});
