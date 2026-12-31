// Copies of what Shikigami keeps, on this computer: one a day, one before every update, one before going back to a copy.
// They lie beside the original, readable by the same user only, and go nowhere. Going back is platforms/oncall-backup.ts.
import { Database } from "bun:sqlite";
import { randomBytes, randomUUID } from "node:crypto";
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import { version } from "../package.json";
import { ocsHome } from "./store.ts";
import { shikigamiHome } from "./update-state.ts";

type Env = NodeJS.ProcessEnv;
export type Why = "day" | "update" | "back";
/** missed: what was there and could not be read. */
/** all: the records were about to be replaced as well, so this copy brings back those too. */
export interface Copy { id: string; at: number; why: Why; version: string; files: string[]; missed: string[]; all?: true }
const KEEP: Record<Why, number> = { day: 7, update: 3, back: 3 };
const DAY = 864e5;

/** Choices: they go back with the copy. */
export const CHOICES = ["home/oncall/ai.json", "home/oncall/ai-spare.json", "home/oncall/sorting.json", "home/voice.json", "ocs/ai-mark.json", "ocs/chat-voice.json", "ocs/rule-origins.json"];
/** What is only added to. The one there now knows all that a copy knows and more, so a copy of it is for when it is gone or broken. */
export const RECORDS = ["home/oncall/daily.sqlite", "home/oncall/memory.sqlite", "ocs/dates/plans.json", "ocs/todos/todos.json", "ocs/mail/round.json", "ocs/front/desk.json", "ocs/wecom/waiting.json", "ocs/douyin/accounts.json"];

const dirOf = (env: Env) => join(shikigamiHome(env), "backups");
export const placeIn = (env: Env, file: string): string => { const [root, ...rest] = file.split("/"); return join(root === "ocs" ? ocsHome(env) : shikigamiHome(env), ...rest); };
export const copyOf = (env: Env, id: string, file: string): string => join(dirOf(env), id, ...file.split("/"));
/** The desks: Lark's, and one for every account of another app. */
const desks = (env: Env): string[] => {
  const at = join(shikigamiHome(env), "oncall");
  let dirs: string[] = [];
  try { dirs = readdirSync(at, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch { return []; }
  return ["home/oncall/desk.sqlite", ...dirs.map((d) => "home/oncall/" + d + "/desk.sqlite")].filter((f) => existsSync(placeIn(env, f)));
};

/** Whole and readable? */
export function sound(path: string): boolean {
  try {
    if (!path.endsWith(".sqlite")) { const x: unknown = JSON.parse(readFileSync(path, "utf8")); return x !== null && typeof x === "object"; }
    const db = new Database(path, { readwrite: true, create: false });
    try { db.exec("pragma busy_timeout=5000"); return (db.query("pragma quick_check(1)").get() as { quick_check?: string } | null)?.quick_check === "ok"; } finally { db.close(); }
  } catch { return false; }
}
/** A database that is written to meanwhile is copied as it stood at one moment. */
export function copyFile(from: string, to: string): void {
  mkdirSync(dirname(to), { recursive: true, mode: 0o700 });
  if (from.endsWith(".sqlite")) {
    const db = new Database(from, { readwrite: true, create: false });
    try { db.exec("pragma busy_timeout=5000"); db.query("vacuum into ?").run(to); } finally { db.close(); }
  } else copyFileSync(from, to);
  chmodSync(to, 0o600);
  if (!sound(to)) throw Error("The copy cannot be read");
}

export function copies(env: Env = process.env): Copy[] {
  let ids: string[] = [];
  try { ids = readdirSync(dirOf(env)); } catch { return []; }
  return ids.flatMap((id) => {
    if (!/^\d{8}-\d{6}-[0-9a-f]{4}$/.test(id)) return [];
    try { const c = JSON.parse(readFileSync(join(dirOf(env), id, "copy.json"), "utf8")) as Copy; return c.why in KEEP && Number.isFinite(c.at) && Array.isArray(c.files) ? [{ ...c, id }] : []; } catch { return []; }
  }).sort((a, b) => b.at - a.at);
}

/** Undefined where there is nothing to copy. Throws when nothing could be written; what alone could not be read is in `missed`. */
export function makeCopy(why: Why, env: Env = process.env, now = Date.now(), records = false): Copy | undefined {
  const files = present(env);
  if (!files.some((f) => f.endsWith("desk.sqlite"))) return undefined;
  const dir = dirOf(env);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  chmodSync(dir, 0o700);
  // One that was broken off holds texts too.
  for (const f of readdirSync(dir)) if (f.startsWith(".part-") && now - Number(f.split("-")[1]) > DAY / 24) rmSync(join(dir, f), { recursive: true, force: true });
  const mark = randomBytes(2).toString("hex"), part = join(dir, ".part-" + now + "-" + mark), id = new Date(now).toLocaleString("sv").replace(/[-:]/g, "").replace(" ", "-") + "-" + mark;
  const c: Copy = { id, at: now, why, version, files: [], missed: [], ...(records ? { all: true as const } : {}) };
  try {
    mkdirSync(part, { mode: 0o700 });
    for (const f of files) try { copyFile(placeIn(env, f), join(part, ...f.split("/"))); c.files.push(f); } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOSPC" || /disk (?:is )?full|disk I\/O/i.test(String(e))) throw e;
      rmSync(join(part, ...f.split("/")), { force: true });
      if (existsSync(placeIn(env, f))) c.missed.push(f); // else it went meanwhile
    }
    if (c.files.length === 0) throw Error("Nothing could be read");
    writeFileSync(join(part, "copy.json"), JSON.stringify(c), { mode: 0o600 });
    renameSync(part, join(dir, id));
  } catch (e) { rmSync(part, { recursive: true, force: true }); throw e; }
  // One with gaps takes the place of no whole one.
  const all = copies(env);
  for (const k of Object.keys(KEEP) as Why[]) {
    const mine = all.filter((x) => x.why === k), over = [...mine.filter((x) => x.missed.length === 0).slice(KEEP[k]), ...mine.filter((x) => x.missed.length > 0).slice(1)];
    for (const x of over) rmSync(join(dir, x.id), { recursive: true, force: true });
  }
  return c;
}

/** The copy of the day, when it is due. */
export function dailyCopy(env: Env = process.env, now = Date.now()): Copy | undefined {
  const last = copies(env).find((c) => c.why === "day");
  return last && last.at <= now && now - last.at < DAY - 36e5 ? undefined : makeCopy("day", env, now);
}

/** The user had something forgotten: it must not lie in a copy either. They begin anew with what is left. */
export function forgetCopies(env: Env = process.env, now = Date.now()): void {
  const dir = dirOf(env);
  if (!existsSync(dir)) return;
  for (const f of readdirSync(dir)) rmSync(join(dir, f), { recursive: true, force: true });
  try { makeCopy("day", env, now); } catch (e) { console.error("backup: " + String(e).slice(0, 200)); }
}

/** Tells this computer from others, and nothing about it. It is in no copy. */
export function originOf(env: Env = process.env): string {
  const path = join(shikigamiHome(env), "origin");
  try { const x = readFileSync(path, "utf8").trim(); if (/^[0-9a-f-]{36}$/.test(x)) return x; } catch { /* the first time */ }
  const id = randomUUID();
  mkdirSync(shikigamiHome(env), { recursive: true, mode: 0o700 });
  writeFileSync(path, id + "\n", { mode: 0o600 });
  return id;
}
/** A name that can be in a copy. One from a file may say anything. */
export const known = (file: string): boolean => CHOICES.includes(file) || RECORDS.includes(file) || isDesk(file);
export const isDesk = (file: string): boolean => /^home\/oncall\/(?:[A-Za-z0-9_-][A-Za-z0-9._-]*\/)?desk\.sqlite$/.test(file);
/** Desks and files that there are here. */
export const present = (env: Env): string[] => [...desks(env), ...CHOICES, ...RECORDS].filter((f) => existsSync(placeIn(env, f)));
/** The name in a copy of a database that is open. */
export const nameOf = (env: Env, path: string): string => "home/" + path.slice(shikigamiHome(env).length + 1).split(sep).join("/");
