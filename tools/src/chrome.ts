// 창 없는 진짜 크롬을 몬다. 화면의 시험이 쓰고, 묶음을 올릴 때 단계마다 그림을 찍는 데도 쓴다.
//
// 이 PC에 깔린 크롬을 새 프로필로 띄우고 원격 조종 말(CDP)로 부린다. 필요한 것이 몇 가지뿐이라 꾸러미를 두지 않는다.

import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const PLACES = [
  process.env.CHROME,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
];
/** 답이 이보다 늦으면 멈춘 것으로 본다 [ms] */
const PATIENCE = 30_000;
const LOST = "크롬이 끊겼다";

export interface Window {
  width: number;
  height: number;
  /** 화면 한 칸에 든 점의 수 */
  ratio?: number;
  /** 쪽마다 맨 먼저 돌릴 스크립트 */
  before?: string;
}

/** 화면의 한 네모 [화면 칸] */
export interface Clip {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Reply {
  id?: number;
  method?: string;
  params?: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: { message: string };
}

export class Chrome {
  readonly #process: ChildProcess;
  readonly #profile: string;
  #port = "";

  private constructor(process: ChildProcess, profile: string) {
    this.#process = process;
    this.#profile = profile;
  }

  static async open(more: string[] = []): Promise<Chrome> {
    const path = PLACES.find((place) => place && existsSync(place));
    if (!path) throw new Error("크롬을 찾지 못했다. 환경 변수 CHROME에 실행 파일의 자리를 적는다");
    const profile = mkdtempSync(join(tmpdir(), "site-chrome-"));
    const flags = [
      "--headless=new",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--hide-scrollbars",
      ...more,
      "about:blank",
    ];
    const chrome = new Chrome(spawn(path, flags, { stdio: "ignore" }), profile);
    const file = join(profile, "DevToolsActivePort");
    for (let i = 0; i < 100; i++) {
      await sleep(100);
      chrome.#port = (existsSync(file) && readFileSync(file, "utf8").split("\n")[0]) || "";
      if (chrome.#port) return chrome;
    }
    await chrome.close();
    throw new Error("크롬이 뜨지 않았다");
  }

  async page({ width, height, ratio = 1, before }: Window): Promise<Page> {
    const made = await fetch(`http://127.0.0.1:${this.#port}/json/new?about:blank`, {
      method: "PUT",
    });
    const { webSocketDebuggerUrl } = (await made.json()) as { webSocketDebuggerUrl: string };
    const socket = new WebSocket(webSocketDebuggerUrl);
    await new Promise((done, failed) => {
      socket.onopen = done;
      socket.onerror = failed;
    });
    const page = new Page(socket);
    await page.send("Page.enable");
    await page.send("Runtime.enable");
    await page.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: ratio,
      mobile: false,
    });
    if (before) await page.send("Page.addScriptToEvaluateOnNewDocument", { source: before });
    // 뒤에 있는 쪽은 장마다 부르기가 멈춘다
    await page.send("Page.bringToFront");
    return page;
  }

  async close(): Promise<void> {
    const { exitCode, signalCode } = this.#process;
    // 저 혼자 죽었으면 끝났다는 말이 다시 오지 않는다
    if (exitCode === null && signalCode === null) {
      const gone = new Promise((done) => this.#process.once("exit", done));
      this.#process.kill();
      await gone;
    }
    // 딸린 프로세스가 프로필을 잠깐 더 쥐고 있다. 죽은 크롬의 것은 더 오래 쥐고 있어 못 지울 때가 있다: 나중에 치운다 (follow.ts)
    try {
      rmSync(this.#profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // 임시 폴더에 남는다
    }
  }
}

export class Page {
  /** 쪽에서 난 오류와 경고 */
  readonly faults: string[] = [];
  readonly #socket: WebSocket;
  readonly #waiting = new Map<number, (reply: Reply) => void>();
  #count = 0;
  /** 마우스 단추를 누르고 있나 */
  #held = false;

  constructor(socket: WebSocket) {
    this.#socket = socket;
    socket.onmessage = ({ data }) => {
      const reply = JSON.parse(String(data)) as Reply;
      if (reply.id !== undefined) this.#waiting.get(reply.id)?.(reply);
      else this.#hear(reply);
    };
    socket.onclose = () => {
      for (const answer of [...this.#waiting.values()]) answer({ error: { message: LOST } });
    };
  }

  get #lost(): boolean {
    return this.#socket.readyState !== WebSocket.OPEN;
  }

  async close(): Promise<void> {
    await this.send("Page.close");
    this.#socket.close();
  }

  /** 원격 조종 말 하나 */
  send(method: string, params: object = {}): Promise<Record<string, unknown>> {
    if (this.#lost) return Promise.reject(new Error(`${method}: ${LOST}`));
    const id = ++this.#count;
    return new Promise((done, failed) => {
      const finish = () => {
        clearTimeout(late);
        this.#waiting.delete(id);
      };
      const late = setTimeout(() => {
        finish();
        failed(new Error(`${method}의 답이 없다\n${this.faults.join("\n")}`));
      }, PATIENCE);
      this.#waiting.set(id, ({ result, error }) => {
        finish();
        if (error) failed(new Error(`${method}: ${error.message}`));
        else done(result ?? {});
      });
      this.#socket.send(JSON.stringify({ id, method, params }));
    });
  }

  /** 주소를 열고, 이 식이 참이 될 때까지 기다린다 */
  async open(url: string, until: string, patience?: number): Promise<void> {
    await this.send("Page.navigate", { url });
    await this.until(until, patience);
  }

  /** 쪽에서 식을 셈한 값 */
  async run<T>(expression: string): Promise<T> {
    const { result, exceptionDetails } = (await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    })) as { result: { value: T }; exceptionDetails?: { exception?: { description?: string } } };
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? expression);
    return result.value;
  }

  /** 식이 참이 될 때까지 기다린다 */
  async until(expression: string, patience = 15_000): Promise<void> {
    const end = Date.now() + patience;
    while (Date.now() < end && !this.#lost) {
      // 새 쪽이 열리는 동안에는 셈할 곳이 없다
      if (await this.run<boolean>(`!!(${expression})`).catch(() => false)) return;
      await sleep(50);
    }
    const why = this.#lost ? LOST : "기다려도 참이 되지 않는다";
    throw new Error([`${why}: ${expression}`, ...this.faults].join("\n"));
  }

  /** 지금 화면이나 그 한 네모. 화질(0 ~ 100)을 주면 WebP이고, 주지 않으면 PNG다 */
  async shot(clip?: Clip, quality?: number): Promise<Buffer> {
    const { data } = await this.send("Page.captureScreenshot", {
      ...(quality === undefined ? { format: "png" } : { format: "webp", quality }),
      ...(clip && { clip: { ...clip, scale: 1 } }),
    });
    return Buffer.from(String(data), "base64");
  }

  async press(key: string): Promise<void> {
    for (const type of ["keyDown", "keyUp"])
      await this.send("Input.dispatchKeyEvent", { type, key, code: key });
  }

  async mouse(type: "move" | "down" | "up" | "wheel", x: number, y: number, deltaY = 0) {
    const name = {
      move: "mouseMoved",
      down: "mousePressed",
      up: "mouseReleased",
      wheel: "mouseWheel",
    };
    if (type === "down" || type === "up") this.#held = type === "down";
    const button = this.#held || type === "up" ? "left" : "none";
    const buttons = this.#held ? 1 : 0;
    const event = { type: name[type], x, y, button, buttons, clickCount: 1, deltaX: 0, deltaY };
    await this.send("Input.dispatchMouseEvent", event);
  }

  async click(x: number, y: number): Promise<void> {
    await this.mouse("down", x, y);
    await this.mouse("up", x, y);
  }

  #hear({ method, params }: Reply): void {
    if (method === "Runtime.exceptionThrown") {
      const { text, exception } = params!.exceptionDetails as {
        text: string;
        exception?: { description?: string };
      };
      this.faults.push(exception?.description ?? text);
    }
    if (
      method === "Runtime.consoleAPICalled" &&
      ["error", "warning"].includes(String(params!.type))
    ) {
      const said = params!.args as { value?: unknown; description?: string }[];
      this.faults.push(said.map(({ value, description }) => value ?? description).join(" "));
    }
  }
}
