// Keeps shikigami current without anybody doing something. About once an hour whatever runs anyway, a service or a command
// in a session, starts one short process in the background. It looks for a new version and installs it with the same
// code as `shikigami upgrade`. Sessions that were open before are told once.
import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir, hostname } from "node:os";
import { join } from "node:path";
import { spawnDetached } from "./detach.ts";
import { CHAT_APPS, detectLang, type Locale } from "./i18n.ts";
import { selfCommand } from "./idle.ts";
import { news } from "./news.ts";
import { skillPlaces } from "./skill.ts";
import { keepCounted } from "./stats.ts";
import { autoUpdates, cacheDir, goesFirst, noteFound, readFound, shikigamiHome, TELL_AFTER, type Env } from "./update-state.ts";
import { cmdUpgrade, compareVersions, fetchLatest, installedBinary, NAME, OTHER_RUNS, parseVersion, type UpgradeDeps } from "./upgrade.ts";

export const UPDATE_CHECK_COMMAND = "_update-check";
const MINUTE = 60, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
/** After so long an update no longer waits for a quiet moment. The services take over unfinished work anyway. */
const PATIENCE = 2 * HOUR;
/** Computers take a new version one after the other over this time, so that a bad one can be taken back
 * (scripts/withdraw.sh) before it is everywhere. */
const SPREAD = 3 * HOUR;
/** Releases that follow each other quickly keep nobody waiting for longer. */
const BEHIND = 12 * HOUR;
/** Where this computer stands in that order, from 0 to 1. Always the same place. */
const place = (env: Env): number => createHash("sha256").update(hostname() + "\n" + (env.HOME || homedir())).digest().readUInt32BE(0) / 2 ** 32;

interface Words { off(latest: string, have: string): string; failed(latest: string, have: string, why: string): string; now(v: string, news: string): string; read(path: string): string }
const words: Record<Locale, Words> = {
  en: {
    off: (latest, have) => latest + " is available (you have " + have + "). The user turned automatic updates off: ask before you run shikigami upgrade",
    failed: (latest, have, why) => latest + " is available (you have " + have + "), but it could not be installed automatically" + (why && " (" + why + ")") + ". Run: shikigami upgrade",
    now: (v, news) => "was updated to " + v + (news && ": " + news) + ".", read: (path) => " Read the skill again: " + path,
  },
  zh: {
    off: (latest, have) => "有新版本 " + latest + "（现在是 " + have + "）。用户关掉了自动更新，先问过再运行 shikigami upgrade",
    failed: (latest, have, why) => "有新版本 " + latest + "（现在是 " + have + "），自动更新没成功" + (why && "（" + why + "）") + "。请运行：shikigami upgrade",
    now: (v, news) => "已更新到 " + v + (news && "：" + news) + "。", read: (path) => "请重读 skill：" + path,
  },
  ja: {
    off: (latest, have) => latest + " が公開されています（現在 " + have + "）。自動更新はユーザーがオフにしています。shikigami upgrade を実行する前に確認してください",
    failed: (latest, have, why) => latest + " が公開されています（現在 " + have + "）が、自動更新できませんでした" + (why && "（" + why + "）") + "。実行してください: shikigami upgrade",
    now: (v, news) => v + " に更新されました" + (news && "：" + news) + "。", read: (path) => "スキルを読み直してください: " + path,
  },
  es: {
    off: (latest, have) => "hay una versión nueva, " + latest + " (tienes " + have + "). El usuario desactivó las actualizaciones automáticas: pregúntale antes de ejecutar shikigami upgrade",
    failed: (latest, have, why) => "hay una versión nueva, " + latest + " (tienes " + have + "), pero no se pudo instalar automáticamente" + (why && " (" + why + ")") + ". Ejecuta: shikigami upgrade",
    now: (v, news) => "se actualizó a " + v + (news && ": " + news) + ".", read: (path) => " Vuelve a leer la skill: " + path,
  },
};
const older = (a: string, b: string | null): boolean => { const x = parseVersion(a), y = b ? parseVersion(b) : null; return !!x && !!y && compareVersions(x, y) < 0; };

const muted = (env: Env) => !!(env.CI || env.SHIKIGAMI_NO_UPDATE_CHECK || env.USE_NO_UPDATE_CHECK);
/** Commands that say nothing about updates: upgrade itself, version/help, the hidden ones, and the long-running services. */
export function noticeDisabled(env: Env, cmd: string | undefined): boolean {
  return muted(env) || cmd === undefined || cmd.startsWith("_") || ["upgrade", "version", "--version", "help", "--help", "serve", "once"].includes(cmd);
}

// ---- in the background ----------------------------------------------------------------------------------------

/** Starts a look for a new version when one is due, never waited for. Cheap enough for every round of a service. */
export function keepCurrent(env: Env = process.env, now = Date.now() / 1000, self = selfCommand(), execPath = process.execPath): boolean {
  if (muted(env) || !installedBinary(execPath)) return false;
  try {
    const next = readFound(env).next_at ?? 0;
    if (now < next && next < now + 2 * DAY) return false; // a clock that was set back does not end the updates
    noteFound(env, { next_at: Math.floor(now + 15 * MINUTE) }); // claimed first: others that come now start none
    const log = openSync(join(cacheDir(env), "update.log"), "w", 0o600);
    try { spawnDetached(self[0]!, [...self.slice(1), UPDATE_CHECK_COMMAND], { stdio: ["ignore", log, log], env: env as NodeJS.ProcessEnv }).unref(); } finally { closeSync(log); }
    return true;
  } catch { return false; /* the next round */ }
}

/** Is on-call writing or sending, or does a task run? What cannot be read is no reason to wait. */
export function working(env: Env = process.env, now = Date.now()): boolean {
  const home = shikigamiHome(env);
  const ask = (path: string, sql: string): any[] => {
    if (!existsSync(path)) return [];
    try { const db = new Database(path, { readonly: true }); try { return db.query(sql).all(); } finally { db.close(); } } catch { return []; }
  };
  const alive = (path: string, sql: string) => now - Number(ask(path, sql)[0]?.v ?? 0) < 2 * 60_000;
  const lark = join(home, "oncall", "desk.sqlite"), tasks = join(home, "state.sqlite");
  // A draft whose time is over is not being written: its app was signed out or closed meanwhile, and nobody looked again.
  const goesOn = (r: { status?: string; until?: number }) => r.status === "sending" || (r.status === "drafting" && !(r.until && r.until < now - MINUTE * 1000));
  if (alive(lark, "select v from local where k='heartbeat'")) for (const desk of [lark, ...readdirSync(join(home, "oncall")).filter((d) => CHAT_APPS.some((a) => a !== "lark" && d.split("~")[0] === a)).map((d) => join(home, "oncall", d, "desk.sqlite"))])
    for (const { v } of ask(desk, "select v from local where k glob 'room:*' and v!='null' order by rowid")) try { if (goesOn(JSON.parse(v))) return true; } catch { /* not a room */ }
  return alive(tasks, "select v from control where k='heartbeat'") && ask(tasks, "select id from runs where ended is null limit 1").length > 0;
}

export interface Around extends UpgradeDeps { now?: () => number; working?: () => boolean; /** How long to wait for a quiet moment before trying again later. */ quiet?: number; pause?: number; /** Instead of this computer's place in the order. */ place?: number }
/** The process in the background: looks, waits for a quiet moment, installs. */
export async function updateCheck(current: string, around: Around = {}): Promise<"current" | "off" | "later" | "waits" | "done" | "failed"> {
  const env = around.env ?? process.env, now = around.now ?? (() => Date.now() / 1000), later = (s: number) => ({ next_at: Math.floor(now() + s) });
  forget(env);
  const latest = await fetchLatest(env);
  if ("error" in latest) { noteFound(env, later(10 * MINUTE)); console.error(latest.error); return "failed"; } // offline, mostly: no failure of the update
  const v = latest.tag.replace(/^v/, "");
  noteFound(env, { checked_at: Math.floor(now()), latest: v, ...later(HOUR) });
  if (!older(current, v)) { noteFound(env, { fails: 0, error: "", waits: 0, first: "", behind_at: 0, ...(older(v, current) ? { withdrawn: current } : {}) }); return "current"; }
  if (muted(env) || !autoUpdates(env) || !installedBinary(around.execPath)) return "off";
  const had = readFound(env), at = now(), past = (t: number | undefined) => (t && t <= at ? t : at);
  const first = had.first === v ? past(had.first_at) : at, behind = past(had.behind_at);
  // Whoever has a version that was taken back gets the next one at once.
  const due = had.withdrawn === current ? 0 : Math.min(first + (around.place ?? (goesFirst(env) ? 0 : place(env))) * SPREAD, behind + BEHIND);
  noteFound(env, { first: v, first_at: Math.floor(first), behind_at: Math.floor(behind) });
  if (at < due) { noteFound(env, { next_at: Math.ceil(Math.min(due, at + HOUR)) }); return "later"; }
  const busy = around.working ?? (() => working(env)), since = readFound(env).waits || now(), until = Date.now() + (around.quiet ?? 5 * 60_000);
  while (busy() && now() - since < PATIENCE) {
    if (Date.now() >= until) { noteFound(env, { waits: Math.floor(since), ...later(5 * MINUTE) }); return "waits"; }
    await Bun.sleep(around.pause ?? 2000);
  }
  if (!autoUpdates(env)) return "off"; // turned off in the meantime
  let why = "";
  const code = await cmdUpgrade(current, { check: false, json: false }, { wait: 0, ...around, env, err: (s) => { why = s.replace(NAME + ": ", ""); (around.err ?? console.error)(s); } });
  if (code === 0) { noteFound(env, later(HOUR)); return "done"; }
  if (code === OTHER_RUNS) { noteFound(env, later(10 * MINUTE)); return "waits"; }
  const fails = (readFound(env).fails ?? 0) + 1;
  noteFound(env, { fails, error: why.slice(0, 200), waits: 0, ...later(Math.min(2 ** (fails - 1), 6) * HOUR) });
  return "failed";
}

/** What the app shows about it. */
export function updateView(env: Env = process.env) {
  const f = readFound(env);
  return { latest: f.latest ?? "", ...(f.checked_at > 0 ? { checked: new Date(f.checked_at * 1000).toISOString() } : {}), ...((f.fails ?? 0) >= TELL_AFTER ? { failed: true } : {}) };
}

// ---- what a session is told -----------------------------------------------------------------------------------

const SESSIONS = ["CODEX_THREAD_ID", "CLAUDE_CODE_SESSION_ID", "OCS_PI_SESSION_ID", "PI_SESSION_ID", "OPENCODE_SESSION_ID", "GROK_SESSION_ID", "HERMES_SESSION_ID"];
const seenDir = (env: Env) => join(cacheDir(env), "sessions");

/** The line for a session that used an older version before; "" for one that is new, was told, or is none.
 * heard: the session sees what is said now. Else only a new one is noted, and the line stays for later. */
export function newsFor(current: string, env: Env, lang: Locale = detectLang(), table = news, heard = true): string {
  const key = SESSIONS.find((k) => env[k]);
  if (!key) return "";
  const dir = seenDir(env), at = join(dir, createHash("sha256").update(env[key]!).digest("hex").slice(0, 24));
  let had = "";
  try { had = readFileSync(at, "utf8").trim(); } catch { /* its first command */ }
  if (had === current || (had && !heard)) return "";
  mkdirSync(dir, { recursive: true });
  writeFileSync(at, current + "\n");
  if (!older(had, current)) return "";
  const lines = Object.keys(table).filter((v) => older(had, v) && !older(current, v)).sort((a, b) => compareVersions(parseVersion(b)!, parseVersion(a)!)).slice(0, 3).map((v) => table[v]![lang]);
  const agent = key === "CODEX_THREAD_ID" ? "Codex" : key === "CLAUDE_CODE_SESSION_ID" ? "Claude Code" : key.includes("PI_") ? "Pi" : "";
  const skill = skillPlaces(env).find((p) => p.agent === agent && p.state !== "missing"), w = words[lang];
  return NAME + " " + w.now(current, lines.join(lang === "zh" || lang === "ja" ? "；" : "; ")) + (skill ? w.read(skill.path) : "");
}
/** Sessions of long ago. */
function forget(env: Env) {
  try { for (const f of readdirSync(seenDir(env))) { const at = join(seenDir(env), f); if (Date.now() - statSync(at).mtimeMs > 60 * DAY * 1000) unlinkSync(at); } } catch { /* none yet */ }
}

/** The hook of Claude Code and Codex, which runs after each of their commands. No session sees what it says on stderr. */
export const isHook = (args: readonly string[]): boolean => args.length === 2 && args[0] === "lark" && args[1] === "hook";

/** For every command: what a session has to know, on stderr, and a look for a new version when one is due. */
export function maybeNotice(current: string, args: readonly string[], env: Env = process.env, now = Date.now() / 1000, say = (s: string) => { process.stderr.write(s + "\n"); }) {
  const [cmd, sub] = args;
  if (noticeDisabled(env, cmd) || sub?.startsWith("_")) return;
  try {
    // Some read both streams as one.
    if (isHook(args)) newsFor(current, env, undefined, undefined, false);
    else if (!args.some((a) => a === "--json" || a.startsWith("--format") || a === "--jq")) {
      const line = newsFor(current, env);
      if (line) say(line);
      const found = readFound(env), auto = autoUpdates(env), w = words[detectLang()];
      if (older(current, found.latest) && (!auto || (found.fails ?? 0) >= TELL_AFTER) && (found.told !== found.latest || now - (found.told_at ?? 0) >= DAY)) {
        say(NAME + " " + (auto ? w.failed(found.latest!, current, found.error ?? "") : w.off(found.latest!, current)));
        noteFound(env, { told: found.latest!, told_at: Math.floor(now) });
      }
    }
  } catch { /* no reason to fail a command */ }
  keepCurrent(env, now);
  keepCounted(env);
}
