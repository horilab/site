// 타입끼리의 관계를 이름으로 찾는다: 무엇을 속에 갖나(has), 무엇의 하나인가(is), 하는 일에서 무엇을 쓰나(uses).
//
// 이름이 같은 것이 여럿이면 가까운 것이다: 같은 파일 → 같은 꾸러미 → 의존하는 꾸러미. 어디에도 없으면 바깥 꾸러미의 것이라
// 잇지 않는다.

import type { Package } from "./source.ts";
import type { Found, Member, Read, Reader } from "./types.ts";

export type How = "is" | "has" | "uses";

export interface Type extends Found {
  /** 꾸러미 안에서 하나뿐인 이름 */
  id: string;
  package: string;
}

export interface Relation {
  from: Type;
  to: Type;
  how: How;
}

export interface CodePackage extends Package {
  types: Type[];
  /** 저절로 만든 파일에 든 것은 원본이 따로 있어 세지 않는다 */
  made: string[];
  /** 파일마다의 설명 */
  notes: Map<string, string>;
  /** 파일마다 밖에서 부르는 함수 */
  calls: Map<string, Member[]>;
  /** 우리 꾸러미 가운데 의존하는 것 (id) */
  uses: string[];
}

const HOLDS = /[\p{L}_$][\p{L}\p{N}_$]*/gu;

/** 꾸러미의 파일을 모두 읽는다 */
export function readPackage(
  reader: Reader,
  folder: string,
  one: Package,
  all: Package[],
): CodePackage {
  const reads = one.files.map((file): Read & { file: string } => ({
    file,
    ...reader.read(folder, file, one.language),
  }));
  const taken = new Map<string, number>();
  const types = reads.flatMap((read) =>
    read.types.map((found): Type => {
      const n = (taken.get(found.name) ?? 0) + 1;
      taken.set(found.name, n);
      return { ...found, id: n > 1 ? `${found.name}-${n}` : found.name, package: one.id };
    }),
  );
  for (const { file, impls } of reads.flatMap((read) =>
    read.impls.map((impl) => ({ file: read.file, impls: impl })),
  )) {
    const home =
      types.find((type) => type.name === impls.of && type.file === file) ??
      types.find((type) => type.name === impls.of);
    if (!home) continue;
    home.methods.push(...impls.methods);
    if (impls.trait) home.bases.push(impls.trait);
  }
  // 이름이 같은 꾸러미가 다른 언어에도 있다 (horibot-servo)
  const same = all.filter(({ language }) => language === one.language);
  const names = new Map(same.map((other) => [plain(other.name), other.id]));
  const uses = one.needs
    .flatMap((need) => names.get(plain(need)) ?? [])
    .filter((id) => id !== one.id);
  return {
    ...{ ...one, types, uses: [...new Set(uses)] },
    made: reads.filter(({ made }) => made).map(({ file }) => file),
    notes: new Map(reads.map(({ file, note }) => [file, note])),
    calls: new Map(reads.map(({ file, calls }) => [file, calls])),
  };
}

/** `horibot_api`와 `horibot-api`는 같은 이름이다 */
const plain = (name: string) => name.toLowerCase().replaceAll("_", "-");

/** 모든 꾸러미를 견줘 관계를 찾는다 */
export function relate(packages: CodePackage[]): Relation[] {
  const byId = new Map(packages.map((one) => [one.id, one]));
  const byName = new Map(
    packages.map((one) => [one.id, Map.groupBy(one.types, (type) => type.name)]),
  );
  const near = new Map(packages.map((one) => [one.id, reach(one, byId)]));
  const find = (from: Type, name: string): Type | undefined => {
    const own = byName.get(from.package)!.get(name);
    if (own) return own.find((type) => type.file === from.file) ?? own[0];
    for (const id of near.get(from.package)!) {
      const there = byName.get(id)!.get(name)?.[0];
      if (there) return there;
    }
    return undefined;
  };
  return packages.flatMap(({ types }) =>
    types.flatMap((from) => {
      const found = new Map<Type, How>();
      const add = (texts: string[], how: How) => {
        for (const text of texts)
          for (const [name] of text.matchAll(HOLDS)) {
            const to = find(from, name);
            if (to && to !== from && !found.has(to)) found.set(to, how);
          }
      };
      add(from.bases, "is");
      add([...from.fields.map(({ type }) => type), ...from.holds], "has");
      add(
        from.methods.map(({ type }) => type),
        "uses",
      );
      return [...found].map(([to, how]) => ({ from, to, how }));
    }),
  );
}

/** 의존하는 꾸러미들, 가까운 것부터 */
function reach(one: CodePackage, byId: Map<string, CodePackage>): string[] {
  const seen = new Set<string>();
  let front = one.uses;
  while (front.length) {
    front.forEach((id) => seen.add(id));
    front = front.flatMap((id) => byId.get(id)!.uses).filter((id) => !seen.has(id));
  }
  return [...seen];
}
