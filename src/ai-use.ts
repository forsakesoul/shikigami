// What the questions in the background take of the user's allowance: which feature asked, which AI, and how many tokens. Nothing of what
// was asked or answered, and no chat. One file for each day, a week of them, on this computer only.
import { appendFileSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AI_NAME, LIGHT, placeOf, type Ai } from "./ai.ts";

export const FEATURES = ["reply", "learn", "follow", "daily", "dates", "mail", "memory", "sort", "assistant", "front", "other"] as const;
export type Feature = (typeof FEATURES)[number];
export const featureOf = (x: string | undefined): Feature => FEATURES.find((f) => f === x) ?? "other";
/** Tokens. read: those that came out of the AI's cache, which hardly count; they are not in `in`. */
export interface Used { in: number; read: number; out: number }
interface Entry extends Partial<Used> { at: number; for: Feature; ai: Ai["id"]; model?: string }

const n = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) && x > 0 ? x : 0);
/** What an AI says it used; undefined where it says nothing. */
export const used = (all: unknown, read: unknown, out: unknown): Used | undefined => (typeof all === "number" && typeof out === "number" ? { in: Math.max(0, n(all) - n(read)), read: n(read), out: n(out) } : undefined);
export const plus = (a: Used | undefined, b: Used | undefined): Used | undefined => (a && b ? { in: a.in + b.in, read: a.read + b.read, out: a.out + b.out } : a ?? b);
export const minus = (a: Used, b: Used): Used => ({ in: Math.max(0, a.in - b.in), read: Math.max(0, a.read - b.read), out: Math.max(0, a.out - b.out) });

const DAYS = 7;
const dirOf = (env: NodeJS.ProcessEnv) => join(placeOf(env), "ai-use");
const day = (at: number, back = 0): string => { const d = new Date(at); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - back); return d.toLocaleDateString("sv"); };
const lastDays = (now: number): string[] => Array.from({ length: DAYS }, (_, i) => day(now, i));

/** Never in the way of the answer: what cannot be written down is not counted. */
export function note(env: NodeJS.ProcessEnv, what: Feature, ai: Ai, u: Used | undefined, now = Date.now()): void {
  try {
    const dir = dirOf(env), model = ai.light ?? ai.model;
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    appendFileSync(join(dir, day(now) + ".jsonl"), JSON.stringify({ at: now, for: what, ai: ai.id, ...(model ? { model } : {}), ...u } satisfies Entry) + "\n", { mode: 0o600 });
    const keep = lastDays(now);
    for (const f of readdirSync(dir)) if (f.endsWith(".jsonl") && f.slice(0, 10) < keep.at(-1)!) rmSync(join(dir, f), { force: true });
  } catch { /* a full disk */ }
}

/** Which AIs had a question since then, within the week that is kept. */
export function askedSince(env: NodeJS.ProcessEnv, since: number, now = Date.now()): Set<Ai["id"]> {
  return new Set(lastDays(now).flatMap((d) => {
    try { return readFileSync(join(dirOf(env), d + ".jsonl"), "utf8").split("\n").flatMap((l) => { try { const e = JSON.parse(l) as Entry; return e.at >= since && e.ai in AI_NAME ? [e.ai] : []; } catch { return []; } }); } catch { return []; }
  }));
}

/** n questions, unknown: those for which the AI did not say what they took. */
export interface Sum { n: number; tokens: number; unknown: number }
export interface Spent { today: Sum & { /** What took most. */ top: Feature | "" }; week: (Sum & { for: Feature; with: string[] })[] }
const called = (e: Entry): string => (e.model === undefined ? AI_NAME[e.ai] : LIGHT[e.ai]?.model === e.model ? LIGHT[e.ai]!.name : AI_NAME[e.ai] + " " + e.model);
function sums(list: readonly Entry[]): Spent["week"] {
  const by = new Map<Feature, Spent["week"][number]>();
  for (const e of list) {
    const s = by.get(e.for) ?? { for: e.for, n: 0, tokens: 0, unknown: 0, with: [] }, name = called(e);
    s.n++;
    if (e.in === undefined) s.unknown++; else s.tokens += n(e.in) + n(e.out);
    if (!s.with.includes(name)) s.with.push(name);
    by.set(e.for, s);
  }
  return [...by.values()].sort((a, b) => b.tokens - a.tokens || b.n - a.n);
}
/** How much of the user's allowance is used, 0 to 1, where an AI says so by itself, and until when that counts. */
export interface Allowance { used: number; until: number }
const NEAR = 0.9, allowanceFile = (env: NodeJS.ProcessEnv, ai: Ai["id"]) => join(placeOf(env), "allowance-" + ai + ".json");
export function noteAllowance(env: NodeJS.ProcessEnv, ai: Ai["id"], a: Allowance | undefined): void {
  if (a) try { mkdirSync(placeOf(env), { recursive: true, mode: 0o700 }); writeFileSync(allowanceFile(env, ai), JSON.stringify(a), { mode: 0o600 }); } catch { /* a full disk */ }
}
/** What can wait leaves the rest of the allowance to the user. Until when; undefined: there is enough, or the AI does not say. */
export function nearlyUsed(env: NodeJS.ProcessEnv, ai: Ai["id"] | undefined, now = Date.now()): number | undefined {
  try { const a = JSON.parse(readFileSync(allowanceFile(env, ai!), "utf8")) as Allowance; return a.used >= NEAR && now < a.until ? a.until : undefined; } catch { return undefined; }
}
let had: { key: string; is: Spent } | undefined;
/** Today and the last seven days. Read again only when something was added. */
export function spent(env: NodeJS.ProcessEnv, now = Date.now()): Spent {
  const files = lastDays(now).map((d) => join(dirOf(env), d + ".jsonl")), key = files.map((f) => { try { return f + statSync(f).size; } catch { return f; } }).join();
  if (had?.key === key) return had.is;
  const days = files.map((f): Entry[] => {
    try { return readFileSync(f, "utf8").split("\n").flatMap((l) => { try { const e = JSON.parse(l) as Entry; return e.ai in AI_NAME ? [{ ...e, for: featureOf(e.for) }] : []; } catch { return []; } }); } catch { return []; }
  });
  const today = sums(days[0]!), all = (k: "n" | "tokens" | "unknown") => today.reduce((x, s) => x + s[k], 0);
  had = { key, is: { today: { n: all("n"), tokens: all("tokens"), unknown: all("unknown"), top: today[0]?.for ?? "" }, week: sums(days.flat()) } };
  return had.is;
}
