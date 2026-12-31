// 폰으로 보낸 물음의 답. 그 단계의 마지막 답이 그림을 가리지 않게 글 아래에 뜨고, 표시를 누르면 접힌다

import { useState } from "react";

import type { Ask, Verdict } from "../contract/api";
import { photoAt } from "../data/link";
import { CHECK, CROSS, type Glyph, LOOK } from "../ui/glyphs";
import { Icon } from "../ui/Icon";

const VERDICTS: Record<Verdict, { of: Glyph; says: string; look: string }> = {
  right: { of: CHECK, says: "맞습니다", look: "bg-accent text-white" },
  fix: { of: CROSS, says: "고칠 것이 있습니다", look: "bg-bad text-white" },
  look_more: { of: LOOK, says: "더 봐야 합니다", look: "bg-ink text-on-ink" },
};

export function Answer({ ask: { question, answer, verdict, photos = [] } }: { ask: Ask }) {
  const [folded, setFolded] = useState(false);
  const { of, says, look } = VERDICTS[verdict];
  return (
    <aside
      aria-label="답"
      className="fixed bottom-[calc(var(--low)+5rem)] left-(--pad) flex max-w-(--col) animate-come items-start gap-3 tall:static tall:mt-6"
    >
      <button
        type="button"
        aria-label={says}
        aria-expanded={!folded}
        onClick={() => setFolded(!folded)}
        className={`mt-3 grid size-9 shrink-0 place-items-center rounded-full ${look}`}
      >
        <Icon of={of} />
      </button>
      {!folded && (
        <div className="max-h-[40dvh] overflow-y-auto rounded-3xl bg-raised px-5.5 py-4.5 shadow-[0_1rem_2.5rem_rgb(0_0_0/0.12)] tall:max-h-none tall:shadow-none">
          <p className="text-[0.9375rem]/[1.45] text-mute">{question}</p>
          <p className="mt-1.5 text-[1.0625rem]/[1.5] font-[550] text-pretty whitespace-pre-line">
            {answer}
          </p>
          {photos.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-2">
              {photos.map((id) => (
                <li key={id}>
                  <a href={photoAt(id)} target="_blank" rel="noreferrer">
                    <img
                      src={photoAt(id)}
                      alt="보낸 사진"
                      decoding="async"
                      className="h-22 w-auto rounded-xl"
                    />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </aside>
  );
}
