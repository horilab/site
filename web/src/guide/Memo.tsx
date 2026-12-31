// 단계에 적는 메모. 치는 대로 저장되고, 적은 것을 모두 모아 복사한다

import { useEffect, useRef, useState } from "react";

import type { Note } from "../contract/api";
import { gathered } from "./logic/notes";
import type { Walk } from "./logic/walk";

/** 복사했다고 알리는 시간 [ms] */
const TOLD = 1600;

interface MemoProps {
  walk: Walk;
  notes: readonly Note[];
  /** 적는 단계 */
  step: string;
  onWrite: (text: string) => void;
  onClose: () => void;
}

export function Memo({ walk, notes, step, onWrite, onClose }: MemoProps) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => field.current?.focus(), [step]);
  useEffect(() => {
    if (!copied) return;
    const over = setTimeout(() => setCopied(false), TOLD);
    return () => clearTimeout(over);
  }, [copied]);

  const copy = () =>
    void navigator.clipboard.writeText(gathered(walk, notes)).then(() => setCopied(true));
  return (
    <aside
      aria-label="메모"
      className="absolute top-[clamp(4.375rem,6.4vw,6.5rem)] right-(--pad) z-1 w-[min(26.25rem,100vw-2*var(--pad))] animate-come rounded-3xl bg-raised px-6 pt-5.5 pb-4.5 shadow-[0_1.5rem_3.75rem_rgb(0_0_0/0.16)]"
    >
      <textarea
        key={step}
        ref={field}
        defaultValue={notes.find((note) => note.step === step)?.text}
        onChange={({ target }) => onWrite(target.value.trim())}
        placeholder="이 단계에서 걸리는 것을 적습니다"
        className="block h-30 w-full resize-none leading-[1.55] outline-none placeholder:text-mute"
      />
      <div className="mt-1.5 flex justify-between text-[0.9375rem] font-semibold">
        <button type="button" onClick={copy} className={notes.length ? "" : "invisible"}>
          {copied ? "복사했습니다" : `메모 ${notes.length}개 모아서 복사`}
        </button>
        <button type="button" onClick={onClose}>
          닫기
        </button>
      </div>
    </aside>
  );
}
