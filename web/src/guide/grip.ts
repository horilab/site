// 손: 끌기, 두 손가락, 휠, 누르기를 알아듣는다. 그것으로 무엇을 할지는 받는 쪽이 정한다.

import { wheeled } from "./logic/eye";
import { apart, type Vec2 } from "./logic/vec";

/** 손이 하는 일. 자리는 창에서 잰 것이다 [화면 칸] */
export interface Hand {
  /** 끌었다 */
  turn(by: Vec2): void;
  /** 오른쪽 단추나 Shift로 끌었다, 두 손가락으로 끌었다 */
  move(by: Vec2): void;
  /** at을 붙잡고 키웠다 */
  zoom(times: number, at: Vec2): void;
  /** 끌지 않고 눌렀다 뗐다 */
  tap(at: Vec2): void;
}

/** 이만큼 움직이기 전에는 끈 것이 아니다 [화면 칸] */
const SLOP = 4;

export function grip(place: HTMLElement, hand: Hand, signal: AbortSignal): void {
  /** 누르고 있는 것(마우스, 손가락)마다 마지막으로 본 자리 */
  const held = new Map<number, Vec2>();
  let dragging = false;
  let moving = false;

  const down = ({ pointerId, button, shiftKey, clientX, clientY }: PointerEvent) => {
    if (button !== 0 && button !== 2) return;
    place.setPointerCapture(pointerId);
    held.set(pointerId, [clientX, clientY]);
    dragging = held.size > 1;
    moving = button === 2 || shiftKey;
  };
  const drag = ({ pointerId, clientX, clientY }: PointerEvent) => {
    const before = held.get(pointerId);
    if (!before) return;
    const now: Vec2 = [clientX, clientY];
    if (!dragging && apart(before, now) < SLOP) return;
    dragging = true;
    held.set(pointerId, now);
    const [other] = [...held].flatMap(([id, at]) => (id === pointerId ? [] : [at]));
    if (other) {
      hand.zoom(apart(other, now) / Math.max(1, apart(other, before)), middle(other, now));
      hand.move(between(middle(other, before), middle(other, now)));
    } else if (moving) hand.move(between(before, now));
    else hand.turn(between(before, now));
  };
  const up = ({ pointerId, clientX, clientY }: PointerEvent) => {
    if (held.delete(pointerId) && !dragging && !moving) hand.tap([clientX, clientY]);
  };
  const lose = ({ pointerId }: PointerEvent) => void held.delete(pointerId);

  place.addEventListener("pointerdown", down, { signal });
  place.addEventListener("pointermove", drag, { signal });
  place.addEventListener("pointerup", up, { signal });
  place.addEventListener("pointercancel", lose, { signal });
  place.addEventListener("lostpointercapture", lose, { signal });
  place.addEventListener("contextmenu", (event) => event.preventDefault(), { signal });
  place.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      hand.zoom(wheeled(event.deltaY), [event.clientX, event.clientY]);
    },
    { signal, passive: false },
  );
}

const middle = (a: Vec2, b: Vec2): Vec2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const between = (a: Vec2, b: Vec2): Vec2 => [b[0] - a[0], b[1] - a[1]];
