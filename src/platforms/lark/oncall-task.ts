// On-call as a task of the Windows Task Scheduler, where a Mac has a login item. It belongs to the user, runs only while they
// are signed in and needs no administrator. A Windows service would not do: it runs outside the user's session, where neither
// their logins nor their sessions are in reach.
//
// The task starts shikigami-service.exe (windows/service), which has no window and starts the receiver again whenever it ends.
// Every five minutes the task looks whether that one is still there.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { userInfo } from "node:os";
import { dirname, join } from "node:path";

const system = (name: string) => join(process.env.SystemRoot || "C:\\Windows", "System32", name);
export const schtasks = system("schtasks.exe");
const run = (bin: string, ...args: string[]) => spawnSync(bin, args, { encoding: "utf8", timeout: 30_000, windowsHide: true });

/** Tasks of all users are in one list. */
export const taskName = (user = userInfo().username): string => "Shikigami on-call (" + user.replace(/[\\/:*?"<>|]/g, "_") + ")";

/** What the service reads: the program, and where it finds its state and the user's tools. */
export interface ServiceRecord { program: string; home: string; path: string }
const recordAt = (home: string) => join(home, "service.json");
/** home: the folder of on-call. */
export function serviceRecord(home: string): ServiceRecord | null {
  try { const x = JSON.parse(readFileSync(recordAt(home), "utf8")); return typeof x?.program === "string" ? x : null; } catch { return null; }
}
const real = (path: string) => { try { return realpathSync.native(path).toLowerCase(); } catch { return path.toLowerCase(); } };
/** Does the service run this program? */
export const runsThis = (r: ServiceRecord, bin = process.execPath): boolean => real(r.program) === real(bin);

const esc = (x: string) => x.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
/** user: the security identifier. atLogon: also right when the user signs in, not only at the next look. */
export function taskXml(user: string, service: string, record: string, dir: string, atLogon: boolean): string {
  return '<?xml version="1.0" encoding="UTF-16"?><Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">' +
    "<RegistrationInfo><Description>Shikigami on-call</Description></RegistrationInfo><Triggers>" +
    (atLogon ? "<LogonTrigger><UserId>" + esc(user) + "</UserId></LogonTrigger>" : "") +
    "<TimeTrigger><StartBoundary>2026-01-01T00:00:00</StartBoundary><Repetition><Interval>PT5M</Interval></Repetition></TimeTrigger></Triggers>" +
    '<Principals><Principal id="Author"><UserId>' + esc(user) + "</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>" +
    // By default a task ends after three days, and does not start or go on on battery.
    "<Settings><MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy><DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries><StopIfGoingOnBatteries>false</StopIfGoingOnBatteries><StartWhenAvailable>true</StartWhenAvailable><ExecutionTimeLimit>PT0S</ExecutionTimeLimit></Settings>" +
    '<Actions Context="Author"><Exec><Command>' + esc(service) + "</Command><Arguments>" + esc('"' + record + '"') + "</Arguments><WorkingDirectory>" + esc(dir) + "</WorkingDirectory></Exec></Actions></Task>";
}
/** The user's identifier: names of accounts from Microsoft or a company are not always found by name. */
function sid(): string {
  const found = /"(S-1-[\d-]+)"/.exec(run(system("whoami.exe"), "/user", "/fo", "csv", "/nh").stdout ?? "")?.[1];
  if (!found) throw Error("Could not read the Windows account");
  return found;
}

export const startTask = (): boolean => run(schtasks, "/Run", "/TN", taskName()).status === 0;
/** Off, the look every five minutes does not start it again. */
export const taskOn = (on: boolean): void => { run(schtasks, "/Change", "/TN", taskName(), on ? "/ENABLE" : "/DISABLE"); };
/** Ends the service, not the receiver, which goes when its generation is over. */
export const endTask = (): void => { taskOn(false); run(schtasks, "/End", "/TN", taskName()); };
export function removeTask(home: string): boolean {
  run(schtasks, "/Delete", "/TN", taskName(), "/F");
  if (run(schtasks, "/Query", "/TN", taskName()).status === 0) return false;
  rmSync(recordAt(home), { force: true });
  return true;
}
/** Registers the task and starts it. dir: where the receiver stands. */
export function installTask(home: string, dir: string, program = process.execPath): void {
  const service = join(dirname(program), "shikigami-service.exe");
  if (!existsSync(service)) throw Error("Missing " + service + ". Install Shikigami again");
  mkdirSync(home, { recursive: true });
  writeFileSync(recordAt(home), JSON.stringify({ program, home: dirname(home), path: process.env.PATH ?? "" } satisfies ServiceRecord));
  const user = sid(), file = join(home, "task.xml");
  let made: ReturnType<typeof run> | undefined;
  try {
    // Some computers let only administrators start something at sign-in. Then it comes with the next look.
    for (const atLogon of [true, false]) {
      writeFileSync(file, String.fromCharCode(0xfeff) + taskXml(user, service, recordAt(home), dir, atLogon), "utf16le");
      made = run(schtasks, "/Create", "/TN", taskName(), "/XML", file, "/F");
      if (made.status === 0) break;
    }
  } finally { rmSync(file, { force: true }); }
  if (made?.status !== 0) { rmSync(recordAt(home), { force: true }); throw Error("Windows refused the scheduled task: " + ((made?.stderr || made?.stdout) ?? "").trim()); }
  if (!startTask()) throw Error("The scheduled task was made but did not start");
}
