// NAS에 올라가는 것 전부(정문, 저장 서버, PostgreSQL, 백업)를 이 PC에 띄우고 쓰는 그대로 부린다. 메모리의 상한도 그대로다.

import { cpSync } from "node:fs";
import { request } from "node:https";
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { GuideState } from "../../web/src/contract/api.ts";
import { Chrome } from "../src/chrome.ts";
import { docker, DOMAIN, Nas, SITE, until } from "../src/nas.ts";
import { build, image } from "../src/server.ts";
import { DRAWN } from "../src/site.ts";
import { build as buildWeb } from "vite";

const ROOT = resolve(import.meta.dirname, "../..");
const GUIDE = "boxarm/boxes";
const STEPS = ["servo-into-base", "lid-on-servo", "lid-screw", "lead-to-base"];

let nas: Nas;
beforeAll(async () => {
  build();
  const root = resolve(ROOT, "web");
  await buildWeb({ root, logLevel: "error" });
  nas = await Nas.open(
    (share) => {
      cpSync(resolve(root, "dist"), `${share}/web`, { recursive: true });
      cpSync(resolve(ROOT, "fixtures/small"), `${share}/bundles`, { recursive: true });
    },
    { image: await image("horilab-site-server:try") },
  );
  await healthy();
});
afterAll(() => nas?.close());

const healthy = () =>
  until("서버가 괜찮아지기", async () => (await nas.get("/api/health"))?.status === 200, 60_000);
const post = (path: string, body: object | string, type = "application/json") =>
  nas.get(path, SITE, {
    method: "POST",
    headers: { "Content-Type": type },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const state = async () =>
  JSON.parse((await nas.get(`/api/state?guide=${GUIDE}`))!.body.toString()) as GuideState;
const done = (step: string) =>
  post("/api/done", {
    key: crypto.randomUUID(),
    guide: GUIDE,
    change: { kind: "done", step, print: "0123456789abcdef" },
    at: new Date().toISOString(),
  });
const tool = async (name: string, given: object) =>
  nas.get("/mcp", SITE, {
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

/** 알리기에 붙는다. 들은 글을 모은다 */
function listen(): Promise<{ heard: () => string; open: () => boolean; close: () => void }> {
  return new Promise((done, failed) => {
    let said = "";
    let open = true;
    const asked = request(
      {
        ...{ host: "127.0.0.1", port: nas.port, servername: SITE, path: "/api/events" },
        ...{ rejectUnauthorized: false, agent: false, headers: { Host: `${SITE}:${nas.port}` } },
      },
      (answer) => {
        answer.on("data", (part: Buffer) => (said += part.toString()));
        answer.on("close", () => (open = false));
        answer.on("error", () => (open = false));
        done({ heard: () => said, open: () => open, close: () => asked.destroy() });
      },
    );
    asked.on("error", failed);
    asked.end();
  });
}

/** 컨테이너가 쓰는 메모리 [MB] */
async function memory(): Promise<Record<string, number>> {
  const ids = (await nas.compose("ps", "--quiet")).trim().split("\n");
  const said = await docker(
    ...["stats", "--no-stream", "--format", `{{index (split .Name "-") 4}} {{.MemUsage}}`, ...ids],
  );
  return Object.fromEntries(
    said
      .trim()
      .split("\n")
      .map((line) => {
        const [, name, much, unit] = /^(\w+) ([\d.]+)(\w+)/.exec(line)!;
        return [name!, Number(much) / (unit === "KiB" ? 1024 : 1)];
      }),
  );
}
const restarts = async (service: string) => {
  const id = (await nas.compose("ps", "--quiet", service)).trim();
  return docker("inspect", "--format", "{{.RestartCount}} {{.State.OOMKilled}}", id);
};
const rows = (database: string) =>
  nas.compose(
    ...["exec", "-T", "db", "psql", "-qAt", "-Usite", `-d${database}`, "-c"],
    ["done_log", "note_log", "ask_log", "here", "photo"]
      .map((name) => `SELECT '${name}', count(*) FROM ${name}`)
      .join(" UNION ALL ") + " ORDER BY 1",
  );

/** 이만큼을 열씩 나란히 한다 */
async function often(times: number, go: (i: number) => Promise<unknown>): Promise<void> {
  let next = 0;
  await Promise.all(
    Array.from({ length: 10 }, async () => {
      while (next < times) await go(next++);
    }),
  );
}

it("진짜 크롬으로 정문을 지나 열리고, 누른 완료가 남는다. 막힌 주소는 없다", async () => {
  const chrome = await Chrome.open([
    `--host-resolver-rules=MAP *.${DOMAIN} 127.0.0.1`,
    "--ignore-certificate-errors",
  ]);
  try {
    const before = `window.blocked = [];
      addEventListener("securitypolicyviolation", ({ blockedURI, violatedDirective }) =>
        blocked.push(violatedDirective + " " + blockedURI));`;
    const page = await chrome.page({ width: 1280, height: 800, before });
    const site = `https://${SITE}:${nas.port}`;
    await page.open(`${site}/`, DRAWN);
    expect(await page.run("isSecureContext && 'gpu' in navigator")).toBe(true);
    await page.open(`${site}/${GUIDE}/${STEPS[0]}`, DRAWN);
    await page.run(
      `[...document.querySelectorAll("button")].find((one) => one.textContent === "완료").click()`,
    );
    await until("완료", async () => (await state()).done.length === 1);
    expect((await state()).done[0]!.step).toBe(STEPS[0]);
    expect(await page.run("blocked")).toEqual([]);
    expect(page.faults).toEqual([]);
  } finally {
    await chrome.close();
  }
});

describe("되풀이", () => {
  it("요청 1,000번과 연결 100번을 거듭해도 메모리가 늘지 않고, 알리기는 끊기지 않는다", async () => {
    const all = await listen();
    const used: Record<string, number>[] = [];
    for (let round = 0; round < 3; round++) {
      const failed: string[] = [];
      await often(1000, async (i) => {
        const step = STEPS[i % 4]!;
        const answer = await [
          () => nas.get(`/api/state?guide=${GUIDE}`),
          () => done(step),
          () => post("/api/here", { guide: GUIDE, step, at: new Date().toISOString() }),
          () => tool("now", {}),
          () => nas.get("/bundles/index.json"),
        ][i % 5]!();
        if (!answer || answer.status >= 300) failed.push(`${i}: ${answer?.status}`);
      });
      await often(100, async () => (await listen()).close());
      expect(failed).toEqual([]);
      await sleep(1500);
      used.push(await memory());
    }
    console.log("메모리 [MB]", JSON.stringify(used));
    for (const name of ["gate", "server", "db"])
      expect(used[2]![name]! - used[1]![name]!, name).toBeLessThan(4);
    const before = all.heard().length;
    await done(STEPS[3]!);
    await until("알리기", async () => all.heard().length > before);
    expect(all.open()).toBe(true);
    all.close();
  });

  it("큰 사진 여럿을 한꺼번에 올려도 서버가 죽지 않는다", async () => {
    // PNG의 꼴만 갖춘 15 MB. 크기는 서버가 받는 끝(16 MB) 바로 아래다
    const body = png(15 << 20);
    const sent = await Promise.all(
      Array.from({ length: 6 }, () => nas.get("/api/photo", SITE, { method: "POST", body })),
    );
    expect(sent.map((answer) => answer?.status)).toEqual(Array(6).fill(200));
    expect((await restarts("server")).trim()).toBe("0 false");
    console.log("사진 뒤 메모리 [MB]", JSON.stringify(await memory()));
  });
});

describe("꺼졌을 때", () => {
  it("DB가 꺼지면 지금 할 수 없다고 하고, 켜지면 이어진다", async () => {
    const before = await state();
    await nas.compose("stop", "db");
    const asked = Date.now();
    expect((await done(STEPS[1]!))?.status).toBe(503);
    expect(Date.now() - asked).toBeLessThan(6000);
    expect((await nas.get("/api/health"))?.status).toBe(503);
    await nas.compose("start", "db");
    await healthy();
    expect(await state()).toEqual(before);
  });

  it("서버를 새것으로 갈아 끼우는 동안 온 요청도 잃지 않는다", async () => {
    let going = true;
    const failed: unknown[] = [];
    const asking = (async () => {
      for (; going; await sleep(50)) {
        const answer = await nas.get(`/api/state?guide=${GUIDE}`);
        if (answer?.status !== 200) failed.push(answer?.status ?? null);
      }
    })();
    await nas.compose("up", "--detach", "--no-build", "--force-recreate", "--no-deps", "server");
    await healthy();
    going = false;
    await asking;
    expect(failed).toEqual([]);
  });

  it("전부 껐다 켜도 모두 남아 있다", async () => {
    const before = [await state(), await rows("site")];
    await nas.compose("down");
    await nas.compose("up", "--detach", "--no-build");
    nas.port = Number((await nas.compose("port", "gate", "8443")).trim().split(":").at(-1));
    await healthy();
    expect([await state(), await rows("site")]).toEqual(before);
  });
});

it("백업에서 되살리면 표마다 줄 수가 같다", async () => {
  const said = await nas.compose("exec", "-T", "backup", "sh", "/backup.sh", "now");
  const [name] = /site-[\d-]+\.dump/.exec(said)!;
  await nas.compose("exec", "-T", "db", "createdb", "-Usite", "again");
  await nas.compose("exec", "-T", "backup", "pg_restore", "-dagain", `/dumps/${name}`);
  const before = await rows("site");
  expect(await rows("again")).toBe(before);
  console.log(before.trim().replaceAll("\n", ", "));
});

/** 꼴을 갖춘 PNG. 가운데 조각은 되는대로 채운다 */
function png(size: number): Buffer {
  const chunk = (name: string, body: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(body.length);
    return Buffer.concat([length, Buffer.from(name), body, Buffer.alloc(4)]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(4000, 0);
  head.writeUInt32BE(3000, 4);
  return Buffer.concat([
    Buffer.from("\x89PNG\r\n\x1a\n", "latin1"),
    chunk("IHDR", head),
    chunk("IDAT", Buffer.alloc(size, 7)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
