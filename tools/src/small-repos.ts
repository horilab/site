// 시험용 작은 레포 둘과 판 기록 하나를 임시 폴더에 만든다: 전체 지도를 그리는 코드를 진짜 git과 진짜 기록으로 돌려 본다.
//
// - 상자 팔(boxarm): Rust 크레이트 셋. 파이에서 도는 컨트롤러와, 놀이와 컨트롤러 사이의 로봇 모듈
// - 상자 놀이(boxgame): Python 패키지 둘, 화면 꾸러미 하나, 어느 꾸러미에도 들지 않은 도구 하나, 판 기록에서 뽑는 흐름
//
// 때와 만든 이를 정해 두어 커밋도 늘 같다. 시험용 작은 선반(small.ts)의 지도가 이것으로 그린 것이다.

import { execFileSync } from "node:child_process";
import { mkdirSync, openSync, closeSync, writeFileSync, writeSync } from "node:fs";
import { dirname, join } from "node:path";

import { McapWriter } from "@mcap/core";

import type { Given } from "./map/draw.ts";
import type { Ground } from "./map/system.ts";

const GROUND: Ground = {
  size: [780, 460],
  repos: { boxarm: "상자 팔", boxgame: "상자 놀이" },
  place: [
    {
      ...{ id: "people", title: "보는 화면", note: "폰", rows: ["screen"] },
      box: [0, 0, 170, 460],
    },
    {
      ...{ id: "pc", title: "PC", note: "놀이가 도는 곳", rows: ["app", "bus", "robot"] },
      box: [220, 0, 330, 460],
    },
    {
      ...{ id: "pi", title: "로봇 파이", note: "팔을 움직이는 곳", rows: ["controller", "arm"] },
      box: [610, 0, 170, 460],
    },
  ],
};

type Files = Record<string, string>;

const BOXARM: Files = {
  "docs/architecture.toml": `
[[program]]
id = "robot-module"
title = "로봇 모듈"
place = "pc"
row = "robot"
note = "놀이와 컨트롤러 사이의 다리"
about = ["놀이의 모든 명령이 여기를 지난다.", "로봇으로 가는 길은 하나다."]
packages = ["crates/robot-module", "crates/api"]
runs = ["boxgame:stacks/real.toml#robot-module"]
speaks = ["robot-module/*"]
links = [
  { to = "bus", kind = "bus", note = "상태와 답" },
  { to = "controller", kind = "api", note = "실행" },
]

[[program]]
id = "controller"
title = "컨트롤러"
place = "pi"
row = "controller"
note = "팔을 움직이는 하나뿐인 프로그램"
packages = ["crates/controller"]
runs = ["pi/box-controller.service"]
speaks = ["controller"]
links = [{ to = "arm", kind = "wire", note = "서보 버스" }]

[[program]]
id = "arm"
title = "팔"
place = "pi"
row = "arm"
kind = "thing"
note = "관절 둘"
`,
  "pi/box-controller.service": "[Service]\nExecStart=/opt/box/controller\n",
  "Cargo.toml": `[workspace]\nmembers = ["crates/*"]\n`,
  "crates/api/Cargo.toml": `
[package]
name = "boxarm-api"
description = "컨트롤러와 말하는 타입 (docs/decisions/0001-api.md)"
`,
  "crates/api/src/lib.rs": `//! 물음과 답의 타입. 이름은 여기서 정한다.

/// 팔에게 시키는 일.
#[derive(Debug)]
pub enum Request {
    MoveTo(Pose),
    Turn { joint: usize, by: f64 },
    Stop,
}

/// 관절마다의 각 [rad].
pub struct Pose {
    pub joints: Vec<f64>,
}

/// 답할 수 있는 것.
pub trait Answer {
    fn ok(&self) -> bool;
}
`,
  "crates/controller/Cargo.toml": `
[package]
name = "boxarm-controller"
description = "팔을 움직이는 프로그램"

[dependencies]
boxarm-api = { path = "../api" }
`,
  "crates/controller/src/main.rs": `//! 팔을 움직인다.

use boxarm_api::{Answer, Pose, Request};

/// 팔 하나를 쥔 컨트롤러.
pub struct Controller {
    pose: Pose,
    asked: Option<Request>,
}

impl Controller {
    fn step(&mut self) {}

    /// 하나를 받아 끝까지 한다
    pub fn run(&mut self, request: Request) -> bool {
        self.asked = Some(request);
        true
    }
}

impl Answer for Controller {
    fn ok(&self) -> bool {
        self.asked.is_none()
    }
}

fn main() {}

#[cfg(test)]
mod tests {
    struct Hidden;
}
`,
  "crates/controller/tests/run.rs": "struct NotShown;\n",
  "crates/robot-module/Cargo.toml": `
[package]
name = "boxarm-robot-module"
description = "놀이와 컨트롤러 사이의 다리"

[dependencies]
boxarm-api = { path = "../api" }
serde = "1"
`,
  "crates/robot-module/src/lib.rs": `//! 놀이의 명령을 컨트롤러에 넘긴다.

/// 조종권을 쥔 손님.
pub struct Guest(pub String);

/// 명령을 넘기는 다리.
pub struct Bridge {
    guest: Option<Guest>,
}

impl Bridge {
    pub fn pass(&self, request: &Request) -> Result<Pose, Refused> {
        todo!()
    }
}

/// 까닭이 있는 거절.
pub struct Refused {
    pub why: String,
}

/// 다리를 연다
pub fn open(name: &str) -> Bridge {
    todo!()
}
`,
};

const BOXGAME: Files = {
  "docs/architecture.toml": `
[[program]]
id = "screen"
title = "놀이 화면"
place = "people"
row = "screen"
kind = "screen"
note = "차례와 상자를 보는 화면"
packages = ["web"]
links = [{ to = "game", kind = "api", note = "상태와 누름" }]

[[program]]
id = "game"
title = "놀이"
place = "pc"
row = "app"
note = "규칙과 차례"
packages = ["modules/game", "modules/rules"]
runs = ["stacks/real.toml#game"]
speaks = ["game"]
links = [{ to = "bus", kind = "bus", note = "시키기와 묻기" }]

[[program]]
id = "chooser"
title = "고르기"
place = "pc"
row = "app"
note = "어느 상자를 집을지 답한다"
runs = ["stacks/real.toml#chooser"]
speaks = ["chooser"]
links = [{ to = "bus", kind = "bus", note = "고른 상자" }]

[[program]]
id = "bus"
title = "메시지 버스"
place = "pc"
row = "bus"
kind = "bus"
note = "모두가 여기로만 말한다"
runs = ["stacks/real.toml#router"]

[messages]
sums = ["fk", "ik"]
steps = { Choose = "chooser" }

[[flow]]
id = "first-box"
title = "둘러보고 상자 하나를 고른다"
note = "조종권을 받고, 세 번 둘러본 뒤, 어느 상자를 집을지 묻는다"
record = "real-game"
from = "take_control"
to = "Choose"
after = 1
`,
  "stacks/real.toml": ["router", "game", "chooser", "robot-module"]
    .map((name) => `[[process]]\nname = "${name}"\n`)
    .join("\n"),
  "schema/messages.json": JSON.stringify({
    $defs: {
      TakeControl: {
        description: "조종권을 받는다 (0002의 4). 한 번에 한 손님만 움직인다.",
        properties: { type: { const: "take_control" } },
      },
      Move: { description: "이 자세로 간다.", properties: { type: { const: "move" } } },
    },
  }),
  "modules/rules/pyproject.toml": `
[project]
name = "boxgame-rules"
description = "놀이의 규칙"
dependencies = []
`,
  "modules/rules/src/boxgame_rules/__init__.py": `"""놀이의 규칙. 통신하지 않는다."""

from enum import StrEnum


class Turn(StrEnum):
    """누구 차례인가."""

    ROBOT = "robot"
    HUMAN = "human"


class Rules:
    """둘 수 있는 수를 센다."""

    first: Turn = Turn.HUMAN

    def allowed(self, boxes: list[str]) -> int:
        return len(boxes)

    def _count(self) -> int:
        return 0
`,
  "modules/game/pyproject.toml": `
[project]
name = "boxgame-game"
description = "놀이 한 판의 진행"
dependencies = ["boxgame-rules>=0.1", "pydantic"]
`,
  "modules/game/src/boxgame_game/match.py": `"""놀이 한 판."""

from boxgame_rules import Rules, Turn


class Match:
    """놀이 한 판의 진행."""

    def __init__(self, rules: Rules, name: str) -> None:
        self._rules = rules
        self.turn: Turn = rules.first
        self.log = Log()

    def play(self, turn: Turn) -> bool:
        return True


class Log:
    """한 일의 기록."""

    lines: list[str]


class QuietMatch(Match):
    """아무것도 적지 않는 판."""


def start(name: str) -> Match:
    return Match(Rules(), name)
`,
  "web/package.json": JSON.stringify({ name: "@boxgame/web", description: "놀이 화면" }),
  "web/src/App.tsx": `// 놀이 화면: 차례와 상자를 보인다

import type { State } from "./state";

/** 화면 전체 */
export function App({ state }: { state: State }) {
  return <Boxes left={state.left} />;
}

function Boxes({ left }: { left: number }) {
  return <p>{left}</p>;
}
`,
  "web/src/state.ts": `// 놀이의 상태

/** 지금 보이는 것 */
export interface State {
  turn: Turn;
  left: number;
}

export type Turn = "robot" | "human";

export const next = (turn: Turn): Turn => (turn === "robot" ? "human" : "robot");
`,
  "web/src/made.ts": `// 뽑은 파일이다. 고치지 않는다\n\nexport interface Made {\n  id: string;\n}\n`,
  "web/test/app.test.ts": "export interface NotShown { id: string }\n",
  "tools/count.py": `"""상자를 센다."""\n\n\ndef count(boxes: list[str]) -> int:\n    return len(boxes)\n`,
};

const DAY = "2026-12-31T05:51:00+09:00";

/** git이 아는 폴더로 만든다. 줄 끝, 때, 만든 이를 정해 어느 PC에서나 같은 커밋이 된다 */
function commit(folder: string, files: Files): string {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), text);
  }
  const git = (...args: string[]) =>
    execFileSync("git", ["-C", folder, "-c", "core.autocrlf=false", ...args], {
      windowsHide: true,
      env: {
        ...process.env,
        ...{ GIT_AUTHOR_NAME: "small", GIT_AUTHOR_EMAIL: "small@example.com" },
        ...{ GIT_COMMITTER_NAME: "small", GIT_COMMITTER_EMAIL: "small@example.com" },
        ...{ GIT_AUTHOR_DATE: DAY, GIT_COMMITTER_DATE: DAY },
      },
    });
  git("init", "--quiet", "--initial-branch=main");
  git("add", "--all");
  git("-c", "commit.gpgsign=false", "commit", "--quiet", "--no-verify", "-m", "small");
  return folder;
}

/** 메시지 하나: 시작에서 몇 ms, 어느 주소로, 무엇을 */
type Said = [number, string, { sender: string; type: string; body: object }];

/** 놀이가 물은 것 하나와 그 답. 걸린 때를 주면 끝났다는 알림도 온다 */
let asked = 0;
function ask(at: number, type: string, reply: number, done?: number): Said[] {
  const request = { sender: "game", id: ++asked, type, t: Date.parse(DAY) + at };
  const answer = { sender: "robot-module/arm" };
  return [
    [
      at + reply,
      "box/arm/record",
      { ...answer, type: "record", body: { request, reply_t: request.t + reply } },
    ],
    ...(done === undefined
      ? []
      : ([
          [
            at + done,
            "box/arm/events",
            {
              ...answer,
              type: "event",
              body: { kind: "done", module: "game", request: request.id },
            },
          ],
        ] as Said[])),
  ];
}

const step = (at: number, phase: string, type: string): Said => [
  at,
  "box/game/steps/move",
  { sender: "game", type: "step_record", body: { phase, type } },
];

/** 판 하나: 조종권을 받고, 세 번 움직여 보고, 길을 셈하고, 상자를 고른다 */
function game(): Said[] {
  asked = 0;
  return [
    ...ask(0, "pose_set", 1),
    ...ask(20, "take_control", 4),
    ...[0, 1, 2].flatMap((n) => [
      ...ask(100 + n * 1000, "move", 12, 800 + n * 20),
      step(950 + n * 1000, "ask", "Look"),
      step(1050 + n * 1000, "reply", "Seen"),
    ]),
    ...[0, 1, 2, 3, 4, 5].flatMap((n) => ask(3300 + n * 30, n % 2 ? "ik" : "fk", 3)),
    step(3700, "ask", "Choose"),
    step(4100, "reply", "Chosen"),
    ...ask(4200, "move", 12, 700),
  ];
}

/** 판의 기록 (jenga의 기록기가 쓰는 꼴): 폴더 이름의 날짜 뒤가 판의 종류다 */
async function record(records: string): Promise<void> {
  const folder = join(records, "2026-12-31_05-51-00_real-game", "bus");
  mkdirSync(folder, { recursive: true });
  const file = openSync(join(folder, "bus.mcap"), "w");
  let written = 0n;
  const writer = new McapWriter({
    writable: {
      position: () => written,
      write: (data) => {
        written += BigInt(writeSync(file, data));
        return Promise.resolve();
      },
    },
  });
  await writer.start({ profile: "", library: "small" });
  const channels = new Map<string, number>();
  const text = new TextEncoder();
  for (const [at, topic, message] of game().sort(([a], [b]) => a - b)) {
    if (!channels.has(topic)) {
      const told = { topic, messageEncoding: "json", schemaId: 0, metadata: new Map() };
      channels.set(topic, await writer.registerChannel(told));
    }
    const time = BigInt(Date.parse(DAY) + at) * 1_000_000n;
    await writer.addMessage({
      ...{ channelId: channels.get(topic)!, sequence: 0, logTime: time, publishTime: time },
      data: text.encode(JSON.stringify({ ...message, t: Date.parse(DAY) + at })),
    });
  }
  await writer.end();
  closeSync(file);
}

/** 작은 레포들을 folder에 만들고, 그것을 그릴 때 볼 것을 준다 */
export async function smallRepos(folder: string): Promise<Given> {
  const records = join(folder, "records");
  await record(records);
  return {
    ground: GROUND,
    folders: new Map([
      ["boxarm", commit(join(folder, "boxarm"), BOXARM)],
      ["boxgame", commit(join(folder, "boxgame"), BOXGAME)],
    ]),
    records,
    before: [],
    code: "작은 레포를 그리는 코드",
  };
}
