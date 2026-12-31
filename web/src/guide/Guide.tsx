// 주소에 적힌 조립 가이드를 연다. 연 판을 쥐고 있어서, 설계가 바뀌어도 조립하는 중에 저절로 갈아 끼우지 않는다

import { type ReactNode, useEffect, useState } from "react";
import { useParams } from "wouter";

import type { GuideEntry, Index } from "../contract/index";
import { type GuideBundle, loadGuide } from "../data/bundle";
import { designOf } from "../data/design";
import { catchUp } from "../data/link";
import { guideKey } from "../data/progress";
import { Missing } from "../ui/Missing";
import { Assembly } from "./Assembly";

export function Guide({ index }: { index: Index }) {
  const { robot, guide, step } = useParams();
  const found = index.robots.find(({ id }) => id === robot)?.guides.find(({ id }) => id === guide);
  if (!robot || !found) return <Missing />;
  return <Held key={`${robot}/${found.id}`} {...{ robot, step }} entry={found} />;
}

interface HeldProps {
  robot: string;
  entry: GuideEntry;
  /** 주소에 적힌 단계 */
  step: string | undefined;
}

function Held({ robot, entry, step }: HeldProps) {
  const { id, now } = entry;
  const [print, setPrint] = useState(now.print);
  const design = designOf(entry, print);
  useEffect(() => {
    // 새 판을 미리 받아 두면 누르자마자 바뀐다. 못 받으면 누를 때 다시 받는다
    if (now.print !== print) loadGuide(robot, id, now.print).catch(() => undefined);
  }, [robot, id, now.print, print]);
  return (
    <Opening key={print} {...{ robot, id, print, step }}>
      {now.print !== print ? (
        <button
          type="button"
          onClick={() => setPrint(now.print)}
          className={`${PLACE} bg-accent font-[650] text-white`}
        >
          새 설계로 바꾸기
        </button>
      ) : (
        design.kind !== "same" && (
          <p
            data-making={design.kind === "making" || undefined}
            className={`${PLACE} bg-card font-[550] before:mr-2 before:size-2 before:rounded-full before:bg-current data-making:before:animate-beat`}
          >
            {design.text}
          </p>
        )
      )}
    </Opening>
  );
}

/** 화면 위 가운데. 좁은 화면에서는 이름과 단추 아래다 */
const PLACE =
  "absolute top-[clamp(0.875rem,2vw,1.875rem)] left-1/2 z-2 inline-flex h-10 -translate-x-1/2 animate-come items-center rounded-full px-5 text-[0.9375rem] whitespace-nowrap tall:top-16";

interface OpeningProps {
  robot: string;
  id: string;
  /** 판의 지문 */
  print: string;
  step: string | undefined;
  children: ReactNode;
}

function Opening({ robot, id, print, step, children }: OpeningProps) {
  const [bundle, setBundle] = useState<GuideBundle | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    let left = false;
    Promise.all([loadGuide(robot, id, print), catchUp(guideKey(robot, id))]).then(
      ([got]) => left || setBundle(got),
      (why: unknown) => left || setError(why),
    );
    return () => {
      left = true;
    };
  }, [robot, id, print]);
  // 까닭과 다시 열기는 맨 바깥(app/Broken)이 보인다
  if (error !== null) throw error;
  return (
    bundle && (
      <Assembly {...{ bundle, print }} first={step}>
        {children}
      </Assembly>
    )
  );
}
