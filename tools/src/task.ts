// 설계를 따라가는 일(follow.ts)을 윈도 작업 스케줄러에 건다: 로그인해 있는 동안 2분마다 창 없이 잠깐 돈다.
//
// 고치는 중인 코드가 돌지 않게, 개발 폴더가 아니라 홈 폴더에 따로 받은 것(~/site)을 부른다. 그래서 올린(push) 코드만 돌고, 새
// 코드가 올라오면 스스로 받아 맞춘다.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

import { due, git, OWN } from "./map/repos.ts";

const HERE = resolve(import.meta.dirname, "../..");
const HOME = join(homedir(), "site");
/** 마지막으로 맞춘 커밋 */
const MATCHED = join(OWN, "site.matched");
const NAME = "horilab-site-follow";
const EVERY = 2;

const run = (command: string, args: string[], cwd = HOME) =>
  execFileSync(command, args, { cwd, stdio: ["ignore", "inherit", "inherit"] });

/** 올라온 코드를 받고 꾸러미와 `site` 명령을 거기에 맞춘다. 도중에 막히면 적지 않으므로 다음에 다시 맞춘다 */
async function match(): Promise<void> {
  run("git", ["pull", "--ff-only", "--quiet"]);
  powershell("corepack pnpm install --frozen-lockfile --reporter=silent");
  run("cargo", ["build", "--quiet", "--bin", "site"]);
  writeFileSync(MATCHED, await git(HOME, "rev-parse", "HEAD"));
}

/** 새 코드가 올라왔으면 받아 맞춘다. 그랬으면 true이고, 이번에는 끝내야 한다: 다음에 새 코드로 돈다 */
export async function update(): Promise<boolean> {
  if (HERE !== HOME || !due("site")) return false;
  await git(HOME, "fetch", "--quiet", "origin", "main");
  const matched = existsSync(MATCHED) ? readFileSync(MATCHED, "utf8") : "";
  if (matched === (await git(HOME, "rev-parse", "FETCH_HEAD"))) return false;
  await match();
  return true;
}

/** 올린 코드를 받아 맞추고 건다 */
export async function install(): Promise<void> {
  if (!existsSync(HOME)) {
    const from = execFileSync("git", ["remote", "get-url", "origin"], { cwd: HERE });
    run("git", ["clone", "--quiet", from.toString().trim(), HOME], homedir());
  }
  await match();
  // conhost가 보이지 않는 콘솔을 만들어, 딸린 프로그램들도 창을 띄우지 않는다
  const script = join(HOME, "tools", "src", "follow.ts");
  powershell(`
    $do = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument '--headless "${process.execPath}" "${script}"' -WorkingDirectory '${HOME}'
    $when = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes ${EVERY})
    $how = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan)
    $who = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
    Register-ScheduledTask -TaskName '${NAME}' -Description '설계나 코드가 바뀌면 조립 가이드와 전체 지도를 새로 만들어 올린다 (horilab/site)' -Action $do -Trigger $when -Settings $how -Principal $who -Force | Out-Null`);
  console.log(
    `${EVERY}분마다 본다 (작업 스케줄러 ${NAME}). 하는 일은 %LOCALAPPDATA%\\horilab\\site-follow.log`,
  );
}

export function remove(): void {
  powershell(`Unregister-ScheduledTask -TaskName '${NAME}' -Confirm:$false`);
}

function powershell(text: string): void {
  const script = `$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'; ${text}`;
  const encoded = Buffer.from(script, "utf16le").toString("base64");
  const args = ["-NoProfile", "-NonInteractive", "-EncodedCommand", encoded];
  run("powershell", args, existsSync(HOME) ? HOME : homedir());
}
