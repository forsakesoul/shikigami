// The review of a year, counted from the daily reports (daily.ts) and from the sessions on this Mac. No AI has a part in it:
// what cannot be counted is left out. Private life is not in it, but for the number of messages sent.
import { after, dayAt, startOf, type Ledger } from "./daily.ts";
import { ends, rootOf, standings } from "./daily-ends.ts";

/** A session that somebody worked in: when it was used last, and its project, empty where there is none. */
export interface Used { at: number; project: string }
export interface Tally { name: string; n: number }
export interface Year {
  year: number;
  /** The days it was counted from and to. */
  from: string; to: string;
  /** What is done by now. A matter that took several days counts once. */
  matters: number; people: number;
  /** Those most matters were with. */
  top: Tally[];
  busiest?: { day: string; n: number };
  /** Matters on each day. */
  days: Record<string, number>;
  /** The latest at night that an AI wrote something, in ms. */
  latest?: number;
  sent: number; answered: number;
  /** Counted on its own: sessions go back further than what was sent. */
  sessions?: { from: string; count: number; projects: number; top: Tally[]; months: number[]; latest: number };
}
/** From this day of December on, the year can be looked back on. */
const SOON = 20, TOP = 3;

/** The year whose review belongs beside a day, 0 for none. */
export function reviewAt(day: string, today: string, days: readonly string[]): number {
  const has = (y: number) => days.some((d) => d.startsWith(y + "-")), y = Number(day.slice(0, 4)), now = Number(today.slice(0, 4));
  if (y < now ? has(y) : today >= y + "-12-" + SOON && has(y)) return y;
  // In January the year before is what everybody looks back on.
  return y === now && today.slice(5, 7) === "01" && has(y - 1) ? y - 1 : 0;
}
const late = (at: number) => at - startOf(dayAt(at));
const latestOf = (all: readonly number[]): number | undefined => all.reduce<number | undefined>((a, b) => (a === undefined || late(b) > late(a) ? b : a), undefined);
const topOf = (tally: ReadonlyMap<string, number>, nameOf: (k: string) => string): Tally[] =>
  [...tally].map(([k, n]) => ({ name: nameOf(k), n })).filter((x) => x.name !== "").sort((a, b) => b.n - a.n || (a.name < b.name ? -1 : 1)).slice(0, TOP);

/** same: one key for all accounts of a person. work: whether somebody belongs to work. */
export function yearOf(l: Ledger, year: number, now: number, same: (who: string) => string, work: (who: string) => boolean, used: readonly Used[]): Year {
  const first = year + "-01-01", end = year + "-12-31", today = dayAt(now), known = l.mark("first") ?? first;
  const from = known > first ? known : first, to = today < end ? today : end;
  const at = standings(l, now), later = ends(l), matters = new Map<string, Set<string>>(), names = new Map<string, string>(), days: Record<string, number> = {};
  let answered = 0;
  for (const r of l.reports(from, to)) {
    answered += r.decided.length;
    for (const m of r.matters) {
      if (m.life) continue;
      days[r.day] = (days[r.day] ?? 0) + 1;
      if (at.of(m).state !== "done") continue;
      // Two days may tell of one matter without knowing it.
      let id = rootOf(m);
      for (const gone = new Set([id]); ;) { const next = later.get(id); if (!next?.over || !next.same || gone.has(next.same)) break; gone.add(id = next.same); }
      const on = matters.get(id) ?? new Set<string>();
      matters.set(id, on);
      for (const p of [...(m.group ? [] : [{ who: m.who, name: m.name }]), ...m.others]) if (p.who !== "" && work(p.who)) { const k = same(p.who); on.add(k); if (p.name) names.set(k, p.name); }
    }
  }
  const tally = new Map<string, number>();
  for (const on of matters.values()) for (const k of on) tally.set(k, (tally.get(k) ?? 0) + 1);
  const busy = Object.entries(days).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0];
  const sent = (l.db.query("select at from sent where day>=? and day<=?").all(from, to) as { at: number }[]).map((x) => x.at), latest = latestOf(sent);
  const mine = used.filter((x) => x.at >= startOf(first) && x.at < startOf(after(end)) && x.at <= now), projects = new Map<string, number>(), months = Array<number>(12).fill(0);
  for (const x of mine) { months[Number(dayAt(x.at).slice(5, 7)) - 1]!++; if (x.project) projects.set(x.project, (projects.get(x.project) ?? 0) + 1); }
  return {
    year, from, to, matters: matters.size, people: tally.size, top: topOf(tally, (k) => names.get(k) ?? ""), days, sent: sent.length, answered,
    ...(busy ? { busiest: { day: busy[0], n: busy[1] } } : {}), ...(latest === undefined ? {} : { latest }),
    ...(mine.length === 0 ? {} : { sessions: { from: dayAt(Math.min(...mine.map((x) => x.at))), count: mine.length, projects: projects.size, top: topOf(projects, (k) => k), months, latest: latestOf(mine.map((x) => x.at))! } }),
  };
}
