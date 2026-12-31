// 폰으로 보낸 물음의 답. 그 단계의 마지막 답이 그림 위에 뜨고, 표시를 누르면 접힌다

import { useState } from "react";

import type { Ask, Verdict } from "../contract/api";
import { CHECK, CROSS, type Glyph, LOOK } from "../ui/glyphs";
import { Icon } from "../ui/Icon";

const VERDICTS: Record<Verdict, { of: Glyph; says: string; look: string }> = {
  right: { of: CHECK, says: "맞습니다", look: "bg-accent text-white" },
  fix: { of: CROSS, says: "고칠 것이 있습니다", look: "bg-bad text-white" },
  look_more: { of: LOOK, says: "더 봐야 합니다", look: "bg-ink text-on-ink" },
};

export function Answer({ ask: { question, answer, verdict } }: { ask: Ask }) {
  const [folded, setFolded] = useState(false);
  const { of, says, look } = VERDICTS[verdict];
  return (
    <aside
      aria-label="답"
      className="pointer-events-none absolute top-(--card) right-(--pad) flex w-[min(24rem,100vw-2*var(--pad))] animate-come items-start justify-end gap-3"
    >
      {!folded && (
        <div className="pointer-events-auto max-h-[48dvh] overflow-y-auto rounded-3xl bg-raised px-5.5 py-4.5 shadow-[0_1.5rem_3.75rem_rgb(0_0_0/0.16)] tall:max-h-[36dvh]">
          <p className="text-[0.9375rem]/[1.45] text-mute">{question}</p>
          <p className="mt-1.5 text-[1.0625rem]/[1.5] font-[550] text-pretty">{answer}</p>
        </div>
      )}
      <button
        type="button"
        aria-label={says}
        aria-expanded={!folded}
        onClick={() => setFolded(!folded)}
        className={`pointer-events-auto grid size-9 shrink-0 place-items-center rounded-full ${look}`}
      >
        <Icon of={of} />
      </button>
    </aside>
  );
}
