// SQL을 진짜 표에 물어본 답(server/.sqlx)을 다시 뽑는다. 서버를 빌드할 때 이것으로 SQL과 타입을 견준다
//
//     corepack pnpm queries      server/migrations나 server/src/store.rs의 SQL을 고친 뒤 (Docker가 떠 있어야 한다)

import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, utimesSync } from "node:fs";
import { join, resolve } from "node:path";

import { freshDatabase, psql } from "./postgres.ts";

const SERVER = resolve(import.meta.dirname, "../../server");
const KEPT = join(SERVER, ".sqlx");
const FRESH = join(SERVER, "../build/sqlx");
const MIGRATIONS = join(SERVER, "migrations");

const name = `queries-${Date.now()}`;
const url = await freshDatabase(name);
for (const file of readdirSync(MIGRATIONS).sort())
  psql(name, readFileSync(join(MIGRATIONS, file), "utf8"));

// 옆에 다 뽑은 뒤 바꿔 끼운다: 도중에 틀리면 앞의 것이 남고, 안 쓰는 답은 없어진다
rmSync(FRESH, { recursive: true, force: true });
mkdirSync(FRESH, { recursive: true });
const now = new Date();
utimesSync(join(SERVER, "src/store.rs"), now, now);
execFileSync("cargo", ["check", "-q", "-p", "site-server", "--lib"], {
  cwd: SERVER,
  env: { ...process.env, DATABASE_URL: url, SQLX_OFFLINE_DIR: FRESH },
  stdio: "inherit",
});
rmSync(KEPT, { recursive: true, force: true });
renameSync(FRESH, KEPT);
console.log(`SQL ${readdirSync(KEPT).length}개의 답을 ${KEPT}에 두었다`);
