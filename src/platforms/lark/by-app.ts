// On-call beside the Mac app runs in the background. The login item, which stays as it is, has the app's own program start
// it (app/oncall.go). macOS then counts what on-call and its helpers read as the app's: one yes lasts, while the command by
// itself is another program to macOS after every update, and nobody is there to answer the question again.
// Without the app on-call stays in its tab of Rex.
import { spawnSync } from "node:child_process";
import { appendFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { working } from "../../auto-update.ts";
import { appPath } from "../../mac-app.ts";
import { starter } from "../../own-process.ts";

const AGAIN = 60 * 60_000, SETTLED = 60_000, PATIENCE = 2 * 60 * 60_000;
/** Set for on-call that the app started. */
export const BY = "SHIKIGAMI_STARTED_BY";
type Notes = { get<T>(key: string): T | null | undefined; set(key: string, value: unknown): void };

const stamp = (file: string) => { const s = statSync(file, { throwIfNoEntry: false }); return s ? s.ino + " " + s.mtimeMs : ""; };
let read: { of: string; can: boolean } | undefined;
/** The program of the app, where the app is new enough to start on-call. */
export function launcher(app = appPath()): string | null {
  if (process.platform !== "darwin" || app === undefined) return null;
  const plist = join(app, "Contents", "Info.plist"), of = plist + " " + stamp(plist);
  if (read?.of !== of) read = { of, can: spawnSync("/usr/bin/plutil", ["-extract", "ShikigamiStartsOnCall", "raw", "-o", "-", plist], { encoding: "utf8", timeout: 10_000 }).stdout?.trim() === "true" };
  return read.can ? join(app, "Contents", "MacOS", "Shikigami") : null;
}

const real = { now: Date.now as () => number, launcher: () => launcher(), stamp, busy: () => working() };
export type AppDeps = typeof real;

/** The app's program, unless on-call did not come up with it within the last hour. */
export const usableApp = (desk: Notes, d: AppDeps = real): string | null => (d.now() - (desk.get<number>("appFailed") ?? 0) < AGAIN ? null : d.launcher());

/** Starts on-call through the app. Null when that is not possible here. */
export async function startByApp(desk: Notes, bin: string, log: string, env: NodeJS.ProcessEnv = process.env): Promise<{ ended: () => number | undefined } | null> {
  const start = await starter();
  if (start === null) return null;
  const { XPC_SERVICE_NAME: _, ...rest } = env;
  desk.set("appStamp", stamp(bin));
  // Apart: an update of the command starts the login item again, and that must not cut off a reply.
  try {
    appendFileSync(log, "", { mode: 0o600 }); // it is opened, not made
    return start(bin, ["-oncall"], { ...rest, [BY]: "app" }, "/dev/null", log, true);
  } catch { return null; }
}

/** Asked on every round of the login item: whether on-call should end now, to start again through the app or through its new
 * version. macOS checks a running program against its file, which an update replaces. It waits until no reply is being written or sent. */
export function watchApp(desk: Notes, d: AppDeps = real): () => boolean {
  let since = 0, was = "";
  return () => {
    const bin = usableApp(desk, d), byApp = desk.get("by") === "app", now = d.now();
    // The app that started it: gone counts as changed too.
    const is = byApp ? d.launcher() ?? "" : bin ?? "", mark = is === "" ? "" : is + " " + d.stamp(is);
    const wanted = byApp ? (is === "" ? "" : d.stamp(is)) !== desk.get("appStamp") : bin !== null;
    if (!wanted) { since = 0; return false; }
    if (since === 0 || mark !== was) { since = now; was = mark; return false; }
    return now - since >= SETTLED && (!d.busy() || now - since >= PATIENCE);
  };
}
