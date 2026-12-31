// 저장 서버를 NAS에서 도는 실행 파일로 만들고 이미지로 굽는다. NAS는 받은 실행 파일로 똑같이 굽는다 (nas/server/Dockerfile).
//
//     node tools/src/server.ts      nas/server/site를 만든다
//
// 윈도와 맥에서 리눅스용을 만들려면 cargo-zigbuild와 zig가 든다. horibot의 가상환경에 있는 것을 쓰고, 다른 자리에 있으면
// 환경 변수 ZIGBUILD(cargo-zigbuild의 자리)와 CARGO_ZIGBUILD_ZIG_PATH(zig의 자리)에 적는다.

import { execFileSync } from "node:child_process";
import { copyFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { docker } from "./nas.ts";

const ROOT = resolve(import.meta.dirname, "../..");
const HOME = join(ROOT, "nas/server");
const TARGET = "x86_64-unknown-linux-musl";
const TOOLS = resolve(ROOT, "../horibot/.venv");
const WINDOWS = process.platform === "win32";

export function build(): void {
  const zigbuild = join(TOOLS, WINDOWS ? "Scripts/cargo-zigbuild.exe" : "bin/cargo-zigbuild");
  const zig = join(TOOLS, "Lib/site-packages/ziglang/zig.exe");
  execFileSync(
    process.env.ZIGBUILD ?? zigbuild,
    ["zigbuild", "--quiet", "--release", "--bin=site", `--target=${TARGET}`, "--jobs=8"],
    {
      cwd: ROOT,
      stdio: "inherit",
      env: { ...(WINDOWS && { CARGO_ZIGBUILD_ZIG_PATH: zig }), ...process.env },
    },
  );
  copyFileSync(join(ROOT, "target", TARGET, "release/site"), join(HOME, "site"));
}

/** 이미지로 굽고 이름을 준다 */
export async function image(name: string): Promise<string> {
  await docker("build", "--quiet", "--tag", name, HOME);
  return name;
}

if (import.meta.main) build();
