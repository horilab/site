// 저장 서버와 잇는다: 알림을 듣고, 보내지 못한 것을 보내고, 머문 단계를 알린다.
//
// 서버가 꺼져 있어도 화면은 그대로 돈다. 누른 것은 progress가 갖고 있고, 다시 붙으면 먼저 한 것부터 보낸다. 다시 붙는 길은
// 알림(`/api/events`) 하나다: 보내다 막히면 알림도 끊고 처음부터 다시 붙는다.

import { create } from "zustand";

import type { Event, GuideState } from "../contract/api";
import { refreshIndex } from "./bundle";
import { arrive, type Change, sent, useProgress } from "./progress";

/** 이만큼 머문 단계만 알린다 [ms]. 훑어 넘긴 것은 보는 단계가 아니다 */
const STAYED = 2000;
/** 메모는 치기를 이만큼 멈춘 뒤에 보낸다 [ms] */
const TYPED = 1000;
/** 다시 붙기까지 [ms]. 못 붙을 때마다 두 배로 늘고, 이보다 길어지지 않는다 */
const AGAIN = 1000;
const LONGEST = 30_000;
/** 가이드를 열 때 서버의 답을 이만큼만 기다린다 [ms] */
const PATIENCE = 1000;

/** 서버와 붙어 있나 */
export const useLink = create<{ on: boolean }>(() => ({ on: false }));

let events: EventSource | null = null;
let wait = AGAIN;
/** 한 번이라도 붙은 적이 있나 */
let met = false;

/** 화면이 열려 있는 동안 서버와 잇는다. 한 번만 부른다 */
export function link(): void {
  connect();
  useProgress.subscribe(() => {
    if (useLink.getState().on) void send();
  });
}

function connect(): void {
  events = new EventSource("/api/events");
  events.onopen = () => {
    // 끊긴 동안 바뀐 표의 알림은 놓쳤다
    if (met) void refreshIndex();
    met = true;
    useLink.setState({ on: true });
    void send();
  };
  events.onmessage = ({ data }) => hear(JSON.parse(String(data)) as Event);
  events.onerror = lost;
}

function lost(): void {
  if (!events) return;
  events.close();
  events = null;
  useLink.setState({ on: false });
  setTimeout(connect, wait);
  wait = Math.min(2 * wait, LONGEST);
}

function hear(event: Event): void {
  if (event.kind === "index") {
    void refreshIndex();
    return;
  }
  learn(event.guide, event.state);
  arrive(event.guide, event.state);
}

/** 이 브라우저에 처음 여는 가이드라도 하던 자리에서 열리게, 서버에 적힌 것을 먼저 받는다. 서버가 없으면 그냥 연다 */
export async function catchUp(guide: string): Promise<void> {
  if (useLink.getState().on) return;
  try {
    const found = await fetch(`/api/state?guide=${encodeURIComponent(guide)}`, {
      signal: AbortSignal.timeout(PATIENCE),
    });
    if (!found.ok) return;
    const state = (await found.json()) as GuideState;
    learn(guide, state);
    arrive(guide, state);
  } catch {
    // 서버에 닿지 않는다. 이 브라우저에 있는 것으로 연다
  }
}

/** 받아 둔 사진 하나의 주소 */
export const photoAt = (id: number) => `/api/photo/${id}`;

/** 서버가 아는 보는 단계의 때 [ms] */
const known = new Map<string, number>();
const learn = (guide: string, { here }: GuideState) =>
  known.set(guide, here ? Date.parse(here.at) : 0);

let sending = false;
/** 보내는 동안 또 적었다 */
let more = false;
let later: ReturnType<typeof setTimeout> | undefined;

/** 보낼 것을 모두 보낸다. 한 번에 하나만 돈다 */
async function send(): Promise<void> {
  more = true;
  if (sending) return;
  sending = true;
  clearTimeout(later);
  try {
    let next = Infinity;
    while (more) {
      more = false;
      next = await round();
    }
    wait = AGAIN;
    if (next < Infinity) later = setTimeout(() => useLink.getState().on && void send(), next);
  } catch {
    // 서버에 닿지 않는다. 다시 붙으면 처음부터 보낸다
    lost();
  } finally {
    sending = false;
  }
}

/** 가이드마다 먼저 한 것부터 보낸다. 아직 때가 안 된 것(치고 있는 메모, 막 넘긴 단계)이 있으면 언제 다시 올지 준다 [ms] */
async function round(): Promise<number> {
  let next = Infinity;
  for (const guide of Object.keys(useProgress.getState())) {
    for (let change; (change = useProgress.getState()[guide]!.waiting[0]);) {
      const left = change.door === "note" ? until(change.sent.at, TYPED) : 0;
      if (left > 0) {
        next = Math.min(next, left);
        break;
      }
      if (!(await took(change))) break;
      sent(guide, change.sent.key);
    }
    const { here } = useProgress.getState()[guide]!;
    if (!here || Date.parse(here.at) <= (known.get(guide) ?? 0)) continue;
    const left = until(here.at, STAYED);
    if (left > 0) next = Math.min(next, left);
    else if (await took({ door: "here", sent: { guide, ...here } }))
      known.set(guide, Date.parse(here.at));
  }
  return next;
}

const until = (at: string, stay: number) => stay - (Date.now() - Date.parse(at));

type Sent = Change | { door: "here"; sent: { guide: string; step: string; at: string } };

/** 서버가 받았나. 꼴이 틀려 다시 보내도 같은 것은 버리고 적는다. 그 밖의 거절은 갖고 있는다 */
async function took({ door, sent }: Sent): Promise<boolean> {
  const answer = await fetch(`/api/${door}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(sent),
  });
  if (answer.status >= 500) throw new Error(`${door}: ${answer.status}`);
  if (answer.status === 400) {
    console.error(`서버가 받지 않아 버린다 (${door}): ${await answer.text()}`, sent);
    return true;
  }
  return answer.ok;
}
