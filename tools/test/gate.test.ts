// 정문(nas/caddy)을 NAS에서 도는 그대로 띄워 본다. 뒤의 저장 서버와 집 PC의 CVAT는 받은 것을 되말하는 것으로 갈음한다.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { connect } from "node:tls";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { DOMAIN, Nas, SITE, until } from "../src/nas.ts";

/** 받은 요청을 되말하는 것 */
const echo = (port: number, alias?: string) => ({
  image: "caddy:2.11.9-alpine",
  command: [
    ...["caddy", "respond", "--listen", `:${port}`],
    "{http.request.method} {http.request.hostport} {http.request.uri.path} {http.request.header.X-Forwarded-Host} {http.request.header.X-Forwarded-Proto}",
  ],
  networks: { front: alias ? { aliases: [alias] } : {} },
});

let nas: Nas;
beforeAll(async () => {
  nas = await Nas.open(
    (share) => {
      const write = (path: string, text: string) => {
        mkdirSync(join(share, path, ".."), { recursive: true });
        writeFileSync(join(share, path), text);
      };
      write("web/index.html", "화면");
      write("web/favicon.svg", "그림");
      write("web/assets/index-abc.js", "글".repeat(1000));
      write("web/assets/index-abc.js.br", "눌러 둔 것");
      write("bundles/index.json", "{}");
      write("bundles/boxarm/boxes/0123/guide.json", "{}");
    },
    {
      services: ["gate", "server", "cvat"],
      instead: { server: { ...echo(8000), user: "0:0" }, cvat: echo(8080, "home-pc") },
    },
  );
  await until("뒤의 것이 뜨기", async () => (await nas.get("/api/state"))?.status === 200);
}, 120_000);
afterAll(() => nas?.close());

const get = async (path: string, host?: string, headers?: Record<string, string>) => {
  const answer = await nas.get(path, host, { headers });
  return { ...answer!, text: answer!.body.toString() };
};
const KEPT = "public, max-age=31536000, immutable";

/** 이 이름으로 인사했을 때 보이는 인증서의 지문. 인사에서 끊기면 null */
const certificate = (servername: string) =>
  new Promise<string | null>((done) => {
    const socket = connect({
      ...{ host: "127.0.0.1", port: nas.port, servername, rejectUnauthorized: false },
    });
    socket.on("secureConnect", () => {
      done(socket.getPeerCertificate().fingerprint256);
      socket.end();
    });
    socket.on("error", () => done(null));
  });

describe("site", () => {
  it("이름에 지문이 든 파일은 다시 묻지 않게, 나머지는 늘 묻게 낸다", async () => {
    for (const path of ["/assets/index-abc.js", "/bundles/boxarm/boxes/0123/guide.json"])
      expect((await get(path)).headers["cache-control"], path).toBe(KEPT);
    for (const path of ["/", "/favicon.svg", "/bundles/index.json"])
      expect((await get(path)).headers["cache-control"], path).toBe("no-cache");
  });

  it("없는 주소는 화면이 가르고, 없는 파일은 없다고 한다 (오래 기억하지 않게)", async () => {
    for (const path of ["/", "/boxarm/boxes/lid", "/map"])
      expect((await get(path)).text, path).toBe("화면");
    for (const path of ["/assets/none.js", "/bundles/boxarm/none/guide.json"]) {
      const { status, headers } = await get(path);
      expect(status, path).toBe(404);
      expect(headers["cache-control"], path).toBeUndefined();
    }
    // 폴더 밖으로 나가지 못한다
    expect((await get("/assets/../../../etc/caddy/Caddyfile")).text).toBe("화면");
  });

  it("미리 눌러 둔 것이 있으면 그것을 낸다", async () => {
    const pressed = await get("/assets/index-abc.js", SITE, { "Accept-Encoding": "br, gzip" });
    expect(pressed.headers["content-encoding"]).toBe("br");
    expect(pressed.text).toBe("눌러 둔 것");
    expect((await get("/assets/index-abc.js")).headers["content-encoding"]).toBeUndefined();
  });

  it("바깥 주소를 부르지 못하고 다른 화면 속에 끼워지지 않는다", async () => {
    const { headers } = await get("/");
    expect(headers["content-security-policy"]).toContain("default-src 'self'");
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  });

  it("화면의 문과 Claude의 문만, 부른 주소 그대로 저장 서버로 넘긴다", async () => {
    const said = (path: string) => `GET ${SITE}:${nas.port} ${path} ${SITE}:${nas.port} https`;
    expect((await get("/api/photo/3")).text).toBe(said("/api/photo/3"));
    expect((await get("/mcp")).text).toBe(said("/mcp"));
    expect((await get("/mcp/more")).text).toBe("화면");
  });

  it("저장 서버가 잠깐 없으면 기다렸다 넘긴다", async () => {
    await nas.compose("stop", "--timeout", "0", "server");
    const waiting = get("/api/state");
    await nas.compose("start", "server");
    expect((await waiting).status).toBe(200);
  });
});

describe("이름", () => {
  it("CVAT에는 localhost로 부른 것처럼 넘기고, 원래 이름을 따로 알린다", async () => {
    const host = `cvat.${DOMAIN}`;
    const { text } = await get("/api/server/about", host);
    expect(text).toBe(`GET localhost /api/server/about ${host}:${nas.port} https`);
  });

  it("모르는 이름은 답 없이 끊고, 남의 이름에는 인증서도 내지 않는다", async () => {
    expect(await nas.get("/", `none.${DOMAIN}`)).toBeNull();
    expect(await certificate("site.example.com")).toBeNull();
    expect(await certificate("")).toBeNull();
  });
});

it("갱신된 인증서가 저절로 바뀌고, 다시 띄우지 않는다", async () => {
  const before = await certificate(SITE);
  expect(before).not.toBeNull();
  await nas.certify();
  await until("새 인증서", async () => {
    const now = await certificate(SITE);
    return now !== null && now !== before;
  });
  expect(await nas.compose("ps", "--format", "{{.RunningFor}} {{.Status}}", "gate")).not.toContain(
    "Restarting",
  );
});
