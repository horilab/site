// 완료를 모두 풀고 처음부터. 잘못 누르지 않게 두 번 눌러야 풀린다

import { useEffect, useState } from "react";

/** 한 번 더 누르기를 기다리는 시간 [ms] */
const PATIENCE = 3000;

export function Restart({ onRestart }: { onRestart: () => void }) {
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const over = setTimeout(() => setSure(false), PATIENCE);
    return () => clearTimeout(over);
  }, [sure]);
  return (
    <button
      type="button"
      onClick={() => (sure ? onRestart() : setSure(true))}
      data-sure={sure || undefined}
      className="text-base font-[550] text-mute transition-colors duration-250 hover:text-ink data-sure:text-bad tall:text-[0.9375rem]"
    >
      {sure ? "한 번 더 누르면 완료를 모두 풉니다" : "처음부터"}
    </button>
  );
}
