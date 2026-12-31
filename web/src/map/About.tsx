// 고른 것이 없을 때의 설명 칸: 이 그림이 무엇이고 어떻게 읽나

import type { LinkKind, Map as Whole } from "../contract/map";
import { Line } from "./Detail";
import type { Box } from "./logic/camera";
import { whenOf } from "./logic/facts";
import { DASH, THICK } from "./logic/lines";
import type { View } from "./logic/spot";

const LINES: [LinkKind, string][] = [
  ["bus", "메시지와 요청"],
  ["video", "영상"],
  ["files", "파일"],
  ["wire", "전선"],
];

interface AboutProps {
  map: Whole;
  view: View;
  onLook: (box: Box) => void;
}

export function About({ map, view, onLook }: AboutProps) {
  if (view === "flow") return null;
  return (
    <div className="text-[0.9375rem]/[1.5]">
      {view === "system" ? (
        <>
          <p>어느 기기에서 무엇이 돌고 무엇과 이어지나. 하나를 고르면 이어진 것만 또렷합니다.</p>
          <ul className="mt-6 grid gap-2 text-[0.8125rem] text-mute">
            {LINES.map(([kind, text]) => (
              <li key={kind} className="flex items-center gap-3">
                <svg viewBox="0 0 40 8" aria-hidden className="h-2 w-10 fill-none stroke-ink">
                  <path
                    d="M2 4H38"
                    strokeWidth={THICK[kind]}
                    strokeDasharray={DASH[kind]}
                    strokeLinecap="round"
                  />
                </svg>
                {text}
              </li>
            ))}
          </ul>
          {!!map.odd?.length && (
            <section className="mt-7">
              <h3 className="mb-1.5 text-[0.8125rem] font-[550] text-bad">코드와 어긋난 곳</h3>
              <ul className="grid gap-2 wrap-anywhere">
                {map.odd.map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ul>
            </section>
          )}
        </>
      ) : (
        <>
          <p>
            레포마다의 꾸러미와 그 사이의 의존. 쓰는 것이 위, 쓰이는 것이 아래입니다. 다가가면 속의
            파일과 타입이 보입니다.
          </p>
          <ul className="mt-6">
            {map.repos.map(({ id, title, at }) => {
              const own = map.code.packages.filter(({ repo }) => repo === id);
              const area = map.code.areas.find(({ repo }) => repo === id);
              const types = own.reduce((sum, { types = [] }) => sum + types.length, 0);
              return (
                <li key={id}>
                  <Line
                    onLook={onLook}
                    fact={{
                      text: title,
                      note: `꾸러미 ${own.length} · 타입 ${types} · ${whenOf(at)}`,
                      look: area?.box,
                    }}
                  />
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
