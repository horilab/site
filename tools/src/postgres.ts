// 시험에 쓰는 PostgreSQL. Docker에 하나를 띄워 두고, 쓰는 곳마다 빈 데이터베이스를 새로 만든다. 서버의 시험(Rust,
// server/tests/site/database.rs)도 같은 컨테이너를 쓴다. 30분 동안 아무도 쓰지 않으면 스스로 끝나므로 남지 않는다.

import { execFileSync } from "node:child_process";

const NAME = "site-test-db";
const IMAGE = "postgres:18.7-alpine";
/** 쓸 때마다 이 파일의 시각을 고친다. 처음 띄운 때부터 세면 이어 쓰는 시험의 도중에 끝난다 */
const USED = "/tmp/used";
const SERVE = [
  `touch ${USED}`,
  "docker-entrypoint.sh postgres -cfsync=off -cmax_connections=400 &",
  `while [ $(($(date +%s) - $(stat -c %Y ${USED}))) -lt 1800 ]; do sleep 5; done`,
].join("\n");
/** 띄우는 법. 자료는 메모리에만 두고, 디스크에 다 적기를 기다리지 않는다 */
const RUN = [
  "run",
  "--detach",
  "--rm",
  `--name=${NAME}`,
  "--publish=127.0.0.1::5432",
  "--tmpfs=/var/lib/postgresql",
  "--env=POSTGRES_HOST_AUTH_METHOD=trust",
  IMAGE,
  "sh",
  "-c",
  SERVE,
];

const docker = (args: string[], input?: string) =>
  execFileSync("docker", args, { encoding: "utf8", input, stdio: ["pipe", "pipe", "pipe"] });

/** 빈 데이터베이스를 새로 만들고 주소를 준다 */
export async function freshDatabase(name: string): Promise<string> {
  const port = await up();
  psql("postgres", `CREATE DATABASE "${name}"`);
  return `postgres://postgres@127.0.0.1:${port}/${name}`;
}

/** SQL을 돌린다. 하나라도 틀리면 멈춘다 */
export const psql = (database: string, sql: string) =>
  docker(
    ["exec", "-i", NAME, "psql", "-qAt", "-vON_ERROR_STOP=1", "-Upostgres", `-d${database}`],
    sql,
  );

/** 떠 있지 않으면 띄운다. 듣는 문의 번호를 준다 */
async function up(): Promise<string> {
  try {
    docker(["port", NAME]);
  } catch {
    try {
      docker(RUN);
    } catch (error) {
      // 다른 시험이 그 사이에 띄웠으면 그것을 쓴다
      if (!String(error).includes("already in use")) throw error;
    }
  }
  for (let tries = 0; ; tries++) {
    try {
      // 처음 뜰 때 잠깐 섰다 다시 뜨므로, 밖에서 붙는 문으로 묻는다
      const ready = `touch ${USED} && psql -h127.0.0.1 -Upostgres -c 'SELECT 1'`;
      docker(["exec", NAME, "sh", "-c", ready]);
      const [, port] = /:(\d+)/.exec(docker(["port", NAME, "5432/tcp"])) ?? [];
      if (port) return port;
    } catch (error) {
      if (tries >= 60) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}
