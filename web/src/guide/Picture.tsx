// 가이드의 3D 그림 한 칸. 캔버스와 크기 맞추기, 장마다 부르기는 R3F가 하고, 그리기는 `draw`의 Stage가 한다.
//
// 가만히 있으면 그리지 않는다 (frameloop="demand"): 바뀐 것이 있을 때 먼저 몇 장을 겹쳐 바로 보이고, 다 겹칠 때까지만
// 다음 장을 부른다.

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, useState } from "react";

import type { Part } from "../contract/guide";
import { type Eye, type Moment, REST_EYE, type Room } from "../draw/moment";
import type { Theme } from "../draw/palette";
import { FULL, type Scenery, Stage } from "../draw/stage";

/** 바뀐 바로 그 장에 겹치는 수 */
const QUICK = 4;
/** 그 뒤로 장마다 더하는 수 */
const MORE = 3;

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

export function Picture(props: PictureProps) {
  return (
    <Canvas
      flat
      linear
      frameloop="demand"
      dpr={[1, 2]}
      gl={{
        alpha: true,
        antialias: false,
        preserveDrawingBuffer: true,
        powerPreference: "high-performance",
      }}
    >
      <Painter {...props} />
    </Canvas>
  );
}

function Painter({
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
  const renderer = useThree((state) => state.gl);
  const ratio = useThree((state) => state.viewport.dpr);
  const invalidate = useThree((state) => state.invalidate);
  const [stage, setStage] = useState<Stage | null>(null);
  const changed = useRef(true);

  useEffect(() => {
    let left = false;
    let opened: Stage | null = null;
    void Stage.open(renderer, shapes, parts).then((made) => {
      if (left) made.dispose();
      else setStage((opened = made));
    });
    return () => {
      left = true;
      opened?.dispose();
      setStage(null);
    };
  }, [renderer, shapes, parts]);

  useEffect(() => stage?.setTheme(theme), [stage, theme]);
  useEffect(() => stage?.resize(room, ratio), [stage, room, ratio]);
  useEffect(() => stage?.set(scenery), [stage, scenery]);
  useEffect(() => {
    stage?.place(moment, eye);
    changed.current = true;
    invalidate();
  }, [stage, theme, room, ratio, scenery, moment, eye, invalidate]);

  useFrame(() => {
    if (!stage) return;
    if (changed.current) {
      changed.current = false;
      stage.first(whole ? FULL : QUICK);
    } else if (!stage.finished) stage.more(MORE);
    else return;
    if (stage.finished) onFinished?.();
    else invalidate();
  }, 1);

  return null;
}
