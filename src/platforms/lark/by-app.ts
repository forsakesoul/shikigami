// On-call beside the Mac app runs in the background. The login item, which stays as it is, has the app's own program start
// it (app/oncall.go). macOS then counts what on-call and its helpers read as the app's: one yes lasts, while the command by
// itself is another program to macOS after every update, and nobody is there to answer the question again.
// Without the app on-call stays in its tab of Rex.
import { spawnSync } from "node:child_process";
import { appendFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { working } from "../../auto-update.ts";
import { localeOf, type Locale } from "../../i18n.ts";
import { appPath } from "../../mac-app.ts";
import { starter } from "../../own-process.ts";
import { present } from "../../presence.ts";
import { clear, tell } from "./notify.ts";
import type { Desk } from "./oncall.ts";

const AGAIN = 60 * 60_000, SETTLED = 60_000, PATIENCE = 2 * 60 * 60_000;
/** Looks of the login item, five seconds apart, that on-call may stand still: some four minutes. Looks and not the time, for a Mac that slept. */
const LOOKS = 48;
/** How long the app is left alone after the first, the second and every later time that on-call stood still with it. */
const WAITS = [AGAIN, 6 * AGAIN, 24 * AGAIN];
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

let seen: { at: number; there: boolean } | undefined;
/** Somebody is at this Mac. Looked up twice a minute at most. */
function there(now = Date.now()): boolean {
  if (seen && now >= seen.at && now - seen.at < 30_000) return seen.there;
  const look = (...args: string[]) => { const r = spawnSync("/usr/sbin/ioreg", args, { encoding: "utf8", timeout: 5_000, maxBuffer: 1 << 26 }); return r.status === 0 ? r.stdout : null; };
  seen = { at: now, there: present(look("-c", "IOHIDSystem", "-r", "-d", "1"), look("-n", "Root", "-d", "1", "-a"), process.getuid?.()) };
  return seen.there;
}
const real = { now: Date.now as () => number, launcher: () => launcher(), stamp, busy: () => working(), there: () => there() };
export type AppDeps = typeof real;

/** On-call stood still with the app: when, 0 once the user wants another try, and how many times. */
export type Held = { at: number; n: number };
/** On-call has worked with the app here, so macOS has its answers. */
export const worksByApp = (desk: Notes): boolean => desk.get<boolean>("appWorks") ?? (desk.get("by") === "app" && !!desk.get("round"));
/** For the one who looks after on-call, while it runs. */
export function noteByApp(desk: Notes): void { if (desk.get("by") === "app" && desk.get("round") && desk.get("appWorks") !== true) desk.set("appWorks", true); }
/** The app's program, unless on-call did not come up or stood still with it a while ago. Until it has worked once, macOS may
 * ask something, so on-call changes over only while somebody is there to answer. */
export function usableApp(desk: Notes, d: AppDeps = real): string | null {
  const held = desk.get<Held>("appStuck");
  if (held && d.now() - held.at < WAITS[Math.min(held.n, WAITS.length) - 1]!) return null;
  if (d.now() - (desk.get<number>("appFailed") ?? 0) < AGAIN) return null;
  const app = d.launcher();
  return app === null || worksByApp(desk) || d.there() ? app : null;
}

/** Starts on-call through the app. Null when that is not possible here. */
export async function startByApp(desk: Notes, bin: string, log: string, env: NodeJS.ProcessEnv = process.env): Promise<{ ended: () => number | undefined; stop: () => void } | null> {
  const start = await starter();
  if (start === null) return null;
  const { XPC_SERVICE_NAME: _, ...rest } = env;
  desk.set("appStamp", stamp(bin));
  desk.set("by", "app");
  desk.set("round", null); // on-call notes the end of its first round
  // Apart: an update of the command starts the login item again, and that must not cut off a reply.
  try {
    appendFileSync(log, "", { mode: 0o600 }); // it is opened, not made
    const p = start(bin, ["-oncall"], { ...rest, [BY]: "app" }, "/dev/null", log, true);
    // With on-call itself, which may not hear anything else. Drafts have a session of their own and go on.
    return { ended: p.ended, stop: () => { try { process.kill(-p.pid, "SIGKILL"); } catch { /* it ended */ } } };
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

/** Asked on every round of the login item, with whether on-call or its launcher runs: true once on-call that the app started
 * stands still. macOS asks in the app's name before on-call may read a folder such as Documents, and whoever reads waits
 * for the answer, with everything else it does. With nobody at the Mac that would be the end of on-call. */
export function watchHeld(desk: Notes, looks = LOOKS): (up: boolean) => boolean {
  let n = 0, was = "";
  return (up) => {
    const at = desk.get("round") ? "beat " + desk.get("heartbeat") : "first round";
    if (!up || desk.get("by") !== "app" || at !== was) { was = at; n = 0; return false; }
    return ++n >= looks;
  };
}
/** On-call goes on without the app, which is tried again later. */
export function holdApp(desk: Notes, now = Date.now()): void {
  desk.set("appStuck", { at: now, n: (desk.get<Held>("appStuck")?.n ?? 0) + 1 } satisfies Held);
  desk.set("by", null);
  desk.set("appWorks", false);
}
/** Since when the user has to allow something, for the app to show. */
export function heldSince(desk: Notes): number | undefined {
  const at = desk.get("by") === "app" ? 0 : desk.get<Held>("appStuck")?.at ?? 0;
  return at > 0 ? at : undefined;
}
/** The user has allowed it. */
export function tryAppAgain(desk: Notes): void {
  const held = desk.get<Held>("appStuck");
  if (held) desk.set("appStuck", { ...held, at: 0 });
  desk.set("appFailed", null);
}

const ID = "background";
const words: Record<Locale, { title: string; body: string }> = {
  en: { title: "On-call could not move to the background", body: "macOS is most likely waiting for your yes. When a window says that Shikigami would like to access something, press Allow, then Try again on the Overview of the app. On-call goes on as before meanwhile." },
  zh: { title: "值班没能换到后台", body: "多半是 macOS 在等你允许。看到「式神」想访问某个文件夹的窗口，点「允许」，再到 App 的总览点「再试一次」。值班现在照原来的方式运行，没有停。" },
  ja: { title: "当番をバックグラウンドに移せませんでした", body: "macOS が許可を待っているようです。Shikigami がアクセスを求める画面が出たら「許可」を押し、アプリの概要で「もう一度試す」を押してください。それまで当番は今までどおり動きます。" },
  es: { title: "La guardia no pudo pasar a segundo plano", body: "Lo más probable es que macOS espere tu permiso. Cuando una ventana diga que Shikigami quiere acceder a algo, pulsa Permitir y luego Reintentar en el resumen de la app. Mientras tanto la guardia sigue como antes." },
};
/** For the service loop: tells the user once, and takes it back when on-call works in the background. */
export async function sayHeld(desk: Desk, now = Date.now()): Promise<void> {
  const held = desk.get<Held | null>("appStuck");
  if (!held) return;
  if (desk.get("by") === "app" ? desk.get("round") : held.at === 0) clear(desk, ID);
  if (desk.get("by") === "app" && now - (desk.get<number>("started") ?? now) > AGAIN) desk.set("appStuck", null);
  const w = words[localeOf(desk.get("locale"))];
  if (heldSince(desk) !== undefined) await tell(desk, w.title + "\n" + w.body, { id: ID, tier: "fault", title: w.title, body: w.body, open: { page: "home" } }, now);
}
