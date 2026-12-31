// 진짜 저장 서버를 새 데이터베이스와 빈 폴더로 띄운다. 끄고 켜도 적힌 것은 그대로다.

import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { freshDatabase, psql } from "../../tools/src/postgres";

const ROOT = resolve(import.meta.dirname, "../..");
const SITE = join(ROOT, "target/debug", process.platform === "win32" ? "site.exe" : "site");

export class Server {
  readonly url: string;
  readonly #folder = mkdtempSync(join(tmpdir(), "site-server-"));
  /** 묶음의 선반. 시험용 작은 것을 베낀 것이라 시험이 새 판을 놓을 수 있다 */
  readonly shelf = join(this.#folder, "bundles");
  readonly #database: string;
  readonly #port: number;
  #address = "";
  #running: ChildProcess | null = null;

  private constructor(port: number) {
    this.#port = port;
    this.url = `http://127.0.0.1:${port}`;
    this.#database = `e2e-${process.pid}-${Date.now()}`;
  }

  static async open(): Promise<Server> {
    execFileSync("cargo", ["build", "-q", "--bin", "site"], { cwd: ROOT, stdio: "inherit" });
    const server = new Server(await freePort());
    cpSync(join(ROOT, "fixtures/small"), server.shelf, { recursive: true });
    for (const name of ["stills", "photos"]) mkdirSync(join(server.#folder, name));
    server.#address = await freshDatabase(server.#database);
    await server.start();
    return server;
  }

  async start(): Promise<void> {
    this.#running = spawn(SITE, ["serve"], {
      stdio: ["ignore", "ignore", "inherit"],
      env: {
        ...process.env,
        DATABASE_URL: this.#address,
        SITE_LISTEN: `127.0.0.1:${this.#port}`,
        SITE_BUNDLES: this.shelf,
        SITE_STILLS: join(this.#folder, "stills"),
        SITE_PHOTOS: join(this.#folder, "photos"),
      },
    });
    for (let tries = 0; tries < 100; tries++) {
      const answer = await fetch(`${this.url}/api/health`).catch(() => null);
      if (answer?.ok) return;
      await sleep(50);
    }
    throw new Error("저장 서버가 뜨지 않았다");
  }

  /** 갑자기 끈다 (전기가 나간 것과 같다) */
  async stop(): Promise<void> {
    const running = this.#running;
    this.#running = null;
    if (!running) return;
    const gone = new Promise((done) => running.once("exit", done));
    running.kill();
    await gone;
  }

  async close(): Promise<void> {
    await this.stop();
    rmSync(this.#folder, { recursive: true, force: true });
  }

  /** 데이터베이스에 바로 물어본다 */
  query(sql: string): string {
    return psql(this.#database, sql).trim();
  }

  /** Claude가 도구를 부르듯 부른다. 글을 준다 */
  async tool(name: string, given: object): Promise<string> {
    const answer = await fetch(`${this.url}/mcp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        ...{ jsonrpc: "2.0", id: 1, method: "tools/call" },
        params: { name, arguments: given },
      }),
    });
    const { result } = (await answer.json()) as { result: { content: { text: string }[] } };
    return result.content[0]!.text;
  }
}

function freePort(): Promise<number> {
  return new Promise((done) => {
    const probe = createServer().listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => done(port));
    });
  });
}
