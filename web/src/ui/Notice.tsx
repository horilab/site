// 보일 것이 없을 때 화면 가운데의 글과 할 수 있는 일

import type { ReactNode } from "react";

interface NoticeProps {
  title: string;
  note?: string;
  children: ReactNode;
}

export function Notice({ title, note, children }: NoticeProps) {
  return (
    <main className="grid min-h-dvh content-center justify-items-center gap-7 p-6 text-center">
      <div>
        <h1 className="font-title text-3xl font-[650] tracking-[-0.04em]">{title}</h1>
        {note && <p className="mt-3 text-mute">{note}</p>}
      </div>
      {children}
    </main>
  );
}
