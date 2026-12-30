// How much may go out in WhatsApp. It does not allow programs like this one, and an account that sends much, or the same to
// many, is restricted first. One record for all: on-call and every session count together.
import { createHash, randomInt } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { acquireLock } from "../../store.ts";
import { platformDir } from "../../wake.ts";

const HOUR_MS = 3_600_000, DAY_MS = 86_400_000;
export const PER_HOUR = 20, PER_DAY = 100;
/** So many chats may get one text within a day. */
export const SAME_TEXT = 3;
/** Shorter ones, such as "OK, thanks", are said to many without being a circular. */
const SAME_LEAST = 20;
const GAP_MS = [3_000, 8_000] as const;

interface Row { at: number; chat: string; print: string }
export type Hold = { why: "hour" | "day" | "same"; /** When it may go out; none for a circular. */ until?: number };
export type Turn = { wait: number; /** It certainly did not go out: it does not count. */ undo(): void };

const path = (env: NodeJS.ProcessEnv) => join(platformDir(env, "whatsapp"), "pace.json");
const print = (text: string): string => { const s = text.replace(/\s+/g, "").toLowerCase(); return s.length < SAME_LEAST ? "" : createHash("sha256").update(s).digest("hex").slice(0, 16); };
function rows(env: NodeJS.ProcessEnv, now: number): Row[] {
  try { const x: unknown = JSON.parse(readFileSync(path(env), "utf8")); return Array.isArray(x) ? (x as Row[]).filter((r) => typeof r?.at === "number" && r.at > now - DAY_MS) : []; } catch { return []; }
}
function change<T>(env: NodeJS.ProcessEnv, now: number, f: (all: Row[]) => { all: Row[]; value: T }): T {
  mkdirSync(platformDir(env, "whatsapp"), { recursive: true, mode: 0o700 });
  const unlock = acquireLock(path(env) + ".lock", env);
  try {
    const { all, value } = f(rows(env, now)), tmp = path(env) + "." + process.pid + ".tmp";
    writeFileSync(tmp, JSON.stringify(all), { mode: 0o600 });
    renameSync(tmp, path(env));
    return value;
  } finally { unlock(); }
}

/** Why this may not go out now. text is what the other side reads, without the mark. */
export function held(all: readonly Row[], chat: string, text: string, now: number): Hold | undefined {
  const mark = print(text), same = new Set(all.filter((r) => mark !== "" && r.print === mark).map((r) => r.chat));
  if (!same.has(chat) && same.size >= SAME_TEXT) return { why: "same" };
  const free = (span: number, most: number) => { const in_ = all.filter((r) => r.at > now - span).map((r) => r.at).sort((a, b) => a - b); return in_.length >= most ? in_[in_.length - most]! + span : undefined; };
  const day = free(DAY_MS, PER_DAY), hour = free(HOUR_MS, PER_HOUR);
  return day !== undefined ? { why: "day", until: day } : hour !== undefined ? { why: "hour", until: hour } : undefined;
}
/** Takes a turn: when it may go out, and it counts from then on. */
export function turn(chat: string, text: string, env: NodeJS.ProcessEnv = process.env, now = Date.now(), gap = randomInt(GAP_MS[0], GAP_MS[1])): Turn | Hold {
  return change<Turn | Hold>(env, now, (all) => {
    const no = held(all, chat, text, now);
    if (no) return { all, value: no };
    const at = Math.max(now, all.length ? Math.max(...all.map((r) => r.at)) + gap : now), row = { at, chat, print: print(text) };
    return { all: [...all, row], value: { wait: at - now, undo: () => change(env, now, (left) => ({ all: left.filter((r) => !(r.at === at && r.chat === chat)), value: undefined })) } };
  });
}
export const isHold = (x: Turn | Hold): x is Hold => "why" in x;
