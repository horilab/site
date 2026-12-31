// NAS에서 도는 짜임(nas/)을 이 PC에 그대로 띄운다. compose.yaml, 정문 설정, 백업은 NAS에 올라가는 그 파일이다. 여기서
// 바꾸는 것은 .env의 값(이름은 home.test, 폴더는 임시 폴더)과, 문을 이 PC에만 여는 것뿐이다.

import { execFile } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import type { IncomingHttpHeaders } from "node:http";
import { request, type RequestOptions } from "node:https";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";

const NAS = resolve(import.meta.dirname, "../../nas");
export const DOMAIN = "home.test";
export const SITE = `site.${DOMAIN}`;
const FOLDERS = ["web", "bundles", "stills", "photos", "db"] as const;

export interface Opening {
  /** 띄울 것. 없으면 전부 */
  services?: string[];
  /** compose.yaml에 덮어쓸 것 (services의 칸) */
  instead?: Record<string, object>;
  /** 저장 서버의 이미지. 띄우지 않으면 없어도 된다 */
  image?: string;
}

export interface Answer {
  status: number;
  headers: IncomingHttpHeaders;
  body: Buffer;
}

export class Nas {
  /** 정문이 이 PC에서 듣는 문 */
  port = 0;
  /** 공유 폴더 자리 */
  readonly share: string;
  readonly certs: string;
  readonly #folder: string;
  readonly #project = `site-try-${process.pid}-${Date.now() % 100_000}`;

  private constructor() {
    this.#folder = mkdtempSync(join(tmpdir(), "site-nas-"));
    this.share = join(this.#folder, "share");
    this.certs = join(this.#folder, "certs");
    for (const name of FOLDERS) mkdirSync(join(this.share, name), { recursive: true });
    mkdirSync(this.certs);
  }

  /** 폴더를 채운 뒤 띄운다 */
  static async open(
    fill: (share: string) => void,
    { services = [], instead = {}, image = "scratch" }: Opening = {},
  ): Promise<Nas> {
    const nas = new Nas();
    try {
      fill(nas.share);
      const values = {
        ...{ HOME_DOMAIN: DOMAIN, HOME_PC: "home-pc", GATE_PORT: "8443", SHARE_USER: "1027:100" },
        ...{ SHARE: slashed(nas.share), CERT_DIR: slashed(nas.certs), DB_PASSWORD: "try" },
      };
      writeFileSync(
        join(nas.#folder, ".env"),
        Object.entries(values)
          .map(([name, value]) => `${name}=${value}\n`)
          .join(""),
      );
      const { gate, server, ...others } = instead;
      // JSON은 YAML이기도 하다. !override는 앞의 문을 지우고 이것만 연다
      const over = JSON.stringify({
        services: {
          gate: { environment: { CERT_CHECK: "1" }, ports: "PORTS", ...gate },
          server: { image, ...server },
          ...others,
        },
      }).replace('"PORTS"', '!override ["127.0.0.1:0:8443"]');
      writeFileSync(join(nas.#folder, "over.yaml"), over);
      await nas.certify();
      await nas.compose("up", "--detach", "--no-build", "--quiet-pull", ...services);
      const said = await nas.compose("port", "gate", "8443");
      nas.port = Number(said.trim().split(":").at(-1));
      await until("정문이 뜨기", async () => (await nas.get("/")) !== null);
    } catch (error) {
      await nas.close();
      throw error;
    }
    return nas;
  }

  compose(...args: string[]): Promise<string> {
    const files = [join(NAS, "compose.yaml"), join(this.#folder, "over.yaml")];
    return docker(
      "compose",
      ...["--project-name", this.#project, "--env-file", join(this.#folder, ".env")],
      ...files.flatMap((file) => ["--file", file]),
      ...args,
    );
  }

  /** 정문에 묻는다. 정문이 끊으면 null */
  get(path: string, host = SITE, more: RequestOptions & { body?: string | Buffer } = {}) {
    const { body, ...options } = more;
    return new Promise<Answer | null>((done) => {
      const asked = request(
        {
          ...{ host: "127.0.0.1", port: this.port, servername: host, path, agent: false },
          ...{ rejectUnauthorized: false, ...options },
          headers: { Host: `${host}:${this.port}`, ...options.headers },
        },
        (answer) => {
          const parts: Buffer[] = [];
          answer.on("data", (part: Buffer) => parts.push(part));
          answer.on("error", () => done(null));
          answer.on("end", () =>
            done({
              status: answer.statusCode!,
              headers: answer.headers,
              body: Buffer.concat(parts),
            }),
          );
        },
      );
      asked.on("error", () => done(null));
      asked.end(body);
    });
  }

  /** 새 인증서를 만들어, NAS가 갱신할 때처럼 옆에 다 쓴 뒤 이름을 바꿔 끼운다 */
  async certify(): Promise<void> {
    const made = `/data/caddy/certificates/local/wildcard_.${DOMAIN}/wildcard_.${DOMAIN}`;
    const fresh = join(this.certs, "home.pem.new");
    const pem = await docker(
      ...["run", "--rm", "--network=none", "--entrypoint=sh", await this.#caddy(), "-c"],
      `printf '*.${DOMAIN} {\\n tls internal\\n}\\n' > /tmp/Caddyfile
       caddy start --config /tmp/Caddyfile >/dev/null 2>&1
       until [ -s ${made}.key ]; do sleep 0.1; done
       cat ${made}.key ${made}.crt`,
    );
    writeFileSync(fresh, pem);
    copyFileSync(fresh, join(this.certs, "home.pem"));
    rmSync(fresh);
  }

  async #caddy(): Promise<string> {
    const { services } = JSON.parse(await this.compose("config", "--format", "json")) as {
      services: { gate: { image: string } };
    };
    return services.gate.image;
  }

  async close(): Promise<void> {
    await this.compose("down", "--volumes", "--timeout", "2").catch(() => undefined);
    rmSync(this.#folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

const slashed = (path: string) => path.replaceAll("\\", "/");

export async function docker(...args: string[]): Promise<string> {
  const { stdout } = await promisify(execFile)("docker", args, { maxBuffer: 64 << 20 });
  return stdout;
}

/** 참이 될 때까지 기다린다 */
export async function until(what: string, is: () => Promise<boolean>, patience = 30_000) {
  for (const end = Date.now() + patience; Date.now() < end; await sleep(100)) {
    if (await is().catch(() => false)) return;
  }
  throw new Error(`${what}를 기다렸지만 되지 않았다`);
}
