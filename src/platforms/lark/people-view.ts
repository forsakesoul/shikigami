// The app's page of people: who there is and through whom, what is noted on each side, and what can be changed there.
// Every change can be taken back. Work and the rest are only side by side here, on the user's own screen.
import { randomUUID } from "node:crypto";
import { CARES, cardOf, denyBoss, denyNick, ME, nickAnswered, nickAsks, setTrait, TONES, traitsIn, WHATS, type What } from "./card.ts";
import { meant, namings, PLAIN } from "./names.ts";
import { clean, key, phrase } from "./duty.ts";
import { facts, reach, setTag, usable } from "./know.ts";
import { friend } from "./friends.ts";
import { alike, APART, apart, appNamed, appOf, CIRCLES, circleOf, link, metIn, move, nameKey, part, personOf, persons, setApart, through, unlink, type ApartWhat, type AppName, type Circle } from "./people.ts";
import { org, rank, type Node, type Org } from "./org.ts";
import type { Desk } from "./oncall.ts";
import { setMark, undoMark, type MarkChange } from "../../mark.ts";
import { setChatMark, shownMarks } from "./mark.ts";
import { localeOf, type Locale } from "../../i18n.ts";

/** Somebody the app knows of from elsewhere, such as a covered chat. */
export interface Contact { key: string; app: AppName; name: string; /** Where their picture is, if that is known. */ face?: string }
interface Part { what: string; text: string; sure: boolean; by: string; to?: string; /** Other values that were found. */ also?: string[] }
interface Side { circle: Circle; app: AppName; key: string; name: string; parts: Part[]; duties: { text: string; sure: boolean }[]; tags: { id: string; text: string; sure: boolean }[]; /** Only for WeChat, where it can be read. */ learn?: { on: boolean; last?: string }; /** Whether what an AI sends them is marked, where the user set it for them. */ mark?: "on" | "off" }
export interface Shown { id: string; name: string; degree: 1 | 2; via?: string; why?: "boss" | "chats"; shared?: number; sides: Side[]; accounts: { key: string; app: AppName; name: string; by: string }[]; last?: string; /** Higher for who leads more. */ lead?: number }
const MOST = 400;

/** What is known of the organisation, in the order of the list. */
function nodesOf(traits: ReturnType<typeof traitsIn>, list: ReturnType<typeof facts>, keys: readonly string[], names: ReadonlyMap<string, string>, now: number): Node[] {
  return [ME, ...keys.filter((k) => appOf(k) === "lark")].map((k) => {
    const c = cardOf(traits, k, now), not = traits.flatMap((t) => (t.who === k && t.what === "boss" && t.state === "no" && t.to ? [t.to] : [])), tags = list.filter((f) => f.who === k && f.kind === "tag" && (f.state === "yes" || f.state === "guess")).map((f) => f.text);
    return { key: k, name: names.get(k) ?? "", ...(c.team ? { team: c.team.text } : {}), ...(c.title ? { title: c.title.text } : {}), ...(c.boss?.to ? { boss: { to: c.boss.to, sure: c.boss.sure } } : {}), ...(not.length ? { not } : {}), ...(tags.length ? { tags } : {}) };
  });
}
/** The page is asked for every few seconds, and mostly nothing has changed. */
let last: { of: string; is: Org } | undefined;
function orgOf(nodes: readonly Node[]): Org {
  const of = JSON.stringify(nodes);
  if (last?.of !== of) last = { of, is: org(nodes, ME) };
  return last.is;
}

export function peopleView(desk: Desk, contacts: readonly Contact[], now = Date.now(), lang: Locale = localeOf(desk.get("locale")), wechat = desk.others.some((d) => d.app === "wechat")) {
  const traits = traitsIn(desk.db), list = facts(desk), notes = apart(desk.db), met = metIn(desk.db), all = persons(desk.db), use = usable(list, traits, now);
  const names = new Map<string, string>(), put = (k: string, n: string) => { if (k !== ME && n && !names.has(k)) names.set(k, n); };
  for (const c of contacts) put(c.key, c.name);
  for (const m of [...met].sort((a, b) => b.last - a.last)) put(m.who, m.name);
  for (const t of traits) if (t.state === "on") put(t.who, t.name);
  for (const f of list) if (f.state === "yes" || (f.state === "guess" && use.some((u) => u.f.id === f.id))) put(f.who, f.name);
  for (const n of notes) put(n.key, n.name);
  for (const p of all) for (const a of p.accounts) put(a.key, a.name);
  const bosses = new Map([...names.keys()].flatMap((w) => { const b = cardOf(traits, w, now).boss?.to; return b ? [[w, b] as const] : []; }));
  const own = new Set(contacts.map((c) => c.key));
  const first = new Set([...names.keys()].filter((w) => appOf(w) !== "lark" || own.has(w) || met.some((m) => m.who === w && m.direct) || traits.some((t) => t.who === w && t.by === "said" && t.state === "on") || list.some((f) => f.who === w && f.kind === "tag" && f.state === "yes") || bosses.get(ME) === w || bosses.get(w) === ME));
  const marks = shownMarks()?.people ?? {};
  const side = (k: string, name: string): Side => {
    const c = cardOf(traits, k, now), lark = appOf(k) === "lark";
    const f = friend(desk, k);
    return { circle: circleOf(desk, k), app: appOf(k), key: k, name, ...(wechat && appOf(k) === "wechat" ? { learn: { on: f !== undefined, ...(f?.at ? { last: new Date(f.at).toISOString() } : {}) } } : {}), ...(marks[k] === undefined ? {} : { mark: marks[k] ? "on" as const : "off" as const }),
      parts: lark ? WHATS.flatMap((w): Part[] => {
        const nick = w === "call" || w === "mention", seen = nick ? traits.filter((t) => t.who === k && t.what === w && t.state !== "no" && t.text !== PLAIN).sort((a, b) => b.last - a.last) : [], once = c[w] ? undefined : seen.find((t) => t.state === "on" && t.by === "read");
        const also = [...new Set(seen.map((t) => t.text))].filter((x) => x !== c[w]?.text).slice(0, 4), more = also.length ? { also } : {};
        // Heard on one day only: shown, and not used yet.
        return c[w] ? [{ what: w, text: c[w].text, sure: c[w].sure, by: c[w].by, ...(c[w].to ? { to: c[w].to } : {}), ...more }] : once ? [{ what: w, text: once.text, sure: false, by: "once", ...more }] : [];
      }) : notes.filter((n) => n.key === k).map((n) => ({ what: n.what, text: n.text, sure: n.by !== "read", by: n.by ?? "said" })),
      duties: use.filter(({ f }) => f.who === k && f.kind === "role").map(({ f, sure }) => ({ text: phrase(f, lang), sure })),
      tags: list.filter((f) => f.who === k && f.kind === "tag" && (f.state === "yes" || f.state === "guess")).map((f) => ({ id: f.id, text: f.text, sure: f.state === "yes" })) };
  };
  const done = new Set<string>(), people: Shown[] = [];
  for (const [k, name] of names) {
    if (done.has(k)) continue;
    const p = personOf(all, k), accounts = p?.accounts ?? [{ key: k, app: appOf(k), name, by: "main" as const, at: 0 }];
    for (const a of accounts) done.add(a.key);
    const near = accounts.some((a) => first.has(a.key)), via = near ? undefined : through(met, k, first, bosses);
    const at = Math.max(0, ...accounts.map((a) => met.find((m) => m.who === a.key)?.last ?? 0));
    people.push({ id: p?.id ?? k, name: p?.name ?? name, degree: near ? 1 : 2, ...(via ? { via: via.who, why: via.why, ...(via.n ? { shared: via.n } : {}) } : {}), sides: accounts.map((a) => side(a.key, a.name)), accounts: accounts.map(({ key: x, app, name: n, by }) => ({ key: x, app, name: n, by })), ...(at ? { last: new Date(at).toISOString() } : {}) });
  }
  const id = (k: string) => people.find((p) => p.accounts.some((a) => a.key === k))?.id;
  people.sort((a, b) => a.degree - b.degree || (b.last ?? "").localeCompare(a.last ?? "") || a.name.localeCompare(b.name));
  const far = reach(desk), nodes = nodesOf(traits, list, people.flatMap((p) => p.accounts.map((a) => a.key)), names, now), o = orgOf(nodes), high = rank(o, nodes);
  const guessed = (k: string, parts: Part[]): Part[] => { const g = o.guess.get(k); return g ? [...parts, { what: "boss", text: g.to === ME ? "me" : names.get(g.to) ?? "", sure: false, by: g.by, to: g.to }] : parts; };
  for (const p of people) {
    for (const x of p.sides) x.parts = guessed(x.key, x.parts);
    const lead = Math.max(0, ...p.accounts.map((a) => high.get(a.key) ?? 0));
    if (lead > 0) p.lead = lead;
  }
  const nicks = nickAsks(desk).filter((a) => !a.no).map((a) => ({ text: a.text, who: a.who.filter((w) => names.has(w)) })).filter((a) => a.who.length > 0);
  return { nicks: nicks.slice(0, 3), org: { ...(o.top ? { top: o.top } : {}), asks: o.asks, likely: Object.fromEntries(o.likely) }, me: guessed(ME, side(ME, "me").parts), people: people.slice(0, MOST).map((p) => (p.via ? { ...p, via: id(p.via) } : p)), hidden: Math.max(0, people.length - MOST),
    asks: alike(desk, [...names].map(([k, name]) => ({ key: k, app: appOf(k), name }))).slice(0, 5).map((x) => ({ a: x.a, b: x.b, name: names.get(x.a)!, other: names.get(x.b)! })), ...(far ? { back: new Date(far.back).toISOString(), whole: far.whole } : {}) };
}

type Row = { k: string; v: string };
type Change = { id: string; before: Row[]; after: Row[] };
const LIKE = "k like 'trait:%' or k like 'person:%' or k like 'apart:%' or k like 'fact:%' or k in ('circles','unlinked','nickasks')";
const rows = (desk: Desk) => desk.db.query("select k,v from local where " + LIKE).all() as Row[];
export interface Heard { name: string; what: string; text: string }
/** A name without its scene: is it to their face, or when speaking to others? */
export interface Which { key: string; name: string; text: string }

class Mixed extends Error {}
/** Changes from the page, and taking them back while the app is open. */
export class People {
  private changes: Change[] = [];
  private marks = new Map<string, MarkChange>();
  constructor(private desk: Desk, private contacts: () => readonly Contact[], private now: () => number = Date.now) {}

  /** Runs one change, all of it or nothing, and says how it can be taken back. */
  private change<T>(work: () => T): { undo: string; got: T } {
    const was = rows(this.desk);
    const got = this.desk.db.transaction(work)();
    const is = rows(this.desk), a = new Map(was.map((r) => [r.k, r.v])), b = new Map(is.map((r) => [r.k, r.v]));
    const c: Change = { id: randomUUID(), before: was.filter((r) => b.get(r.k) !== r.v), after: is.filter((r) => a.get(r.k) !== r.v) };
    this.changes = [...this.changes, c].slice(-50);
    return { undo: c.id, got };
  }
  /** Only what this change wrote, and only where nothing else has written since. */
  undo(id: string): boolean {
    const m = this.marks.get(id);
    if (m) { this.marks.delete(id); return undoMark(m); }
    const c = this.changes.find((x) => x.id === id);
    if (!c) return false;
    this.changes = this.changes.filter((x) => x !== c);
    const now = new Map(rows(this.desk).map((r) => [r.k, r.v])), before = new Map(c.before.map((r) => [r.k, r.v])), after = new Map(c.after.map((r) => [r.k, r.v]));
    const keys = [...new Set([...before.keys(), ...after.keys()])];
    if (keys.some((k) => now.get(k) !== after.get(k))) return false;
    this.desk.db.transaction(() => { for (const k of keys) { const v = before.get(k); if (v === undefined) this.desk.db.run("delete from local where k=?", [k]); else this.desk.db.run("insert into local(k,v) values(?,?) on conflict(k) do update set v=excluded.v", [k, v]); } })();
    return true;
  }
  /** The mark on what an AI sends: for everybody, for all accounts of somebody, or for one chat. `to` null: as for everybody. */
  mark(kind: "all" | "people" | "chats", id: string, to: boolean | null): { undo: string } {
    if (kind === "people") this.name(id);
    if (kind !== "all" && id === "") throw Error("Whose?");
    const undo = randomUUID();
    this.marks.set(undo, kind === "chats" ? setChatMark(id, to) : setMark(kind, kind === "all" ? [] : personOf(persons(this.desk.db), id)?.accounts.map((a) => a.key) ?? [id], to));
    return { undo };
  }
  /** Somebody known by exactly this name. */
  known(name: string): { key: string; name: string } | "several" | undefined { return this.find(clean(name)); }
  /** The names people are known by, for finding one in a sentence. */
  called(): string[] { return this.names(); }
  name(k: string): string {
    const all = [...this.contacts(), ...metIn(this.desk.db).map((m) => ({ key: m.who, name: m.name })), ...traitsIn(this.desk.db).map((t) => ({ key: t.who, name: t.name })), ...facts(this.desk).map((f) => ({ key: f.who, name: f.name })), ...apart(this.desk.db), ...persons(this.desk.db).flatMap((p) => p.accounts)];
    const n = all.find((x) => x.key === k)?.name;
    if (n === undefined) throw Error("Nobody of that kind is noted");
    return n;
  }
  /** One part, for one or several people: all of them or none. */
  set(keys: readonly string[], what: string, text: string, boss?: string) {
    const was = what === "boss" ? this.guesses() : undefined;
    return this.change(() => {
      for (const k of keys) {
        this.put(k, what, text, boss);
        const g = was?.get(k)?.to;
        if (g !== undefined && g !== boss) this.deny(k, g);
      }
    });
  }
  /** The answer to a guess about several: these report there, and those do not. */
  settle(yes: readonly string[], no: readonly string[], boss: string) {
    return this.change(() => { for (const k of yes) this.put(k, "boss", "-", boss); for (const k of no) this.deny(k, boss); });
  }
  /** Whom a nickname means that fits several people; without a key none of them. */
  nick(k: string, text: string) {
    return this.change(() => { if (k !== "") this.put(k, "mention", text); nickAnswered(this.desk, text, k === ""); });
  }
  private deny(k: string, to: string): void { denyBoss(this.desk, k, k === ME ? "me" : this.name(k), to, to === ME ? "me" : this.name(to), this.now()); }
  private guesses() {
    const traits = traitsIn(this.desk.db), all = [...new Set([...this.contacts().map((c) => c.key), ...metIn(this.desk.db).map((m) => m.who), ...traits.filter((t) => t.state === "on").map((t) => t.who)])].filter((k) => k !== ME);
    return org(nodesOf(traits, facts(this.desk), all, new Map(), this.now()), ME).guess;
  }
  private put(k: string, what: string, text: string, boss?: string): void {
    const name = k === ME ? "me" : this.name(k), now = this.now();
    if (appOf(k) !== "lark") {
      if (!(APART as readonly string[]).includes(what)) throw Error("Not noted outside work: " + what);
      return setApart(this.desk, k, name, what as ApartWhat, text, now);
    }
    if (what === "relation") return setTag(this.desk, k, name, text, true, now);
    if (!(WHATS as readonly string[]).includes(what)) throw Error("Unknown: " + what);
    if (what === "boss" && text !== "") { if (!boss) throw Error("Whom?"); setTrait(this.desk, k, name, "boss", boss === ME ? "me" : this.name(boss), now, boss); return; }
    setTrait(this.desk, k, name, what as What, text, now);
    if ((what === "call" || what === "mention") && text !== "") nickAnswered(this.desk, text, false);
  }
  link(a: string, b: string) {
    return this.change(() => { if (!link(this.desk, { app: appOf(a), key: a, name: this.name(a) }, { app: appOf(b), key: b, name: this.name(b) }, "said", this.now())) throw Error("One account"); });
  }
  /** Another account, by the name it goes by there. */
  account(k: string, app: string, called: string) {
    const to = appNamed(app), name = clean(called), a = { app: appOf(k), key: k, name: this.name(k) };
    if (!to || to === "lark" || !name || name.length > 60) throw Error("Which account?");
    const b = this.find(name, to);
    if (b === "several") throw Error("Several are called " + name);
    return this.change(() => { if (!link(this.desk, a, b ? { app: to, ...b } : { app: to, key: nameKey(to, name), name }, "said", this.now())) throw Error("One account"); });
  }
  part(a: string, b: string) { this.name(a); this.name(b); return this.change(() => part(this.desk, a, b)); }
  unlink(k: string) { return this.change(() => { if (!unlink(this.desk, k)) throw Error("Not linked"); }); }
  move(k: string, to: string) {
    if (!(CIRCLES as readonly string[]).includes(to) || appOf(k) === "lark" || to === "work") throw Error("Work is what comes from Lark");
    this.name(k);
    return this.change(() => move(this.desk, k, to as Circle));
  }

  /** A sentence of the user's, or several. What is not plain is left out and handed back. */
  /** `known`: from a note to oneself, where a sentence may mean something else: only about people that are known, and all of it or nothing. */
  /** `chosen`: whose card is open, for a sentence that only says "them". */
  hear(text: string, known = false, chosen = ""): { undo?: string; noted: Heard[]; unclear: string[]; which?: Which } {
    const parts = text.split(/[。；;\n]|(?<=[^\d])\.(?=\s|$)|[，,](?=[^，,]{1,20}(?:是我|坐我|和我|跟我|的(?:抖音|小红书|微信)))/u).map((s) => s.trim()).filter(Boolean).slice(0, 20), noted: Heard[] = [], unclear: string[] = [];
    let undo: string | undefined, which: Which | undefined;
    try {
      undo = this.change(() => {
        for (const s of parts) {
          const names = this.naming(s, chosen, !known);
          if (names) { noted.push(...names.noted); which ??= names.which; continue; }
          const got = known && !this.about(s) ? undefined : this.one(s); if (got) noted.push(got); else unclear.push(s);
        }
        if (known && unclear.length > 0) throw new Mixed();
      }).undo;
    } catch (e) { if (!(e instanceof Mixed)) throw e; return { noted: [], unclear: parts }; }
    return { ...(noted.length ? { undo } : {}), noted, unclear, ...(which ? { which } : {}) };
  }
  /** What the user calls somebody, if that is what the sentence is about. */
  private naming(s: string, chosen: string, loose: boolean): { noted: Heard[]; which?: Which } | undefined {
    const at = /^(飞书|lark|feishu|微信|wechat)\s*(?:里|上|里面)?的?\s*(.+)$/iu.exec(s.trim()), app = at ? appNamed(at[1]!) : undefined;
    const known = (w: string) => { const a = this.find(clean(w), app); return a && a !== "several" ? a.key : undefined; }, got = namings(at ? at[2]! : s, known, loose);
    if (!got) return undefined;
    const all = got.list.map((x) => ({ ...x, key: x.who === "" ? chosen : known(x.who) ?? "" }));
    if (all.some((x) => x.key === "" || x.key === ME)) return undefined;
    const noted: Heard[] = [];
    let which: Which | undefined;
    for (const x of all) {
      const name = this.name(x.key);
      if (x.what === undefined) which ??= { key: x.key, name, text: x.nick };
      else if (x.what === "not") {
        if (appOf(x.key) === "lark") denyNick(this.desk, x.key, name, x.nick, this.now());
        else for (const n of apart(this.desk.db)) if (n.key === x.key && (n.what === "call" || n.what === "mention") && key(n.text) === key(x.nick)) this.put(x.key, n.what, "");
        noted.push({ name, what: "not", text: x.nick });
      } else { this.put(x.key, x.what, x.nick); noted.push({ name, what: x.what, text: x.nick }); }
    }
    return { noted, ...(which ? { which } : {}) };
  }
  /** Does the sentence begin with somebody who is known, or with "I"? */
  private about(s: string): boolean {
    const t = key(s.replace(/^(?:飞书|微信|抖音|小红书|微博|lark|feishu|wechat|discord)\s*(?:里|上|里面)?的?\s*/iu, ""));
    if (/^(?:我(?:调到|搬到|搬去|人在|常驻|是|做))/u.test(s)) return true;
    return this.names().some((n) => key(n).length >= 2 && t.startsWith(key(n)));
  }
  private names(): string[] { return [...this.contacts(), ...metIn(this.desk.db), ...traitsIn(this.desk.db), ...facts(this.desk), ...apart(this.desk.db), ...persons(this.desk.db).flatMap((p) => p.accounts)].map((x) => x.name).filter((n) => n !== "me"); }
  /** Those of that name, the ones from Lark first. */
  private find(name: string, app?: AppName): { key: string; name: string } | "several" | undefined {
    const want = key(name), seen = new Map<string, string>();
    for (const x of [...this.contacts(), ...metIn(this.desk.db).map((m) => ({ key: m.who, name: m.name })), ...traitsIn(this.desk.db).map((t) => ({ key: t.who, name: t.name })), ...facts(this.desk).map((f) => ({ key: f.who, name: f.name })), ...apart(this.desk.db), ...persons(this.desk.db).flatMap((p) => p.accounts)])
      if (x.key !== ME && key(x.name) === want && (app === undefined || appOf(x.key) === app)) seen.set(x.key, x.name);
    const work = [...seen].filter(([k]) => appOf(k) === "lark"), list = work.length ? work : [...seen];
    if (list.length === 0 && (app === undefined || app === "lark")) { // by what the user or others call them
      const who = meant(traitsIn(this.desk.db), name);
      if (who.length === 1) return { key: who[0]!, name: this.name(who[0]!) };
      if (who.length > 1) return "several";
    }
    return list.length === 0 ? undefined : list.length === 1 ? { key: list[0]![0], name: list[0]![1] } : "several";
  }
  private one(raw: string): Heard | undefined {
    const s = raw.replace(/[.!！。]+$/u, ""), at = /^(飞书|lark|feishu|微信|wechat|抖音|小红书|微博|discord)\s*(?:里|上|里面)?的?\s*(.+)$/iu, where = (x: string) => { const m = at.exec(x.trim()), app = m ? appNamed(m[1]!) : undefined; return { app, name: clean(app ? m![2]! : x) }; };
    let m = /^(.+?)\s*的\s*(抖音|小红书|微信|微博|discord|github)\s*(?:号|账号)?\s*(?:是|叫)\s*(.+)$/iu.exec(s) ?? /^(.+?)['’]s\s+(douyin|xiaohongshu|rednote|wechat|weibo|discord|github)(?:\s+(?:account|handle))?\s+is\s+(.+)$/iu.exec(s);
    if (m) {
      const who = where(m[1]!), a = this.find(who.name, who.app), app = appNamed(m[2]!)!, name = clean(m[3]!);
      if (!a || a === "several" || name.length > 60) return undefined;
      const b = this.find(name, app);
      if (b === "several") return undefined;
      link(this.desk, { app: appOf(a.key), key: a.key, name: a.name }, b ? { app, key: b.key, name: b.name } : { app, key: nameKey(app, name), name }, "said", this.now());
      return { name: a.name, what: "account", text: m[2]! + " " + name };
    }
    m = /^(.+?)\s*(?:是|就是)\s*我(?:的)?\s*(\S{1,8})$/u.exec(s) ?? /^(.+?)\s+is\s+my\s+(.{2,16})$/iu.exec(s) ?? /^(.+?)\s+es\s+mi\s+(.{2,16})$/iu.exec(s) ?? /^(.+?)\s*は\s*(?:私の)?\s*(.{1,6}?)(?:です|だ)$/u.exec(s);
    if (m) {
      const who = where(m[1]!), rel = clean(m[2]!), home = /^(?:妈妈|妈|母亲|爸爸|爸|父亲|姐姐|妹妹|哥哥|弟弟|老公|老婆|妻子|丈夫|女朋友|男朋友|儿子|女儿|爷爷|奶奶|外公|外婆|舅舅|阿姨|叔叔|家人|亲戚|朋友|同学|邻居|房东|教练|mother|mom|father|dad|sister|brother|wife|husband|son|daughter|friend|classmate|neighbou?r|landlord|coach|母|父|妻|夫|姉|妹|兄|弟|息子|娘|友だち|友達|いとこ|madre|padre|hermana|hermano|mujer|esposa|marido|hija|hijo|amigo|amiga|primo|prima|vecino|vecina)$/iu.test(rel);
      const work = /^(?:同事|老板|上级|领导|leader|下属|客户|供应商|boss|manager|colleague|client|customer|supplier|同僚|上司|部下|jefe|jefa|compañero|compañera|cliente|proveedor)$/iu.test(rel);
      if ((!home && !work) || !who.name || who.name.length > 30) return undefined;
      const a = this.find(who.name, who.app ?? (work ? "lark" : undefined));
      if (a === "several") return undefined;
      if (work) { if (!a || appOf(a.key) !== "lark") return undefined; setTag(this.desk, a.key, a.name, rel, true, this.now()); return { name: a.name, what: "relation", text: rel }; }
      // Private life: never onto the card for work, also when the name is known from there.
      const k = a && appOf(a.key) !== "lark" ? a.key : nameKey(who.app && who.app !== "lark" ? who.app : "wechat", who.name);
      setApart(this.desk, k, a?.name ?? who.name, "relation", rel, this.now());
      if (circleOf(this.desk, k) === "fans") move(this.desk, k, "life");
      return { name: a?.name ?? who.name, what: "relation", text: rel };
    }
    const near = /^(.+?)\s*(?:就)?坐(?:在)?我(?:的)?(?:对面|旁边|隔壁|后面|前面)$/u.exec(s) ?? /^(.+?)\s*(?:和|跟)我(?:在)?同?一(?:个|间)办公室$/u.exec(s) ?? /^(.+?)\s+(?:sits (?:opposite|next to) me|is in my office)$/iu.exec(s);
    const far = /^(.+?)\s*(?:和|跟)我不在(?:同)?一(?:个|间|处|起)?(?:办公室|地方|城市)?$/u.exec(s) ?? /^(.+?)\s+is not in my office$/iu.exec(s);
    const city = /^(.+?)\s*(?:调到|搬到|搬去|人在|常驻)\s*([\p{Script=Han}]{2,6}?)(?:了|工作|上班)?$/u.exec(s) ?? /^(.+?)\s+(?:moved to|works in|is based in)\s+([A-Z][\w ]{2,18})$/u.exec(s);
    const title = /^(.+?)\s*(?:是|做)\s*(.{2,20}?(?:leader|负责人|工程师|设计师|经理|总监|主管|测试|前端|后端|运营))$/iu.exec(s);
    const hit = near ?? far ?? city ?? title;
    if (!hit) return undefined;
    const who = where(hit[1]!), a = /^(?:我|me|I)$/i.test(who.name) ? { key: ME, name: "me" } : this.find(who.name, who.app);
    if (!a || a === "several") return undefined;
    const [what, value] = near ? ["near", "yes"] : far ? ["near", "no"] : city ? ["city", city[2]!] : ["title", title![2]!];
    if (appOf(a.key) !== "lark" && what !== "city") return undefined;
    try { this.put(a.key, what!, value!); } catch { return undefined; }
    return { name: a.name, what: what!, text: value! };
  }
}
export { CARES, TONES };
