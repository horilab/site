// 판을 보는 카메라: 판의 어느 점이 가운데에 얼마나 크게 보이나

export interface Camera {
  /** 가운데에 오는 판의 점 */
  x: number;
  y: number;
  /** 판의 눈금 하나가 화면의 몇 픽셀인가 */
  zoom: number;
}

/** 왼쪽, 위, 너비, 높이 */
export type Box = readonly number[];

/** 판이 보이는 자리의 너비와 높이 [픽셀] */
export interface Room {
  wide: number;
  high: number;
}

/** 상자가 자리에 다 들어오게. most보다 크게는 보지 않는다 */
export function fit(box: Box, { wide, high }: Room, most: number): Camera {
  const [x = 0, y = 0, w = 1, h = 1] = box;
  return { x: x + w / 2, y: y + h / 2, zoom: Math.min(wide / w, high / h, most) };
}

/** 이 상자가 자리 안에 다 보이나 */
export function sees({ x, y, zoom }: Camera, { wide, high }: Room, box: Box): boolean {
  const [bx = 0, by = 0, w = 0, h = 0] = box;
  const [dx, dy] = [wide / zoom / 2, high / zoom / 2];
  return bx >= x - dx && by >= y - dy && bx + w <= x + dx && by + h <= y + dy;
}

/** 두 상자가 겹치나 */
export function touches(
  [ax = 0, ay = 0, aw = 0, ah = 0]: Box,
  [bx = 0, by = 0, bw = 0, bh = 0]: Box,
) {
  return bx < ax + aw && by < ay + ah && bx + bw > ax && by + bh > ay;
}

/** 상자들을 모두 싸는 상자 */
export function around(boxes: Box[]): Box {
  const left = Math.min(...boxes.map(([x]) => x!));
  const top = Math.min(...boxes.map(([, y]) => y!));
  const right = Math.max(...boxes.map(([x, , w]) => x! + w!));
  const low = Math.max(...boxes.map(([, y, , h]) => y! + h!));
  return [left, top, right - left, low - top];
}

/** 자리의 가운데에서 (dx, dy) 떨어진 점을 그대로 두고 크기만 바꾼다 */
export const zoomed = ({ x, y, zoom }: Camera, to: number, dx = 0, dy = 0): Camera => ({
  x: x + dx / zoom - dx / to,
  y: y + dy / zoom - dy / to,
  zoom: to,
});

export interface Flight {
  /** 걸리는 때 [초] */
  seconds: number;
  /** 지난 몫(0 ~ 1)에서의 카메라 */
  at: (part: number) => Camera;
}

/** 얼마나 물러나며 나나. van Wijk·Nuij, "Smooth and efficient zooming and panning" (2003)의 ρ */
const BEND = Math.SQRT2;
const SHORTEST = 0.32;
const LONGEST = 1.05;

/** 먼 곳으로는 물러났다가 다가간다: 지나는 길이 보여 어디로 갔는지 안다 */
export function fly(from: Camera, to: Camera, { wide }: Room): Flight {
  const [w0, w1] = [wide / from.zoom, wide / to.zoom];
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const far = Math.hypot(dx, dy);
  const camera = (moved: number, w: number): Camera => ({
    x: from.x + dx * moved,
    y: from.y + dy * moved,
    zoom: wide / w,
  });
  let length: number;
  let along: (s: number) => Camera;
  if (far < 1e-6 * Math.max(w0, w1)) {
    length = Math.abs(Math.log(w1 / w0)) / BEND;
    const way = Math.sign(w1 - w0);
    along = (s) => camera(1, w0 * Math.exp(way * BEND * s));
  } else {
    const turn = (w: number, sign: number) => {
      const b = (w1 * w1 - w0 * w0 + sign * BEND ** 4 * far * far) / (2 * w * BEND ** 2 * far);
      return Math.log(Math.sqrt(b * b + 1) - b);
    };
    const [r0, r1] = [turn(w0, 1), turn(w1, -1)];
    length = (r1 - r0) / BEND;
    along = (s) => {
      const moved =
        (w0 / (BEND ** 2 * far)) * (Math.cosh(r0) * Math.tanh(BEND * s + r0) - Math.sinh(r0));
      return camera(moved, (w0 * Math.cosh(r0)) / Math.cosh(BEND * s + r0));
    };
  }
  return {
    seconds: Math.min(LONGEST, Math.max(SHORTEST, length * 0.42)),
    at: (part) => (part >= 1 ? to : along(ease(part) * length)),
  };
}

/** 부드럽게 떠나고 부드럽게 선다 */
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/** 상자를 판에 놓는 CSS */
export const seat = ([left, top, width, height]: Box) => ({ left, top, width, height });
