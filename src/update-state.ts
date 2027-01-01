// What the parts that update shikigami share: whether it may update itself, what the last look found, and the lock that
// lets only one of them install. The command line, the services and the Mac app all come here.
import { Database } from "bun:sqlite";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export type Env = Record<string, string | undefined>;
const userHome = (env: Env) => env.HOME || homedir();
export const shikigamiHome = (env: Env = process.env): string => env.SHIKIGAMI_HOME || join(userHome(env), ".shikigami");
export const cacheDir = (env: Env = process.env): string => join(env.XDG_CACHE_HOME || join(userHome(env), ".cache"), "shikigami");

function put(path: string, value: object) {
  const next = path + "." + process.pid + ".tmp";
  writeFileSync(next, JSON.stringify(value) + "\n");
  renameSync(next, path);
}
const read = (path: string): Record<string, unknown> | null => { try { const v = JSON.parse(readFileSync(path, "utf8")); return v && typeof v === "object" ? v : null; } catch { return null; } };

// ---- the user's choice: one switch for the app and the command ------------------------------------------------

/** The Mac app reads and writes this file too (app/keep/auto.go). */
export const choicePath = (env: Env = process.env): string => join(shikigamiHome(env), "update.json");
/** Where the app up to 0.20 kept its own choice. Whoever turned updates off there has them off here. */
const oldChoicePath = (env: Env) => join(userHome(env), "Library", "Application Support", "Shikigami", "updater.json");

export function autoUpdates(env: Env = process.env, platform: NodeJS.Platform = process.platform): boolean {
  const own = read(choicePath(env))?.auto;
  if (typeof own === "boolean") return own;
  const old = oldChoicePath(env);
  return platform !== "darwin" || !existsSync(old) || read(old)?.automaticDownloads === true;
}
export type How = "on" | "off" | "first" | "steady";
/** What else the app keeps in the file stays. Off keeps when to update, for later. */
export function chooseAuto(how: How, env: Env = process.env) {
  mkdirSync(shikigamiHome(env), { recursive: true, mode: 0o700 });
  put(choicePath(env), { ...read(choicePath(env)), auto: how !== "off", ...(how === "off" ? {} : { steady: how === "steady" }) });
  if (how === "first") writeFileSync(firstPath(env), ""); else rmSync(firstPath(env), { force: true });
}
/** Only versions that have been out for three days, and at once what repairs something serious. */
export const steadyUpdates = (env: Env = process.env): boolean => read(choicePath(env))?.steady === true;
/** A file of its own: apps up to 0.45 write the other one anew. */
const firstPath = (env: Env) => join(shikigamiHome(env), "update-first");
/** Does this computer install a new version without waiting for its turn? For whoever publishes them. */
export const goesFirst = (env: Env = process.env): boolean => !steadyUpdates(env) && existsSync(firstPath(env));

// ---- what the last look found ---------------------------------------------------------------------------------

/** Times are in seconds. */
export interface Found {
  /** When GitHub last answered, and with what. */
  checked_at: number; latest: string | null;
  /** When to look again. */
  next_at?: number;
  /** The version the user was last told about, and when. */
  told?: string; told_at?: number;
  /** Updates that failed in a row, and why the last one did. */
  fails?: number; error?: string;
  /** Since when an update waits for work to end. */
  waits?: number;
  /** The newer version seen last and since when, and since when there has been any. */
  first?: string; first_at?: number; behind_at?: number;
  /** The newest version whose notes, and those before it, were read for something serious. */
  read?: string;
  /** The version here when the newest one published was older: it was taken back. */
  withdrawn?: string;
  /** Since when no look got an answer, how many did not, and why the last one did not. */
  unsure_at?: number; misses?: number; unsure?: string;
  /** The newer version that Homebrew holds back, because the user pinned this one. */
  pinned?: string;
  /** What is said once only, for the installed version: in a session, by the service, and closed by the user in the app. */
  said?: string; rang?: string; closed?: string;
}
const foundPath = (env: Env) => join(cacheDir(env), "update-check.json");
export function readFound(env: Env = process.env): Found {
  const x = read(foundPath(env)) ?? {}, number = (k: string) => (typeof x[k] === "number" ? { [k]: x[k] } : {}), text = (k: string) => (typeof x[k] === "string" ? { [k]: x[k] } : {});
  return { checked_at: 0, latest: null, ...number("checked_at"), ...text("latest"), ...number("next_at"), ...text("told"), ...number("told_at"), ...number("fails"), ...text("error"), ...number("waits"), ...text("first"), ...number("first_at"), ...number("behind_at"), ...text("withdrawn"), ...text("read"), ...number("unsure_at"), ...number("misses"), ...text("unsure"), ...text("pinned"), ...text("said"), ...text("rang"), ...text("closed") };
}
export function noteFound(env: Env, change: Partial<Found>) {
  mkdirSync(cacheDir(env), { recursive: true });
  put(foundPath(env), { ...readFound(env), ...change });
}

/** So many failures in a row are worth telling. */
export const TELL_AFTER = 3;

// ---- one at a time --------------------------------------------------------------------------------------------

/** Does somebody install right now? */
export function installing(env: Env = process.env): boolean {
  const path = join(cacheDir(env), "update-lock.sqlite");
  if (!existsSync(path)) return false;
  try {
    const lock = new Database(path);
    try { lock.exec("pragma busy_timeout=0"); lock.exec("begin immediate"); return false; } finally { lock.close(); }
  } catch (error) { return String((error as { code?: unknown }).code).startsWith("SQLITE_BUSY"); }
}

/** Runs work while nobody else installs. The system gives the lock back even when its holder is killed. null: somebody else still had it after waitMs. */
export async function alone<T>(env: Env, waitMs: number, waiting: () => void, work: () => Promise<T>): Promise<T | null> {
  mkdirSync(cacheDir(env), { recursive: true });
  const until = Date.now() + waitMs, lock = new Database(join(cacheDir(env), "update-lock.sqlite"), { create: true });
  try {
    lock.exec("pragma busy_timeout=0");
    for (let told = false; ; ) {
      try { lock.exec("begin immediate"); break; } catch (error) {
        if (!String((error as { code?: unknown }).code).startsWith("SQLITE_BUSY")) throw error;
        if (Date.now() >= until) return null;
        if (!told) { told = true; waiting(); }
        await Bun.sleep(300);
      }
    }
    return await work();
  } finally { lock.close(); }
}
