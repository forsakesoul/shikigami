// The Douyin accounts the user looks after here, and the comments that wait for them. One file, for the service and the app's
// side of it. No cookies, no passwords: the session stays in Chrome.
import type { RunTrouble } from "../../run-trouble.ts";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { acquireLock } from "../../store.ts";
import { platformDir } from "../../wake.ts";
import type { Fan } from "./fans.ts";

/** Why a look, a sign-in or a reply came to nothing. */
export const TROUBLES = ["no_cli", "closed", "open", "signed_out", "challenge", "other_account", "limited", "http", "page", "shape", "taken", "missing", "changed", "paused"] as const;
export type Trouble = (typeof TROUBLES)[number];

export interface Account {
  uid: string;
  name: string;
  /** What Douyin calls the account's number. */
  handle: string;
  /** Directory of the Chrome user, and what the user calls it. */
  dir: string;
  chrome: string;
  /** Looked after without being asked. `turned`: since when, so that a look from before has no say any more. */
  on: boolean;
  turned: number;
  /** Older comments are history. */
  since: number;
  next: number;
  failures: number;
  /** A look is under way since then. */
  looking?: number;
  read?: number;
  trouble?: { at: number; reason: Trouble };
  /** It stopped looking by itself, until the user turns it on again. */
  stopped?: { at: number; reason: Trouble };
  works: Record<string, { count: number; at: number }>;
  /** Works with changes that the last look had no room for. */
  left?: number;
}
export interface Comment {
  /** Douyin's number for who wrote it, where it is known. */
  by?: string;
  id: string;
  uid: string;
  item: string;
  plain: string;
  recent: boolean;
  title: string;
  from: string;
  text: string;
  at: number;
  state: "open" | "sending" | "sent" | "unknown" | "answered" | "dismissed";
  /** A draft is being written, by this run of an agent. */
  run?: { id: string; until: number };
  /** Drafted once, with or without a draft to show for it: "run" none came, "checks" it did not pass, "quiet" nobody needs to answer, "care" the user should write it. */
  tried?: number;
  draft?: string;
  why?: "run" | "checks" | "quiet" | "care" | Exclude<RunTrouble, "failed">;
  /** The reply that is on its way or out. `clicked`: from then on it may be public. */
  reply?: { text: string; at: number; clicked?: number };
  /** The user wrote the reply themselves, so it carries no mark, also when it is tried again. */
  own?: true;
  trouble?: Trouble;
  /** When its state changed last. */
  moved: number;
}
export interface State {
  accounts: Account[];
  comments: Comment[];
  /** A Chrome user in which somebody signs in just now. */
  adding?: { dir: string; chrome: string; at: number; checking?: number; trouble?: Trouble };
  /** When drafts were asked for in the last hour. */
  drafts: number[];
  /** Everybody who commented since this is counted. */
  fans?: Fan[];
  /** What many write about, looked at once a day. */
  topics?: { at: number; run?: { id: string; until: number }; list: { text: string; n: number }[] };
}

const KEEP = 400, HANDLED_MS = 14 * 864e5, LOOKING_MS = 6 * 60_000;
/** A reply takes a minute or two. After this long whoever was sending it is gone. */
export const SENDING_MS = 6 * 60_000;

const path = (env: NodeJS.ProcessEnv) => join(platformDir(env, "douyin"), "accounts.json");
export function douyin(env: NodeJS.ProcessEnv): State {
  let s: Partial<State> = {};
  try { s = JSON.parse(readFileSync(path(env), "utf8")) as Partial<State>; } catch (e) {
    // Not to be taken for empty: that would look at everything anew, and forget what was sent.
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  return { accounts: s.accounts ?? [], comments: s.comments ?? [], drafts: s.drafts ?? [], ...(s.fans ? { fans: s.fans } : {}), ...(s.topics ? { topics: s.topics } : {}), ...(s.adding ? { adding: s.adding } : {}) };
}

/** Read, change and write under a lock. */
export function changeDouyin<T>(env: NodeJS.ProcessEnv, now: number, change: (s: State) => T): T {
  mkdirSync(platformDir(env, "douyin"), { recursive: true, mode: 0o700 });
  const unlock = acquireLock(path(env) + ".lock", env);
  try {
    const s = douyin(env), before = JSON.stringify(s);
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

/** Sees to what a program left behind that ended halfway. A reply that may be out is never put back to be sent again. */
export function tidy(s: State, now: number): void {
  for (const a of s.accounts) if (a.looking !== undefined && now - a.looking > LOOKING_MS) a.looking = undefined;
  if (s.adding?.checking !== undefined && now - s.adding.checking > LOOKING_MS) s.adding.checking = undefined;
  for (const c of s.comments) {
    if (c.state !== "sending" || (c.reply && now - c.reply.at <= SENDING_MS)) continue;
    c.state = c.reply?.clicked === undefined ? "open" : "unknown";
    c.moved = now;
    if (c.state === "open") { c.draft = c.reply?.text ?? c.draft; c.trouble = "page"; c.reply = undefined; }
  }
  s.drafts = s.drafts.filter((at) => now - at < 60 * 60_000);
  if (s.fans) s.fans = s.fans.filter((f) => s.accounts.some((a) => a.uid === f.uid));
  const done = (c: Comment) => c.state !== "open" && c.state !== "sending" && c.state !== "unknown";
  s.comments = s.comments.filter((c) => s.accounts.some((a) => a.uid === c.uid) && !(done(c) && now - c.moved > HANDLED_MS));
  if (s.comments.length > KEEP) {
    // Those that are done go first, then the oldest.
    const last = [...s.comments].sort((a, b) => Number(done(a)) - Number(done(b)) || b.at - a.at).slice(0, KEEP);
    s.comments = s.comments.filter((c) => last.includes(c));
  }
}
