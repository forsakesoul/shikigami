// What waits for the user in WeCom, and the drafts for it. One file, for the service, the app's side of it and the command.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { RunTrouble } from "../../run-trouble.ts";
import { acquireLock } from "../../store.ts";
import { platformDir } from "../../wake.ts";
import type { Trouble } from "./source.ts";

export interface Line { id: string; at: number; from: string; mine?: true; uncertain?: true; text: string; /** Not a text: a picture, a file … */ kind?: string }
export interface Seen {
  chat: string; name: string; group?: boolean; last: number;
  /** The user wants drafts for this group. Direct chats need no word. */
  on?: true;
  /** Read up to here, and what was read in that second. */
  read: number; ids: string[];
}
export interface Item {
  chat: string;
  /** What was written before, for whoever writes the draft, and then what waits. */
  before: Line[]; lines: Line[];
  /** There were more than are kept here. */
  more?: true;
  at: number;
  run?: { id: string; until: number };
  /** Tried once. "run": no draft came, "checks": it did not pass, "quiet": nobody needs to answer, "unread": nothing in it can be read, "who": it does not say who wrote. */
  tried?: number; draft?: string;
  why?: "run" | "checks" | "quiet" | "unread" | "who" | Exclude<RunTrouble, "failed">;
  /** The user took the reply over to WeCom. Whether they sent it is not known. */
  copied?: number;
}
export interface State {
  on: boolean;
  /** Older messages are history. */
  since: number;
  /** The WeChat account it is read from. */
  account?: string;
  /** Whether WeCom ever passed on a message, and whether that was only a reminder without its text. */
  found?: "none" | "some" | "reminder";
  poll?: number;
  looked?: number; trouble?: { at: number; reason: Trouble; failures: number };
  chats: Seen[]; items: Item[];
  /** When drafts were asked for in the last hour. */
  drafts: number[];
}

export const LINES = 12, COPIED_MS = 60 * 60_000;
const KEEP = 60, OLD_MS = 7 * 864e5, CHATS = 300, HOUR = 60 * 60_000;
const path = (env: NodeJS.ProcessEnv) => join(platformDir(env, "wecom"), "waiting.json");

export function wecomState(env: NodeJS.ProcessEnv): State {
  let s: Partial<State> = {};
  try { s = JSON.parse(readFileSync(path(env), "utf8")) as Partial<State>; } catch (e) {
    // Not to be taken for empty: what the user chose would be gone.
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  return { ...s, on: s.on === true, since: s.since ?? 0, chats: s.chats ?? [], items: s.items ?? [], drafts: s.drafts ?? [] };
}
/** Read, change and write under a lock. */
export function changeWecom<T>(env: NodeJS.ProcessEnv, now: number, change: (s: State) => T): T {
  mkdirSync(platformDir(env, "wecom"), { recursive: true, mode: 0o700 });
  const unlock = acquireLock(path(env) + ".lock", env);
  try {
    const s = wecomState(env), before = JSON.stringify(s);
    tidy(s, now);
    const result = change(s);
    if (JSON.stringify(s) !== before) {
      const tmp = path(env) + "." + process.pid + ".tmp";
      writeFileSync(tmp, JSON.stringify(s), { mode: 0o600 });
      renameSync(tmp, path(env));
    }
    return result;
  } finally { unlock(); }
}
function tidy(s: State, now: number): void {
  s.drafts = s.drafts.filter((at) => now - at < HOUR);
  s.items = s.items.filter((i) => now - i.at < OLD_MS && !(i.copied !== undefined && now - i.copied > COPIED_MS)).sort((a, b) => b.at - a.at).slice(0, KEEP);
  if (s.chats.length > CHATS) s.chats = [...s.chats].sort((a, b) => Number(b.on ?? false) - Number(a.on ?? false) || b.last - a.last).slice(0, CHATS);
}
