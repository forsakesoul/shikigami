// Who set a rule for a chat, when, and what was there before. The rules stay where they are; here is only their origin, in one
// file for every app. A rule that was changed by something that writes nothing here has no origin, rather than a wrong one.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { acquireLock, ocsHome, replaceFile } from "./store.ts";

/** wish: what the user wants there. limit: messages an hour, null for the default. mark: the AI mark, null as for everybody.
 * acks and results: what a session that follows the group is woken for. How the user writes there and how freely a chat is
 * answered are not among them: nobody else can set those. */
export const RULES = ["wish", "limit", "mark", "trust", "acks", "results"] as const;
export type Rule = (typeof RULES)[number];
export type Value = string | number | boolean | null;
export interface Origin {
  by: "user" | "session";
  /** The session's address. */
  who?: string;
  at: number;
  was: Value; now: Value;
  /** It lets more out than before, and the user did not say so: from what to what, as it worked out. */
  looser?: { from: Value; to: Value };
  /** The notification about it was given. */
  told?: true;
  /** The origin of what was there before. */
  before?: Omit<Origin, "before">;
}
/** no: what the user took back from sessions. It is not set by one again. */
interface Kept { rules: Record<string, Origin>; no: Record<string, Value[]> }

const path = (env: NodeJS.ProcessEnv) => join(ocsHome(env), "rule-origins.json");
/** bun test never touches the real home. */
const apart = (env: NodeJS.ProcessEnv) => process.env.NODE_ENV === "test" && !env.OCS_HOME;
const key = (rule: Rule, chat: string) => rule + " " + chat;
const NO = 10;

function read(env: NodeJS.ProcessEnv): Kept {
  if (apart(env)) return { rules: {}, no: {} };
  let raw: string;
  try { raw = readFileSync(path(env), "utf8"); } catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return { rules: {}, no: {} }; throw e; }
  const x = JSON.parse(raw) as Partial<Kept> | null, some = <T>(o: unknown, ok: (v: unknown) => boolean) => Object.fromEntries(Object.entries(typeof o === "object" && o !== null ? o : {}).filter(([, v]) => ok(v))) as Record<string, T>;
  return {
    rules: some<Origin>(x?.rules, (v) => { const o = v as Origin | null; return typeof o === "object" && o !== null && (o.by === "user" || o.by === "session") && typeof o.at === "number" && "now" in o; }),
    no: some<Value[]>(x?.no, Array.isArray),
  };
}
function change<T>(env: NodeJS.ProcessEnv, fn: (k: Kept) => T): T | undefined {
  if (apart(env)) return undefined;
  mkdirSync(ocsHome(env), { recursive: true, mode: 0o700 });
  const free = acquireLock(path(env) + ".lock", env);
  try {
    const k = read(env), out = fn(k), next = path(env) + "." + process.pid;
    writeFileSync(next, JSON.stringify(k), { mode: 0o600 });
    replaceFile(next, path(env));
    return out;
  } finally { free(); }
}
/** Knowing who set a rule is never worth failing the change itself. */
const kept = (env: NodeJS.ProcessEnv, fn: (k: Kept) => void): void => { try { change(env, fn); } catch { /* shown without an origin */ } };

export type Origins = (rule: Rule, chat: string, now: Value) => Origin | undefined;
/** Reads once, for many questions. */
export function origins(env: NodeJS.ProcessEnv = process.env): Origins {
  let k: Kept;
  try { k = read(env); } catch { k = { rules: {}, no: {} }; }
  return (rule, chat, now) => { const o = k.rules[key(rule, chat)]; return o && o.now === now ? o : undefined; };
}

export interface Change { rule: Rule; chat: string; was: Value; now: Value; by: Origin["by"]; who?: string; looser?: Origin["looser"] }
/** After a rule was set. The same value again changes nothing about who set it, unless the user does it: then it is theirs. */
export function noteOrigin(c: Change, env: NodeJS.ProcessEnv = process.env, at = Date.now()): void {
  kept(env, (k) => {
    const id = key(c.rule, c.chat), old = k.rules[id], holds = old?.now === c.was ? old : undefined;
    if (c.was === c.now && (c.by !== "user" || !holds || holds.by === "user")) return;
    const { before: _, ...prior } = holds ?? { before: undefined };
    k.rules[id] = {
      by: c.by, ...(c.who === undefined ? {} : { who: c.who }), at, was: c.was, now: c.now, ...(c.looser && c.by === "session" ? { looser: c.looser } : {}),
      ...(holds && c.was !== c.now ? { before: prior as Omit<Origin, "before"> } : {}),
    };
    // What the user sets themselves is no longer refused to anybody.
    if (c.by === "user" && k.no[id]) k.no[id] = k.no[id].filter((v) => v !== c.now);
  });
}
/** The user took this value back from a session before. */
export function takenBack(rule: Rule, chat: string, value: Value, env: NodeJS.ProcessEnv = process.env): boolean {
  try { return read(env).no[key(rule, chat)]?.includes(value) === true; } catch { return false; }
}
/** After a change was undone: what was there before has its origin again. `refuse`: no session sets this value anew. */
export function noteBack(rule: Rule, chat: string, refuse: boolean, env: NodeJS.ProcessEnv = process.env): void {
  kept(env, (k) => {
    const id = key(rule, chat), o = k.rules[id];
    if (!o) return;
    if (refuse) k.no[id] = [...(k.no[id] ?? []).filter((v) => v !== o.now), o.now].slice(-NO);
    if (o.before?.now === o.was) k.rules[id] = o.before; else delete k.rules[id];
  });
}
/** Changes by sessions that let more out, and that the user has neither kept nor taken back. */
export function looser(env: NodeJS.ProcessEnv = process.env): (Origin & { rule: Rule; chat: string; looser: NonNullable<Origin["looser"]> })[] {
  let k: Kept;
  try { k = read(env); } catch { return []; }
  return Object.entries(k.rules).flatMap(([id, o]) => {
    const cut = id.indexOf(" "), rule = RULES.find((r) => r === id.slice(0, cut));
    return rule && o.by === "session" && o.looser ? [{ ...o, looser: o.looser, rule, chat: id.slice(cut + 1) }] : [];
  }).sort((a, b) => b.at - a.at);
}
export function noteTold(rule: Rule, chat: string, env: NodeJS.ProcessEnv = process.env): void {
  kept(env, (k) => { const o = k.rules[key(rule, chat)]; if (o) o.told = true; });
}
/** What a session reads when it sets again what the user took back. */
export class TakenBack extends Error {
  constructor() { super("Not changed. The user took exactly this back in the app. Leave it, or ask them to set it there themselves"); }
}
