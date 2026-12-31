// 흐름: 실제 판의 메시지 기록에서 누가 누구에게 무엇을 보냈는지 시간 차례로 뽑는다 (시퀀스 다이어그램).
//
// 무엇을 뽑을지(어느 판의 어디부터 어디까지)만 레포의 docs/architecture.toml에 적는다. 그림은 그런 판의 가장 새 기록에서 다시
// 나오므로, 코드가 바뀌어 판을 돌리면 그림도 바뀐다.
//
// 기록은 판 폴더의 bus/bus.mcap이다 (jenga의 기록기). 메시지마다 {sender, type, t, body}가 있다.

import { existsSync, readdirSync } from "node:fs";
import { type FileHandle, open } from "node:fs/promises";
import { basename, join } from "node:path";
import { zstdDecompressSync } from "node:zlib";

import { McapIndexedReader } from "@mcap/core";

import type { Flow, Loop, Row } from "../../../web/src/contract/map.ts";

/** docs/architecture.toml의 [[flow]] */
export interface FlowTold {
  id: string;
  title: string;
  note: string;
  /** 판의 종류: 판 폴더 이름에서 날짜 뒤 (예: `real-game`) */
  record: string;
  /** 처음과 끝의 메시지 이름. 처음이 여럿이면 끝에서 가장 가까운 것이다 */
  from: string;
  to: string;
  /** 그 앞뒤로 더 보이는 줄 */
  before?: number;
  after?: number;
}

/** docs/architecture.toml의 [messages] */
export interface Known {
  /** 걸음의 이름 → 그것에 답하는 것. 없는 걸음은 그 모듈 안의 일이다 */
  steps: Record<string, string>;
  /** 움직이지 않고 셈만 시키는 물음. 줄줄이 이어지면 한 줄로 모은다 */
  sums: string[];
}

/** 오간 것 하나 */
export interface Beat {
  /** [ms], 1970년부터 */
  at: number;
  from: string;
  to: string;
  kind: Row["kind"];
  name: string;
  /** 답이 오기까지 [ms] */
  took?: number;
  /** 차례를 정하는 때 [ms] */
  order: number;
  /** 여럿을 모은 것이면 몇 개 */
  times?: number;
}

/** 자세 목록을 맞추는 일은 판마다 몇백 번이고 흐름이 아니다 */
const HIDDEN = new Set(["pose_set", "pose_list"]);
/** 답과 걸음은 하고 나서 적혀 다음 물음보다 늦기도 하다. 차례를 정할 때 이만큼 당긴다 [ms] */
const LATE = 15;
/** 한 묶음으로 되풀이되는 줄의 끝 */
const LONGEST = 14;

/** 이 종류의 판 가운데 가장 새 것의 폴더. 없으면 null이다 */
export function newest(records: string, kind: string): string | null {
  if (!existsSync(records)) return null;
  const found = readdirSync(records)
    .filter((name) => name.slice(20) === kind && existsSync(join(records, name, FILE)))
    .sort();
  return found.length ? join(records, found.at(-1)!) : null;
}
const FILE = join("bus", "bus.mcap");

/** 메시지 하나. 때는 보낸 쪽의 시계다 [ms] */
type Envelope = { sender: string; t: number } & (
  | { type: "record" | "camera_record"; body: Asked }
  | { type: "event"; body: { kind: string; module: string; request: number } }
  | { type: "step_record"; body: { phase: "ask" | "reply" | "error"; type: string } }
);

/** 물음과 답 */
interface Asked {
  request: { sender: string; id: number; type: string; t: number };
  reply_t?: number;
}

/** 판 하나의 메시지를 읽어 오간 것으로 바꾼다 */
export async function readBeats(folder: string, { steps, sums }: Known): Promise<Beat[]> {
  const file = await open(join(folder, FILE), "r");
  try {
    const reader = await McapIndexedReader.Initialize({
      readable: await readable(file),
      decompressHandlers: { zstd: (data) => zstdDecompressSync(data) },
    });
    const topics = [...reader.channelsById.values()]
      .map(({ topic }) => topic)
      .filter((topic) => /\/(record|events)$|\/steps\//.test(topic));
    const beats: Beat[] = [];
    /** 끝을 기다리는 물음 */
    const asked = new Map<string, Beat>();
    /** 답을 기다리는 걸음 */
    const waiting: Beat[] = [];
    const text = new TextDecoder();
    for await (const { data } of reader.readMessages({ topics })) {
      const message = JSON.parse(text.decode(data)) as Envelope;
      const { sender, type, body } = message;
      if (type === "record" || type === "camera_record") {
        const { request, reply_t } = body;
        if (HIDDEN.has(request.type)) continue;
        const beat: Beat = {
          ...{ at: request.t, order: request.t, from: request.sender, to: sender },
          ...{ kind: "ask", name: request.type },
          ...(reply_t !== undefined && { took: reply_t - request.t }),
        };
        beats.push(beat);
        asked.set(`${request.sender}/${request.id}`, beat);
      } else if (type === "event") {
        const ask = body.kind === "done" && asked.get(`${body.module}/${body.request}`);
        if (ask) beats.push(answer(ask, "done", message.t));
      } else if (type === "step_record" && body.phase === "ask") {
        const to = steps[body.type];
        const beat: Beat = {
          ...{ at: message.t, order: message.t - LATE, from: sender, to: to ?? sender },
          ...{ kind: "ask", name: body.type },
        };
        waiting.push(beat);
        if (to) beats.push(beat);
      } else if (type === "step_record") {
        const ask = waiting.pop();
        if (ask && ask.to !== ask.from) beats.push(answer(ask, body.type, message.t));
      }
    }
    beats.sort((a, b) => a.order - b.order);
    return gather(beats, new Set(sums));
  } finally {
    await file.close();
  }
}

const answer = ({ from, to, at, order }: Beat, name: string, t: number): Beat => ({
  ...{ at: t, order: Math.max(order + 0.001, t - LATE * 2), from: to, to: from },
  ...{ kind: "reply", name, took: t - at },
});

/** 셈만 시키는 물음이 이만큼 이어지면 모은다 */
const MANY = 4;

function gather(beats: Beat[], sums: ReadonlySet<string>): Beat[] {
  const found: Beat[] = [];
  for (let i = 0; i < beats.length;) {
    const first = beats[i]!;
    let end = i;
    while (end < beats.length && sums.has(beats[end]!.name) && beats[end]!.from === first.from)
      end++;
    const run = beats.slice(i, end);
    if (run.length < MANY) {
      found.push(first);
      i++;
      continue;
    }
    const last = run.at(-1)!;
    const name = [...new Set(run.map(({ name }) => name))].sort().join(", ");
    found.push({ ...first, name, took: last.at + (last.took ?? 0) - first.at, times: run.length });
    i = end;
  }
  return found;
}

async function readable(file: FileHandle) {
  const { size } = await file.stat();
  return {
    size: () => Promise.resolve(BigInt(size)),
    read: async (offset: bigint, length: bigint) => {
      const data = new Uint8Array(Number(length));
      await file.read(data, 0, data.length, Number(offset));
      return data;
    },
  };
}

/** 흐름 하나를 그린다. 그 메시지가 기록에 없으면 null이다 */
export function flow(
  told: FlowTold,
  folder: string,
  beats: Beat[],
  speaker: (name: string) => string | undefined,
  noteOf: (name: string) => string,
): Flow | null {
  const begun = beats.findIndex(({ name }) => name === told.from);
  const to = beats.findIndex(({ name }, i) => i > begun && name === told.to);
  if (begun < 0 || to < 0) return null;
  const from = beats.findLastIndex(({ name }, i) => i < to && name === told.from);
  const first = Math.max(0, from - (told.before ?? 0));
  const last = Math.min(beats.length - 1, to + (told.after ?? 0));
  const lanes: string[] = [];
  const lane = (name: string) => {
    const id = speaker(name) ?? name;
    if (!lanes.includes(id)) lanes.push(id);
    return lanes.indexOf(id);
  };
  const start = beats[first]!.at;
  const rows = beats.slice(first, last + 1).map(({ at, from, to, kind, name, took, times }) => {
    const note = noteOf(name);
    return {
      ...{ at: (at - start) / 1000, from: lane(from), to: lane(to), kind, name },
      ...(note && { note }),
      ...(took !== undefined && { took: took / 1000 }),
      ...(times && { times }),
    };
  });
  const folded = fold(rows);
  return {
    ...{ id: told.id, title: told.title, note: told.note },
    ...{ at: new Date(start).toISOString(), record: basename(folder) },
    ...{ seconds: (beats[last]!.at - start) / 1000, lanes, ...folded },
  };
}

/** 되풀이를 접는다: 같은 줄들이 이어서 되풀이되면 한 번만 두고 몇 번인지 적는다 */
export function fold(rows: (Row & { times?: number })[]): { rows: Row[]; loops: Loop[] } {
  const keys = rows.map(({ from, to, kind, name }) => `${from}>${to} ${kind} ${name}`);
  const kept: Row[] = [];
  const loops: Loop[] = [];
  for (let i = 0; i < rows.length;) {
    let best = { size: 1, times: 1 };
    for (let size = 1; size <= LONGEST && i + size * 2 <= rows.length; size++) {
      let times = 1;
      while (keys.slice(i, i + size).every((key, k) => keys[i + times * size + k] === key)) times++;
      // 더 많은 줄을 접는 것이, 같으면 짧은 묶음이 낫다
      if ((times - 1) * size > (best.times - 1) * best.size) best = { size, times };
    }
    const { size, times } = best;
    const first = kept.length;
    if (times > 1) loops.push({ first, last: first + size - 1, times });
    for (let k = 0; k < size; k++) {
      const same = Array.from({ length: times }, (_, n) => rows[i + n * size + k]!);
      const { times: many, ...row } = same[0]!;
      if (many) loops.push({ first: first + k, last: first + k, times: many });
      const tooks = same.flatMap(({ took }) => took ?? []).sort((a, b) => a - b);
      kept.push({ ...row, ...(tooks.length && { took: tooks[tooks.length >> 1]! }) });
    }
    i += size * times;
  }
  return { rows: kept, loops };
}
