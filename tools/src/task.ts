// 설계를 따라가는 일(follow.ts)을 윈도 작업 스케줄러에 건다: 로그인해 있는 동안 2분마다 창 없이 잠깐 돈다.
//
// 고치는 중인 코드가 돌지 않게, 개발 폴더가 아니라 홈 폴더에 따로 받은 것(~/site)을 부른다. 그래서 올린(push) 코드만 돈다.

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const HERE = resolve(import.meta.dirname, "../..");
const HOME = join(homedir(), "site");
const NAME = "horilab-site-follow";
const EVERY = 2;

const run = (command: string, args: string[], cwd = HOME) =>
  execFileSync(command, args, { cwd, stdio: ["ignore", "inherit", "inherit"] });

/** 올린 코드를 받아 맞추고 건다 */
export function install(): void {
  if (existsSync(HOME)) run("git", ["pull", "--ff-only", "--quiet"]);
  else {
    const from = execFileSync("git", ["remote", "get-url", "origin"], { cwd: HERE });
    run("git", ["clone", "--quiet", from.toString().trim(), HOME], homedir());
  }
  powershell("corepack pnpm install --frozen-lockfile --reporter=silent");
  run("cargo", ["build", "--quiet", "--bin", "site"]);
  // conhost가 보이지 않는 콘솔을 만들어, 딸린 프로그램들도 창을 띄우지 않는다
  const script = join(HOME, "tools", "src", "follow.ts");
  powershell(`
    $do = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument '--headless "${process.execPath}" "${script}"' -WorkingDirectory '${HOME}'
    $when = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes ${EVERY})
    $how = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan)
    $who = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
    Register-ScheduledTask -TaskName '${NAME}' -Description '설계가 바뀌면 조립 가이드를 새로 만들어 올린다 (horilab/site)' -Action $do -Trigger $when -Settings $how -Principal $who -Force | Out-Null`);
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
