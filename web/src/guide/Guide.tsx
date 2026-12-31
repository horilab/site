// 주소에 적힌 조립 가이드의 지금 판을 받아 연다

import { useEffect, useState } from "react";
import { useParams } from "wouter";

import type { Index } from "../contract/index";
import { type GuideBundle, loadGuide } from "../data/bundle";
import { catchUp } from "../data/link";
import { guideKey } from "../data/progress";
import { Missing } from "../ui/Missing";
import { Assembly } from "./Assembly";

export function Guide({ index }: { index: Index }) {
  const { robot, guide, step } = useParams();
  const found = index.robots.find(({ id }) => id === robot)?.guides.find(({ id }) => id === guide);
  if (!robot || !found) return <Missing />;
  const { print } = found.now;
  return (
    <Opening key={`${robot}/${found.id}/${print}`} {...{ robot, print, step }} id={found.id} />
  );
}

interface OpeningProps {
  robot: string;
  id: string;
  /** 판의 지문 */
  print: string;
  /** 주소에 적힌 단계 */
  step: string | undefined;
}

function Opening({ robot, id, print, step }: OpeningProps) {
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
  return bundle && <Assembly bundle={bundle} print={print} first={step} />;
}
