// 가이드의 3D 그림 한 칸. 캔버스와 장마다 부르기는 `draw`의 Frame이, 그리기는 Stage가 하고, 여기는 화면의 값을 넘기기만 한다.

import { useEffect, useEffectEvent, useRef, useState } from "react";

import type { Part } from "../contract/guide";
import { Frame } from "../draw/frame";
import { type Eye, type Moment, REST_EYE, type Room } from "../draw/moment";
import type { Theme } from "../draw/palette";
import { type Scenery, Stage } from "../draw/stage";

export interface PictureProps {
  /** 부품 목록과 그 모양 (`parts.glb`). 묶음이 바뀔 때만 바뀐다 */
  parts: Part[];
  shapes: ArrayBuffer;
  scenery: Scenery;
  moment: Moment;
  eye?: Eye;
  room: Room;
  theme: Theme;
  /** 한 번에 다 겹쳐 그린다 (그림을 찍을 때) */
  whole?: boolean;
  /** 다 겹쳤다 */
  onFinished?: () => void;
}

export function Picture({
  parts,
  shapes,
  scenery,
  moment,
  eye = REST_EYE,
  room,
  theme,
  whole = false,
  onFinished,
}: PictureProps) {
  const home = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<{ frame: Frame; stage: Stage } | null>(null);
  const [ratio, setRatio] = useState(1);
  const finished = useEffectEvent(() => onFinished?.());

  useEffect(() => {
    const frame = new Frame(home.current!);
    let left = false;
    let stage: Stage | null = null;
    frame.onRatio = setRatio;
    frame.onFinished = () => finished();
    void Promise.all([Stage.open(frame.renderer, shapes, parts), frame.ready]).then(([made]) => {
      if (left) made.dispose();
      else setOpen({ frame, stage: (stage = made) });
    });
    return () => {
      left = true;
      stage?.dispose();
      frame.dispose();
      setOpen(null);
    };
  }, [shapes, parts]);

  useEffect(() => open?.stage.setTheme(theme), [open, theme]);
  useEffect(() => open?.stage.resize(room, ratio), [open, room, ratio]);
  useEffect(() => open?.stage.set(scenery), [open, scenery]);
  useEffect(() => open?.stage.place(moment, eye), [open, scenery, moment, eye]);
  useEffect(() => open?.stage.setWhole(whole), [open, whole]);
  useEffect(
    () => open?.frame.show(open.stage),
    [open, theme, room, ratio, scenery, moment, eye, whole],
  );

  return <div ref={home} style={{ width: "100%", height: "100%" }} />;
}
