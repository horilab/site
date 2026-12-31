// 끌고 키워 보는 판 하나. 무엇이 놓이는지는 모른다

import { type ReactNode, type Ref, useEffect, useImperativeHandle, useRef } from "react";

import { CLOSER, FARTHER, type Glyph, WHOLE } from "../ui/glyphs";
import { Icon } from "../ui/Icon";
import { Board, type Look } from "./board";
import type { Box } from "./logic/camera";

export interface SheetHandle {
  look: (box: Box, look?: Look) => void;
}

interface SheetProps {
  ref: Ref<SheetHandle>;
  size: readonly number[];
  most: number;
  onView?: (zoom: number, seen: Box) => void;
  /** 전체를 보러 간다 */
  onWhole: () => void;
  children: ReactNode;
}

export function Sheet({ ref, size, most, onView, onWhole, children }: SheetProps) {
  const frame = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const board = useRef<Board>(null);
  const told = useRef(onView);
  useEffect(() => {
    told.current = onView;
  }, [onView]);
  // 판이 먼저 서야 부르는 쪽의 첫 look이 먹는다: ref를 거는 때보다 늦지 않게 여기서 만든다
  useImperativeHandle(ref, () => {
    const made = (board.current = new Board(frame.current!, sheet.current!, {
      ...{ size, most },
      onView: (zoom, seen) => told.current?.(zoom, seen),
    }));
    return { look: (box, look) => made.look(box, look) };
  }, [size, most]);
  useEffect(() => {
    const made = board.current;
    return () => made?.destroy();
  }, [size, most]);

  return (
    <>
      <div
        ref={frame}
        className="absolute inset-0 cursor-grab touch-none overflow-hidden pt-24 pr-(--pad) pb-24 pl-(--side) select-none active:cursor-grabbing tall:px-3 tall:pt-(--top) tall:pb-[calc(var(--sheet)+0.75rem)]"
      >
        <div
          ref={sheet}
          className="absolute top-0 left-0 origin-top-left data-moving:will-change-transform"
          style={{ width: size[0], height: size[1] }}
        >
          {children}
        </div>
      </div>
      <div className="absolute right-(--pad) bottom-[calc(1.75rem+env(safe-area-inset-bottom))] z-10 flex gap-2 tall:bottom-[calc(var(--sheet)+1rem)] tall:*:not-last:hidden">
        <Tool of={FARTHER} name="작게" onPress={() => board.current?.zoomBy(1 / 1.7)} />
        <Tool of={CLOSER} name="크게" onPress={() => board.current?.zoomBy(1.7)} />
        <Tool of={WHOLE} name="전체" onPress={onWhole} />
      </div>
    </>
  );
}

interface ToolProps {
  of: Glyph;
  name: string;
  onPress: () => void;
}

const Tool = ({ of, name, onPress }: ToolProps) => (
  <button
    type="button"
    aria-label={name}
    title={name}
    onClick={onPress}
    className="grid size-11 place-items-center rounded-full bg-ground text-ink transition-colors hover:bg-ink hover:text-on-ink"
  >
    <Icon of={of} className="size-4.5" />
  </button>
);
