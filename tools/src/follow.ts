// 설계가 바뀌면 조립 가이드와 메인의 로봇이, 코드가 바뀌면 전체 지도가 저절로 따라간다.
//
//     node tools/src/follow.ts            한 번 본다. 바뀐 것이 없으면 바로 끝난다
//     node tools/src/follow.ts install    2분마다 보게 건다. 코드를 올린 뒤에 다시 부르면 그것으로 바꾼다 (task.ts)
//     node tools/src/follow.ts remove     그만 본다
//
// 늘 떠 있는 프로그램을 두지 않는다. 할 일이 있을 때만 남아서, 고치기를 멈출 때까지 기다렸다가 새 판을 만들고 올린다.
//
// 설계는 이 레포 밖에 있고, 묶음을 만드는 프로그램(SITE_DESIGN)도 그쪽 것이다. 지도를 그리는 프로그램은 map/draw.ts다. 둘 다
// 부르는 법이 같다:
//
//     <프로그램> look                  자리마다의 지문. 표준 출력에 JSON 한 줄: [{"name": "<자리>", "print": "<지문>"}]
//     <프로그램> make <자리> <빈 폴더>    <폴더>/bundle/에 묶음을, 끝에 <폴더>/made.json을 쓴다 (Made)
//                                     끝나는 값: 0 만들었다 / 3 만드는 동안 설계가 또 바뀌었다 / 그 밖 못 만들었다.
//                                     못 만들었으면 표준 오류의 마지막 줄이 까닭이고, 화면에 그대로 나온다
//
// 자리는 선반의 <로봇>/<model이나 가이드>나 map이다. 하나가 깨져도 나머지는 간다. 앞에 적힌 것부터 만든다.
// 같은 자리를 둘이 내면 뒤에 적힌 것을 쓴다.
//
// 검사, 정지 그림, 올리기, 상태를 알리는 일은 모두 여기서 한다. 새 판은 옆에서 다 해 본 뒤에 선반에 놓으므로, 막히면 앞 판이
// 그대로 남고 화면에는 "설계와 다름"이 뜬다.
//
// 자리는 레포 밖의 파일 ~/horilab-site.env에 둔다 (올리는 자리는 upload.ts):
//     SITE_DESIGN=<프로그램과 인자>  SITE_HOME=<bundles/, stills/, follow.json이 놓이는 폴더>
// 로봇의 설계가 저마다 제 레포에 있으면 SITE_DESIGN_<로봇>으로 한 줄씩 더 적는다.

import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { constants, homedir, setPriority, tmpdir } from "node:os";
import { basename, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";

import type { DesignState } from "../../web/src/contract/index.ts";
import { kindOf, nowIn, put, readIndex, same, site, writeIndex } from "./shelf.ts";
import { stills } from "./stills.ts";
import { bundles, settings } from "./upload.ts";

/** 묶음을 만드는 프로그램 하나와 인자 */
type Program = string[];

/** 자리 하나의 설계 */
interface Design {
  /** `<로봇>/<model이나 가이드>`나 `map` */
  name: string;
  /** 설계 파일들의 내용에서 나온 지문 */
  print: string;
  /** 이것을 만드는 프로그램 */
  by: Program;
}

/** 프로그램이 새 판과 함께 적는 것 */
interface Made {
  /** 만들 때 읽은 설계의 지문 */
  print: string;
  /** 저절로 정한 것과 눈에 띈 흠 */
  notes: string[];
  /** 만들었지만 설계와 다른 점 (차례에 없는 부품 따위) */
  differs?: string;
}

/** 마지막으로 해 본 것 */
interface Kept {
  print: string;
  state: DesignState;
  remarks: string[];
  /** 못 만들었으면 언제 했나 [ms] */
  failed?: number;
}

/** follow.json. 지우면 처음부터 다시 만든다 */
interface Memory {
  designs: Record<string, Kept>;
  /** NAS에 올라가 있는 판 */
  sent: string[];
  /** NAS에 올라가 있는 표의 지문 */
  told: string;
}

export interface Settings {
  programs: Program[];
  /** bundles/, stills/, follow.json이 놓이는 폴더 */
  home: string;
  /** 고치기를 이만큼 멈추면 만든다. 만드는 동안에도 이만큼마다 또 바뀌었는지 본다 [ms] */
  settle?: number;
  /** 못 만든 것을 다시 해 보기까지 [ms]. 설계가 바뀌면 바로 한다 */
  again?: number;
  say?: (line: string) => void;
}

/** 만드는 데 이보다 오래 걸리면 멈춘 것이다 [ms]. 모양까지 다시 만들면 4분쯤이고, 다른 일이 PC를 다 쓰면 열 배까지 늦다 */
const LONGEST = 100 * 60_000;
/** 한 번 도는 데 이보다 오래 걸리면 어딘가에 걸린 것이다 [ms]. 걸리지 않으면 10분쯤이고, PC가 바빠 열 배가 늦어도 이 안이다 */
const STUCK = 3 * 3_600_000;
/** 만드는 동안 설계가 또 바뀌었다 */
const MOVED = 3;
/** 프로그램이 하는 말을 한글 그대로, 말하는 그때 받는다 (Python은 파이프에 쓸 때 모아 두었다 낸다) */
const SPOKEN = { ...process.env, PYTHONUTF8: "1", PYTHONUNBUFFERED: "1" };

export class Follow {
  readonly #programs: Program[];
  readonly #home: string;
  readonly #shelf: string;
  readonly #settle: number;
  readonly #again: number;
  readonly #say: (line: string) => void;
  readonly #memory: Memory;

  constructor({
    programs,
    home,
    settle = 60_000,
    again = 30 * 60_000,
    say = console.log,
  }: Settings) {
    this.#programs = programs;
    this.#home = home;
    this.#shelf = join(home, "bundles");
    this.#settle = settle;
    this.#again = again;
    this.#say = say;
    const file = join(home, "follow.json");
    this.#memory = existsSync(file)
      ? (JSON.parse(readFileSync(file, "utf8")) as Memory)
      : { designs: {}, sent: [], told: "" };
  }

  /** 바뀐 설계가 없어질 때까지 한다 */
  async run(): Promise<void> {
    let before = new Map<string, string>();
    for (;;) {
      const designs = await this.#look();
      const moved = designs.filter(
        ({ name, print }) => this.#memory.designs[name]?.print !== print,
      );
      await this.#tell(new Set(moved.map(({ name }) => name)));
      const again = designs.filter(({ name }) => {
        const { failed } = this.#memory.designs[name] ?? {};
        return failed !== undefined && Date.now() - failed > this.#again;
      });
      // 모형이 아직 없는 로봇은 모형부터다: 가이드만 있는 로봇은 표에 없다
      const early = ({ name }: Design) =>
        kindOf(name) === "guide" && !nowIn(this.#shelf, modelOf(name));
      const todo = [...moved, ...again].sort((a, b) => Number(early(a)) - Number(early(b)));
      if (!todo.length) return;
      // 고치는 중일 수 있다: 한 번 더 볼 때까지 그대로인 것부터 만든다
      const settled = todo.find(({ name, print }) => before.get(name) === print);
      before = new Map(designs.map(({ name, print }) => [name, print]));
      if (settled) await this.#make(settled);
      else await sleep(this.#settle);
    }
  }

  /** 자리마다의 지문. 답하지 못한 프로그램의 것은 빼고 준다: 나머지는 간다 */
  async #look(programs = this.#programs): Promise<Design[]> {
    const looks = programs.map(async (by) => {
      const [command, ...args] = by;
      const options = { windowsHide: true, env: SPOKEN };
      const { stdout } = await promisify(execFile)(command!, [...args, "look"], options);
      return (JSON.parse(stdout) as Omit<Design, "by">[]).map((one) => ({ ...one, by }));
    });
    const found = (await Promise.allSettled(looks)).flatMap((look) => {
      if (look.status === "fulfilled") return look.value;
      this.#say(`지문을 보지 못했다: ${tail(look.reason)}`);
      return [];
    });
    // 자리마다 하나만 남긴다: 둘을 다 두면 번갈아 새로 만든다
    return [...new Map(found.map((one) => [one.name, one])).values()];
  }

  /** 새 판을 만들어 선반에 놓고, 어떻게 됐는지 적는다 */
  async #make(design: Design): Promise<void> {
    const { name } = design;
    const before = this.#memory.designs[name];
    const out = mkdtempSync(join(tmpdir(), "site-follow-"));
    this.#say(`${name}: 바뀌어 새 판을 만든다`);
    try {
      if (!(await this.#ran(design, out))) {
        this.#say(`${name}: 만드는 동안 또 바뀌었다`);
        return;
      }
      const { print, notes, differs } = JSON.parse(
        readFileSync(join(out, "made.json"), "utf8"),
      ) as Made;
      const said = (await this.#place(name, join(out, "bundle")))
        ? "새 판을 놓았다"
        : "보이는 것은 그대로다";
      const state: DesignState = differs ? { kind: "differs", reason: differs } : { kind: "same" };
      this.#memory.designs[name] = { print, state, remarks: notes };
      this.#say(`${name}: ${said}${differs ? ` (설계와 다름: ${differs})` : ""}`);
    } catch (error) {
      const reason = (error instanceof Error ? error.message : String(error)).slice(0, 600);
      this.#say(`${name}: 만들지 못했다: ${reason}`);
      // 만들다 새로 읽은 파일이 있으면 지문도 달라졌다
      const looked = await this.#look([design.by]);
      const now = looked.find((one) => one.name === name)?.print ?? design.print;
      this.#memory.designs[name] = {
        ...{ print: now, state: { kind: "differs", reason }, remarks: before?.remarks ?? [] },
        failed: Date.now(),
      };
    } finally {
      this.#save();
      rmSync(out, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  }

  /** 프로그램에 시킨다. 만드는 동안 설계가 또 바뀌면 그만두고 false를 준다 */
  async #ran({ name, print, by }: Design, out: string): Promise<boolean> {
    const [command, ...args] = by;
    const child = spawn(command!, [...args, "make", name, out], {
      ...{ stdio: ["ignore", "pipe", "pipe"], windowsHide: true },
      env: SPOKEN,
    });
    let wrong = "";
    let stopped: "moved" | "late" | null = null;
    child.stdout.setEncoding("utf8").on("data", (text: string) => {
      for (const line of text.split(/\r?\n/)) if (line.trim()) this.#say(`  ${line}`);
    });
    child.stderr.setEncoding("utf8").on("data", (text: string) => {
      wrong = (wrong + text).slice(-20_000);
    });
    const watching = setInterval(() => {
      void this.#look([by]).then((designs) => {
        const now = designs.find((one) => one.name === name)?.print;
        // 다 만들고 끝나는 참이면 지문은 새로 적힌 것이다
        if (!now || now === print || existsSync(join(out, "made.json"))) return;
        stopped ??= "moved";
        void kill(child.pid!);
      });
    }, this.#settle);
    const limit = setTimeout(() => {
      stopped ??= "late";
      void kill(child.pid!);
    }, LONGEST);
    const code = await new Promise<number | null>((done, failed) => {
      child.once("error", failed);
      child.once("close", done);
    }).finally(() => {
      clearInterval(watching);
      clearTimeout(limit);
    });
    if (stopped === "moved" || code === MOVED) return false;
    if (stopped === "late") throw new Error("100분이 지나도 끝나지 않았다");
    if (code === 0) return true;
    this.#say(wrong.trim());
    throw new Error(tail(wrong) || `만드는 프로그램이 ${code}로 끝났다`);
  }

  /** 새로 만든 것을 검사하고 그려 본 뒤 선반에 놓는다. 지금 판과 같으면 놓지 않고 false를 준다 */
  async #place(name: string, folder: string): Promise<boolean> {
    const now = nowIn(this.#shelf, name);
    if (now && same(now, folder)) return false;
    const guide = kindOf(name) === "guide";
    await site("check", folder, ...(now && guide ? ["--before", now] : []));
    const print = await site("print", folder);
    if (guide) await this.#draw(name, folder, print);
    put(this.#shelf, name, folder, print);
    await site("index", this.#shelf);
    this.#forget(name);
    return true;
  }

  /** 새 판의 정지 그림을 옆의 작은 선반에서 찍는다. 그려지지 않는 단계가 있으면 여기서 막힌다 */
  async #draw(name: string, folder: string, print: string): Promise<void> {
    const model = nowIn(this.#shelf, modelOf(name));
    if (!model) throw new Error(`${modelOf(name)}이 아직 없다`);
    const shelf = mkdtempSync(join(tmpdir(), "site-shelf-"));
    try {
      cpSync(folder, join(shelf, name, print), { recursive: true });
      cpSync(model, join(shelf, modelOf(name), basename(model)), { recursive: true });
      await site("index", shelf);
      await stills(shelf, name, join(this.#home, "stills", name));
    } finally {
      rmSync(shelf, { recursive: true, force: true });
    }
  }

  /** 선반에서 치운 판의 정지 그림도 치운다 */
  #forget(place: string): void {
    const pictures = join(this.#home, "stills", place);
    if (!existsSync(pictures)) return;
    const kept = new Set(readdirSync(join(this.#shelf, place)));
    for (const name of readdirSync(pictures))
      if (!kept.has(name)) rmSync(join(pictures, name), { recursive: true, force: true });
  }

  /** 표에 상태를 얹고, NAS에 있는 것과 다르면 올린다 */
  async #tell(making: ReadonlySet<string>): Promise<void> {
    const path = join(this.#shelf, "index.json");
    if (!existsSync(path)) return;
    const index = readIndex(this.#shelf);
    const { designs } = this.#memory;
    const stateOf = (place: string): DesignState =>
      making.has(place) ? { kind: "making" } : (designs[place]?.state ?? { kind: "same" });
    if (index.map) index.map.state = stateOf(MAP);
    for (const robot of index.robots) {
      // 메인의 모형에서 손볼 것을 알릴 데가 따로 없어 그 로봇의 가이드에 같이 싣는다
      const model = designs[`${robot.id}/${MODEL}`];
      const odd = [
        ...(model?.remarks ?? []),
        ...(model?.state.kind === "differs"
          ? [`메인의 모형을 못 만들었다: ${model.state.reason}`]
          : []),
      ];
      for (const guide of robot.guides) {
        const place = `${robot.id}/${guide.id}`;
        guide.state = stateOf(place);
        guide.remarks = [...(designs[place]?.remarks ?? []), ...odd];
        if (!guide.remarks.length) delete guide.remarks;
      }
    }
    writeIndex(this.#shelf, index);
    const print = createHash("sha256").update(readFileSync(path)).digest("hex");
    if (print === this.#memory.told) return;
    const sent = new Set(this.#memory.sent);
    try {
      await bundles(this.#shelf, join(this.#home, "stills"), sent);
      this.#memory.told = print;
    } catch (error) {
      // NAS가 꺼져 있으면 다음에 볼 때 다시 올린다
      this.#say(`올리지 못했다: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      this.#memory.sent = [...sent].slice(-200);
      this.#save();
    }
  }

  #save(): void {
    const file = join(this.#home, "follow.json");
    writeFileSync(`${file}.new`, `${JSON.stringify(this.#memory, null, 2)}\n`);
    renameSync(`${file}.new`, file);
  }
}

/** 전체 지도의 자리 */
const MAP = "map";
/** 메인에 세우는 모형의 자리 이름 */
const MODEL = "model";
/** 이 자리의 로봇의 모형 */
const modelOf = (place: string) => `${place.split("/")[0]}/${MODEL}`;

/** 길게 늘어놓은 까닭에서 읽을 한 줄: 마지막에 난 오류. Node는 그 뒤에 부른 자리와 제 판을 더 적는다 */
function tail(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.trim().split(/\r?\n/).at(-1)!;
}

/** 딸린 프로세스까지 모두 멈춘다 */
async function kill(pid: number): Promise<void> {
  if (process.platform === "win32")
    await promisify(execFile)("taskkill", ["/T", "/F", "/PID", String(pid)], {
      windowsHide: true,
    }).catch(() => undefined); // 이미 끝났으면 멈출 것이 없다
  else process.kill(pid, "SIGKILL");
}

/**
 * 한 번에 하나만 돈다. 프로세스가 죽으면 자물쇠는 저절로 풀린다. 앞의 것이 STUCK이 지나도 끝나지 않았으면 끊는다: 작업 스케줄러가 끊으면
 * 겉의 conhost만 끝나고 안의 것은 자물쇠를 쥔 채 남는다
 */
export async function turn(
  name: string,
  note: string,
  longest = STUCK,
): Promise<"mine" | "busy" | "stuck"> {
  const lock = createServer();
  const taken = await new Promise<boolean>((done) => {
    lock.once("error", () => done(false));
    lock.listen(`\\\\.\\pipe\\${name}`, () => done(true));
  });
  lock.unref();
  if (taken) {
    writeFileSync(note, JSON.stringify({ pid: process.pid, at: Date.now() }));
    return "mine";
  }
  if (!existsSync(note)) return "busy";
  const { pid, at } = JSON.parse(readFileSync(note, "utf8")) as { pid: number; at: number };
  if (Date.now() - at < longest) return "busy";
  await kill(pid);
  return "stuck";
}

/** 도중에 끊긴 일이 임시 폴더에 남긴 것을 치운다. 하루가 지난 것은 아무도 쓰지 않는다 */
export function sweep(folder = tmpdir()): void {
  const day = Date.now() - 24 * 3_600_000;
  for (const name of readdirSync(folder)) {
    if (!/^site-(chrome|dist|follow|nas|shelf|upload)-/.test(name)) continue;
    const path = join(folder, name);
    try {
      if (statSync(path).mtimeMs < day) rmSync(path, { recursive: true, force: true });
    } catch {
      // 누가 쥐고 있으면 다음에 치운다
    }
  }
}

/** 화면이 없는 곳에서 도므로 하는 일을 파일에 남긴다. 커지면 앞의 것 하나만 둔다 */
function logger(file: string): (line: string) => void {
  if (existsSync(file) && statSync(file).size > 1 << 20) renameSync(file, `${file}.old`);
  return (line) => {
    const at = new Date().toLocaleString("sv");
    console.log(line);
    appendFileSync(file, `${at} ${line}\n`);
  };
}

/** 적어 둔 설계 쪽 프로그램들: SITE_DESIGN과 SITE_DESIGN_<로봇> */
export const programsIn = (env: NodeJS.ProcessEnv): Program[] =>
  Object.entries(env)
    .filter(([name, line]) => /^SITE_DESIGN(_\w+)?$/.test(name) && line)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([, line]) => line!.split(" "));

if (import.meta.main) {
  const [what] = process.argv.slice(2);
  if (what === "install" || what === "remove") {
    const { install, remove } = await import("./task.ts");
    await (what === "install" ? install() : remove());
  } else if (what) {
    throw new Error("쓰는 법: node tools/src/follow.ts [install | remove]");
  } else {
    settings();
    const { SITE_HOME, LOCALAPPDATA = homedir() } = process.env;
    const designs = programsIn(process.env);
    if (!designs.length || !SITE_HOME)
      throw new Error("~/horilab-site.env에 SITE_DESIGN과 SITE_HOME을 적는다");
    const folder = join(LOCALAPPDATA, "horilab");
    mkdirSync(folder, { recursive: true });
    const say = logger(join(folder, "site-follow.log"));
    const mine = await turn("horilab-site-follow", join(folder, "site-follow.running"));
    if (mine === "stuck") say("앞의 일이 세 시간이 지나도 끝나지 않아 끊었다. 다음에 이어 한다");
    if (mine !== "mine") process.exit();
    // PC를 쓰는 일에 자리를 내준다. 부르는 프로그램들도 이것을 물려받는다
    setPriority(constants.priority.PRIORITY_BELOW_NORMAL);
    try {
      sweep();
      const { update } = await import("./task.ts");
      // 새 코드를 못 받아도 하던 일은 한다
      const fresh = await update().catch((error: unknown) => {
        say(`새 코드를 받지 못했다: ${tail(error)}`);
        return false;
      });
      if (fresh) say("새 코드를 받았다. 다음에는 그것으로 돈다");
      else {
        const map = [process.execPath, join(import.meta.dirname, "map", "draw.ts")];
        await new Follow({ programs: [...designs, map], home: SITE_HOME, say }).run();
      }
    } catch (error) {
      say(`멈췄다: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
      process.exitCode = 1;
    }
  }
}
