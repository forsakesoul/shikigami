// Who leads whom, worked out from the little the user said. By rules only, anew every time, and never stored: a guess is for the
// app's page and for nothing that is written to somebody. What was worked out is no reason for anything else that is worked out.
import { LEADS } from "./card.ts";
import { key } from "./duty.ts";

export interface Node {
  key: string; name: string; team?: string; title?: string;
  /** What they are to the user, such as "my boss". */
  tags?: readonly string[];
  /** Whom they report to. sure: the user or Lark's contacts say so; otherwise it was read in chats, twice. */
  boss?: { to: string; sure: boolean };
  /** The user said that it is not them. */
  not?: readonly string[];
}
/** chart: follows from what the user chose. title: from the team and a leader's title alone. */
export interface Guess { to: string; by: "chart" | "title" }
/** Why somebody may be the one: what the rules say, colleagues of the team or leaders of teams who report there, how many do, the title, the same team, or only that they talked lately. */
export interface Likely { to: string; why: "rule" | "team" | "leads" | "many" | "title" | "mate" | "lately"; n?: number }
/** A question for all of them at once. Without a team they are leaders of teams. */
export interface Ask { boss: string; team?: string; keys: string[] }
export interface Org { guess: Map<string, Guess>; likely: Map<string, Likely[]>; /** Above the leaders of the teams. */ top?: string; /** By leader: the teams. */ leads: Map<string, string[]>; asks: Ask[] }

const HIGH = /总监|总经理|总裁|老板|创始人|社长|社長|代表|\bC[ETO]O\b|founder|director|\bhead of\b|部長|president|directora?\b/iu, BOSS = /老板|领导|上级|上司|\bboss\b|\bjef[ea]\b/iu;
const leading = (n: Node | undefined) => n?.title !== undefined && (LEADS.test(n.title) || HIGH.test(n.title));

export function org(nodes: readonly Node[], me: string): Org {
  const by = new Map(nodes.map((n) => [n.key, n])), guess = new Map<string, Guess>(), leads = new Map<string, string[]>(), asks: Ask[] = [];
  const sure = (k: string) => { const b = by.get(k)?.boss; return b?.sure && by.has(b.to) ? b.to : undefined; }, stated = (k: string) => { const b = by.get(k)?.boss?.to; return b !== undefined && by.has(b) ? b : undefined; };
  /** Is top somewhere above k? */
  const above = (k: string, top: string, up: (k: string) => string | undefined): boolean => { const seen = new Set<string>(); for (let at = up(k); at !== undefined && !seen.has(at); at = up(at)) { if (at === top) return true; seen.add(at); } return false; };
  const count = (of: readonly Node[], up: (k: string) => string | undefined) => { const c = new Map<string, number>(); for (const n of of) { const b = up(n.key); if (b !== undefined && b !== n.key) c.set(b, (c.get(b) ?? 0) + 1); } return c; };
  const teams = new Map<string, { name: string; of: Node[] }>();
  for (const n of nodes) if (n.team) { const k = key(n.team), t = teams.get(k); if (t) t.of.push(n); else teams.set(k, { name: n.team, of: [n] }); }

  // The leader of each team, or none where anything speaks against it.
  const heads = new Map<string, { head: string; by: Guess["by"] }>();
  const refused = (of: readonly Node[], who: string) => of.filter((n) => n.not?.includes(who)).length >= Math.max(2, of.filter((n) => sure(n.key) === who).length);
  for (const [t, { of }] of teams) {
    if (of.length < 2) continue;
    const titled = of.filter(leading), one = titled.length === 1 ? titled[0]! : undefined;
    const agree = (x: string) => !refused(of, x) && of.every((n) => { const b = sure(n.key); return n.key === x || b === undefined || b === x || above(b, x, sure); });
    const mine = of.some((n) => n.key === me) && !leading(by.get(me)) && !nodes.some((n) => sure(n.key) === me) ? sure(me) : undefined;
    const votes = [...count(of.filter((n) => n !== one), sure)].filter(([x, n]) => n >= 2 || x === mine).map(([x]) => x).filter(agree);
    const against = (x: string) => of.filter((n) => n.boss && !n.boss.sure && n.key !== x && n.boss.to !== x && !above(n.boss.to, x, stated)).length >= 2;
    if (votes.length === 1 && !against(votes[0]!)) heads.set(t, { head: votes[0]!, by: "chart" });
    else if (votes.length === 0 && one && agree(one.key) && !against(one.key)) heads.set(t, { head: one.key, by: of.some((n) => sure(n.key) === one.key) ? "chart" : "title" });
  }
  for (const [t, h] of heads) leads.set(h.head, [...(leads.get(h.head) ?? []), t]);

  // Above them: whom two leaders of teams report to, if no other of them reports elsewhere.
  const chiefs = [...leads.keys()].map((k) => by.get(k)!).filter(Boolean);
  const tops = [...count(chiefs, sure)].filter(([x, n]) => n >= 2 && !refused(chiefs, x) && chiefs.every((c) => { const b = sure(c.key); return c.key === x || b === undefined || b === x || above(b, x, sure); })).map(([x]) => x);
  const top = tops.length === 1 ? tops[0] : undefined;

  const up = (k: string) => stated(k) ?? guess.get(k)?.to;
  const put = (n: Node, to: string, from: Guess["by"]): boolean => {
    if (n.key === to || n.key === top || stated(n.key) !== undefined || guess.has(n.key) || n.not?.includes(to) || above(to, n.key, up)) return false;
    guess.set(n.key, { to, by: from });
    return true;
  };
  if (top !== undefined) {
    const keys = chiefs.filter((c) => put(c, top, "chart")).map((c) => c.key);
    if (keys.length > 1) asks.push({ boss: top, keys });
  }
  for (const [t, h] of heads) {
    const keys = teams.get(t)!.of.filter((n) => !leads.has(n.key) && put(n, h.head, h.by)).map((n) => n.key);
    if (keys.length > 1) asks.push({ boss: h.head, team: teams.get(t)!.name, keys });
  }
  asks.sort((a, b) => b.keys.length - a.keys.length);

  // Whom to offer first. Numbers of reports are of what was said or read, not of guesses.
  const all = count(nodes, stated), byChiefs = count(chiefs, stated), likely = new Map<string, Likely[]>();
  const perTeam = new Map([...teams].map(([t, { of }]) => [t, { known: count(of, sure), read: count(of, stated) }]));
  for (const n of nodes) {
    const t = n.team ? key(n.team) : undefined, mates = t === undefined ? undefined : perTeam.get(t), chief = leads.has(n.key) || leading(n), own = n.boss?.to, less = (c: ReadonlyMap<string, number> | undefined, x: string, counts = true) => (c?.get(x) ?? 0) - (counts && own === x ? 1 : 0);
    const got: { at: number; l: Likely }[] = [];
    for (const [i, x] of nodes.entries()) {
      if (x.key === n.key || n.not?.includes(x.key) || above(x.key, n.key, up)) continue;
      const known = less(mates?.known, x.key, n.boss?.sure), read = less(mates?.read, x.key), others = less(byChiefs, x.key, leads.has(n.key)), many = less(all, x.key), here = t !== undefined && x.team !== undefined && key(x.team) === t;
      const l = (at: number, why: Likely["why"], k?: number) => got.push({ at: at - i / 10_000, l: { to: x.key, why, ...(k ? { n: k } : {}) } });
      if (guess.get(n.key)?.to === x.key) l(1000, "rule");
      else if (n.key === me && x.tags?.some((g) => BOSS.test(g))) l(900, "title");
      else if (chief && others > 0) l(800 + others, "leads", others);
      else if (known > 0) l((chief ? 280 : 500) + known, "team", known);
      else if (read > 0) l((chief ? 270 : 460) + read, "team", read);
      else if (here && !chief && (leading(x) || leads.has(x.key))) l(450, "title");
      else if (many > 1) l(300 + many, "many", many);
      else if (leading(x) || x.tags?.some((g) => BOSS.test(g))) l((chief ? 310 : 200) + (HIGH.test(x.title ?? "") ? 60 : 0), "title");
      else if (here) l(100, "mate");
      else l(0, "lately");
    }
    likely.set(n.key, got.sort((a, b) => b.at - a.at).slice(0, 3).map((g) => g.l));
  }
  return { guess, likely, ...(top !== undefined ? { top } : {}), leads, asks };
}
/** How far up somebody is, to show leaders first: 3 above the teams, 2 the leader of one, 1 with people or a leader's title. */
export function rank(o: Org, nodes: readonly Node[]): Map<string, number> {
  const has = new Set(nodes.map((n) => n.boss?.to));
  return new Map(nodes.flatMap((n) => { const r = n.key === o.top ? 3 : o.leads.has(n.key) ? 2 : has.has(n.key) || leading(n) ? 1 : 0; return r > 0 ? [[n.key, r] as const] : []; }));
}
