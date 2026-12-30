// One matter that was called something else on another day. The reports stay as they were written: which of their matters are
// one is kept beside them and laid over them (Ledger.reports), so it can be taken back. What is plain is joined without an AI.
// What may be one goes along in the question for the day's report, never in one of its own. Only what the AI cannot tell
// either is put to the user, one a day at most, and nothing waits for it.
import { dayAt, type Ledger, type Matter } from "./daily.ts";
import { ends, rootOf, save, standings } from "./daily-ends.ts";
import { asked, PAIR, weigher } from "./pieces.ts";

const DAY = 86_400_000;
/** How far apart two days of one matter are at most, how many pairs go into one question, and how long the user is asked about one. */
const FAR = 30 * DAY, MOST = 20, STANDS = 14 * DAY;
/** The same title again after that is likelier the next one of its kind than the same. */
const AGAIN = 3 * DAY;

export const TABLES = `create table if not exists kin(id text primary key, root text, "by" text, at integer);
  create table if not exists pairs(a text, b text, said text, at integer, primary key(a, b))`;
export type By = "words" | "ai" | "user";
/** no: the AI said that they are two. unsure: it could not tell. user: the user said that they are two. */
type Said = "no" | "unsure" | "user";
export interface Pair { a: Matter; b: Matter }

const kinOf = (l: Ledger): Map<string, string> => new Map((l.db.query("select id, root from kin").all() as { id: string; root: string }[]).map((r) => [r.id, r.root]));
const top = (id: string, kin: ReadonlyMap<string, string>): string => { const seen = new Set<string>(); for (let to = kin.get(id); to !== undefined && !seen.has(to); to = kin.get(id)) { seen.add(id); id = to; } return id; };
/** Lays over the matters of a report which other ones they belong to. */
export function home(l: Ledger, matters: Matter[]): Matter[] {
  const kin = kinOf(l);
  return kin.size === 0 ? matters : matters.map((m) => { const root = top(kin.get(m.id) ?? rootOf(m), kin); if (root === rootOf(m)) return m; const { first: _, ...rest } = m; return root === m.id ? rest : { ...rest, first: root }; });
}
const order = (a: string, b: string): [string, string] => (a < b ? [a, b] : [b, a]);
const say = (l: Ledger, a: string, b: string, said: Said, now: number): void => { l.db.query("insert or replace into pairs values(?,?,?,?)").run(...order(a, b), said, now); };

/** From now on `later` is `first`. How it ended goes along. */
export function join(l: Ledger, later: string, first: string, by: By, now: number): void {
  l.db.transaction(() => {
    l.db.query("insert or replace into kin values(?,?,?,?)").run(later, first, by, now);
    const all = ends(l), e = all.get(later), had = all.get(first);
    if (e && (!had || had.at < e.at)) save(l, { ...e, id: first });
  })();
}
/** Takes one day of a matter out again, with what it had come along with, and for good. What it is called by now, or nothing where there is no such day. */
export function split(l: Ledger, id: string, now: number): string | undefined {
  const m = l.raw().flatMap((r) => r.matters).find((x) => x.id === id), kin = kinOf(l);
  if (!m) return undefined;
  const own = kin.get(id) ?? rootOf(m), was = top(own, kin);
  if (was === id) return undefined;
  return l.db.transaction(() => {
    // Joined afterwards: the whole of what was joined goes. Else the AI took this day for the matter when it made the report.
    const out = own !== id && kin.has(own) ? own : id;
    if (out === id && !kin.has(id)) l.db.query("insert or replace into kin values(?,?,'user',?)").run(id, id, now);
    else if (rootOf(m) !== m.id && out === id) l.db.query("update kin set root=id, \"by\"='user', at=? where id=?").run(now, id);
    else l.db.query("delete from kin where id=?").run(out);
    const all = ends(l), e = all.get(out), had = all.get(was);
    if (e && had && e.at === had.at && e.by === had.by) l.db.query("delete from ends where id=?").run(was);
    say(l, out, was, "user", now);
    return out;
  })();
}

interface One { root: string; m: Matter; days: Set<string>; words: Set<string>; /** What it was called each day. */ titles: { text: string; words: Set<string> }[]; from: number; to: number; open: boolean }
function every(l: Ledger, now: number, from = dayAt(now - FAR)): One[] {
  const at = standings(l, now), out = new Map<string, One>();
  for (const r of l.reports(from)) for (const m of r.matters) {
    const root = rootOf(m), had = out.get(root);
    out.set(root, { root, m, days: new Set([...(had?.days ?? []), r.day]), words: new Set([...(had?.words ?? []), ...asked(m.title)]), titles: [...(had?.titles ?? []), ...(had?.titles.some((t) => t.text === m.title) ? [] : [{ text: m.title, words: new Set(asked(m.title)) }])], from: Math.min(had?.from ?? m.from, m.from), to: Math.max(had?.to ?? 0, m.to), open: at.of(m).state !== "done" });
  }
  return [...out.values()].sort((a, b) => a.from - b.from);
}
const digits = (s: string): string => [...new Set(s.normalize("NFKC").match(/\d+/g) ?? [])].sort().join();
/** Pairs that may be one. sure: by the words alone. */
function near(l: Ledger, now: number): { a: One; b: One; sure: boolean; score: number }[] {
  const all = every(l, now).filter((x) => x.words.size > 0), weigh = weigher(all.map((x) => x.words)), kin = kinOf(l), out: { a: One; b: One; sure: boolean; score: number }[] = [];
  const told = new Set((l.db.query("select a, b from pairs").all() as { a: string; b: string }[]).map((p) => order(top(p.a, kin), top(p.b, kin)).join("\n")));
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const a = all[i]!, b = all[j]!;
    // Two of one day were told apart when both were in sight.
    if (a.m.life !== b.m.life || b.from - a.to > FAR || told.has(order(a.root, b.root).join("\n")) || [...a.days].some((d) => b.days.has(d))) continue;
    const both = [...a.words].filter((w) => b.words.has(w));
    if (both.length === 0) continue;
    const place = (a.m.chat !== "" && a.m.chat === b.m.chat) || (a.m.session !== "" && a.m.session === b.m.session) || (a.m.who !== "" && a.m.who === b.m.who);
    let part = 0, sure = false;
    for (const x of a.titles) for (const y of b.titles) {
      const same = [...x.words].filter((w) => y.words.has(w)), w = weigh(same);
      if (same.length === 0) continue;
      part = Math.max(part, w / Math.min(weigh(x.words), weigh(y.words)));
      const enough = same.length >= 3 || same.filter((p) => !PAIR.test(p)).length >= 2;
      // Another number is another release, request or month.
      sure ||= place && enough && w / weigh(new Set([...x.words, ...y.words])) >= 0.75 && digits(x.text) === digits(y.text) && (a.open || b.from - a.to < AGAIN);
    }
    // In the same place one word is enough to ask: there is room for it only after the likelier ones.
    if (sure || ((a.open || b.open) && (place ? part >= 0.1 : part >= 0.5 && both.length >= 2))) out.push({ a, b, sure, score: part + (place ? 0.5 : 0) });
  }
  return out.sort((x, y) => y.score - x.score);
}
/** Joins what is plain. Each one once in a round: what it belongs to then is another matter. */
export function plain(l: Ledger, now: number): number {
  const done = new Set<string>();
  for (const { a, b, sure } of near(l, now)) {
    if (!sure || done.has(a.root) || done.has(b.root)) continue;
    join(l, b.root, a.root, "words", now);
    done.add(a.root).add(b.root);
  }
  return done.size / 2;
}
/** What the question for a report takes along. */
export function doubtful(l: Ledger, now: number, life: boolean): Pair[] {
  const often = new Map<string, number>(), out: Pair[] = [];
  for (const { a, b, sure } of near(l, now)) {
    // One that is like many others leaves room for the rest.
    if (sure || a.m.life !== life || out.length === MOST || [a, b].some((x) => (often.get(x.root) ?? 0) >= 3)) continue;
    for (const x of [a, b]) often.set(x.root, (often.get(x.root) ?? 0) + 1);
    out.push({ a: a.m, b: b.m });
  }
  return out;
}

export const SAME = { type: "array", items: { type: "object", additionalProperties: false, required: ["pair", "one"], properties: { pair: { type: "integer" }, one: { type: "string", enum: ["yes", "no", "unsure"] } } } };
export const ASKS = "same: for every entry under Pairs, whether its two sides are one and the same matter that was only called something else: yes, no, or unsure. A trouble and the work that ends it are one, and so are a plan and carrying it out. The same project, person, chat or kind of work is not enough. ";
export const lines = (pairs: readonly Pair[]): string => pairs.map((p, i) => JSON.stringify({ pair: i + 1, ...Object.fromEntries(([["one", p.a], ["other", p.b]] as const).map(([k, m]) => [k, { day: dayAt(m.to), title: m.title, with: m.name, outcome: m.outcome }])) })).join("\n");
/** Takes in what the AI said of them. */
export function settle(l: Ledger, pairs: readonly Pair[], text: string, now: number): void {
  let got: { same?: unknown };
  try { got = JSON.parse(text.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, "")) as typeof got; } catch { return; }
  if (!Array.isArray(got?.same)) return;
  const done = new Set<string>();
  for (const x of got.same as { pair?: unknown; one?: unknown }[]) {
    const p = Number.isInteger(x?.pair) ? pairs[(x.pair as number) - 1] : undefined;
    if (!p) continue;
    const a = rootOf(p.a), b = rootOf(p.b);
    if (x.one === "no" || x.one === "unsure") say(l, a, b, x.one, now);
    // The others of a chain get their turn the next day.
    else if (x.one === "yes" && !done.has(a) && !done.has(b)) { join(l, b, a, "ai", now); done.add(a).add(b); }
  }
}

/** What only the user can tell: one at a time, one a day, and none that is over or long ago. */
export function wondered(l: Ledger, now: number): (Pair & { id: string }) | undefined {
  const last = (l.db.query("select max(at) at from (select at from kin where \"by\"='user' union all select at from pairs where said='user')").get() as { at: number | null }).at;
  if (last !== null && dayAt(last) === dayAt(now)) return undefined;
  const kin = kinOf(l), all = new Map(every(l, now).map((x) => [x.root, x]));
  for (const p of l.db.query("select a, b from pairs where said='unsure' and at>? order by at desc, a").all(now - STANDS) as { a: string; b: string }[]) {
    const [a, b] = [all.get(top(p.a, kin)), all.get(top(p.b, kin))].sort((x, y) => (x?.from ?? 0) - (y?.from ?? 0));
    if (a && b && a !== b && (a.open || b.open)) return { id: p.a + ":" + p.b, a: a.m, b: b.m };
  }
  return undefined;
}
/** The user's answer; "one" also takes back that they are two. False: that is no longer a question. */
export function told(l: Ledger, id: string, one: boolean, now: number): boolean {
  const kin = kinOf(l), all = every(l, now, ""), at = new Map(l.reports().flatMap((r) => r.matters.map((m) => [m.id, rootOf(m)] as const)));
  const rootNow = (x: string) => at.get(x) ?? top(x, kin), [a = "", b = ""] = id.split(":").map(rootNow), row = (l.db.query("select a, b, said from pairs").all() as { a: string; b: string; said: Said }[])
    .find((p) => (p.said === "unsure" || (one && p.said === "user")) && order(rootNow(p.a), rootNow(p.b)).join() === order(a, b).join());
  const [x, y] = [a, b].map((r) => all.find((o) => o.root === r)).sort((p, q) => (p?.from ?? 0) - (q?.from ?? 0));
  if (!row || !x || !y || x === y) return false;
  if (!one) { say(l, row.a, row.b, "user", now); return true; }
  l.db.query("delete from pairs where a=? and b=?").run(row.a, row.b);
  join(l, y.root, x.root, "user", now);
  return true;
}
