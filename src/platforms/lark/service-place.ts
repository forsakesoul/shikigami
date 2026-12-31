// The folder on-call works in. macOS asks before a program may read Documents, Desktop or Downloads, and takes the command for
// another program after every update. A service that stands there has it ask each time, and nobody may be there to answer. So
// on-call stands in the home folder instead and remembers the project, where the sessions it opens still start.
import { spawnSync } from "node:child_process";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { spawnDetached } from "../../detach.ts";
import { asksFirst } from "../../sessions/history.ts";
import { serviceLabel } from "./oncall-bar.ts";

type Notes = { set(key: string, value: unknown): void };
const mac = process.platform === "darwin";
/** The project on-call was set up in, where it does not stand there itself. */
export const SET_UP_IN = "set-up-in";

/** For a service that is being set up in this folder: where it stands. */
export function standsIn(desk: Notes, dir: string, home = homedir(), here = mac): string {
  const asks = asksFirst(dir, home, here);
  desk.set(SET_UP_IN, asks ? dir : null);
  return asks ? home : dir;
}

const WORKS = /(<key>WorkingDirectory<\/key>\s*<string>)([^<]*)(?=<\/string>)/;
/** Takes a login item from before out of such a folder. True when it was changed; macOS then still has to load it again. */
export function moveOut(desk: Notes, plist: string, home = homedir(), here = mac): boolean {
  const text = readFileSync(plist, "utf8"), said = WORKS.exec(text)?.[2];
  if (said === undefined || !text.includes("Shikigami oncall")) return false;
  const dir = said.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
  if (!asksFirst(dir, home, here)) return false;
  desk.set(SET_UP_IN, dir);
  const next = plist + ".next", to = home.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  writeFileSync(next, text.replace(WORKS, (_, key: string) => key + to), { mode: 0o600 });
  renameSync(next, plist);
  return true;
}

/** Has macOS read the login item again: a restart alone keeps the folder it was loaded with, and the command looks for its
 * settings there before any line of ours runs. In a process of its own, as ending the service may end the update that asked for it. */
export function loadAgain(plist: string): void {
  const domain = "gui/" + process.getuid!(), job = domain + "/" + serviceLabel;
  if (spawnSync("/bin/launchctl", ["print", job], { stdio: "ignore", timeout: 60_000 }).status !== 0) return; // not loaded: it is off
  const script = '/bin/launchctl bootout "$1"; n=0; while [ -f "$3" ] && [ $n -lt 60 ]; do /bin/launchctl bootstrap "$2" "$3" && exit; n=$((n+1)); sleep 0.5; done';
  spawnDetached("/bin/sh", ["-c", script, "sh", job, domain, plist], { cwd: homedir(), stdio: "ignore" }).unref();
}
