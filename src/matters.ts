// What the user can look up again (docs/memory.md): matters, and the people, sessions, chats and notes that belong to them.
// Matters come from the daily reports. Kept here are only their titles, links with the reason for each, and what the user
// changed; no text of a message. It never leaves this Mac.
import { Database } from "bun:sqlite";
import { chmodSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { flat, hash, type Matter, type Report } from "./daily.ts";
import { secretive } from "./secretive.ts";

export type Circle = "work" | "life";
export type Kind = "person" | "session" | "chat" | "note" | "date" | "todo";
/** Why two things belong together. The app says it in the user's language. */
export type Why = "with" | "named" | "worked" | "asked" | "cited" | "agreed" | "said";
export interface Link { kind: Kind; ref: string; app: string; name: string; at: number; why: Why }
/** One day of a matter: what came of it then. */
export interface Step { at: number; /** What it was called that day. */ title: string; text: string; where: string; app: string; chat: string; session: string; sessionName: string }
export interface Thing { id: string; title: string; outcome: string; state: Matter["state"]; waits: string; circle: Circle; from: number; to: number; renamed: boolean }
export interface Folk { key: string; /** All their accounts. */ keys: string[]; name: string; /** What else they are called. */ names: string[]; about: string }
export interface Page { /** Path in the notes. */ path: string; title: string; text: string; at: number }
export interface Session { id: string; /** What the reports call it. */ address: string; title: string; dir: string; last: number }
/** A date or a to-do. chat: where it was agreed, as a link has it. */
export interface Item { kind: "date" | "todo"; ref: string; title: string; line: string; app: string; chat: string; at: number; circle?: Circle }
/** What may belong to a matter. The user says whether it does. */
export interface Maybe { kind: "matter" | "date" | "todo"; ref: string; title: string; line: string; at: number; /** number: the same pull request, issue or link. people, chat, session: shared. words: only the title is alike. */ why: "number" | "chat" | "session" | "person" | "words" }
export interface Sources {
  reports(): Report[];
  items?(): Item[];
  people(): Folk[];
  notes(): Page[];
  sessions(): Session[];
  /** Which sessions said something with these pieces in it, and how many of them. */
  said(pieces: string[]): Map<string, number>;
  /** Did this session say this, word for word? */
  mentions(address: string, text: string): boolean;
}
export type Hit = { kind: "matter" | Kind; ref: string; title: string; line: string; at: number; /** Only one word of the question fits: it may be something else. */ weak?: true };

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]+/gu;
const bare = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").normalize("NFC");
/** Words of scripts with spaces, and pairs of neighbouring characters of Chinese and Japanese, which have none. SQLite's own trigrams do not find a word of two characters. */
export function pieces(text: string): string[] {
  const t = text.normalize("NFKC").toLowerCase(), out: string[] = [];
  for (const [run] of t.matchAll(CJK)) { const c = [...run]; if (c.length === 1) out.push(run); for (let i = 0; i + 1 < c.length; i++) out.push(c[i]! + c[i + 1]!); }
  return [...out, ...(bare(t.replace(CJK, " ")).match(/[\p{L}\p{N}]+/gu) ?? [])];
}
/** They are in every question and tell nothing. */
const EMPTY = new Set(("the a an is was were are did do does of to for on in at and or it we i you my me our with about what who why how when which where that this happened decided " +
  "que el la los las de del en por quien con se un una y paso como cuando donde " +
  "什么 怎么 为什 多少 哪天 时候 是什 了什 后来 最后 那个 这个 我们 你们 他们 之前 上次 的事 怎样 来着 还是 是不 不是 有没 没有 可以 一下 事情 后怎 么定 么样 定的 " +
  "です ます した って どう うな なっ った の件 あの その この だっ").split(" "));
/** Pairs with such a character in them only join two words. */
const JOINS = /^(?:.*[的了吗呢吧啊谁哪么是在和跟就都也还把被让给我你他她它这那]|.*[はがをにのもへ])/u;
const asked = (q: string) => [...new Set(pieces(q))].filter((p) => !EMPTY.has(p) && !(PAIR.test(p) && JOINS.test(p)) && (p.length > 1 || CJK_ONE.test(p) || /\d/.test(p)));
const PAIR = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]{2}$/u;
const CJK_ONE = /^\p{Script=Han}$/u;
const MOST = 24;

export const memoryPath = (env: NodeJS.ProcessEnv): string => join(env.SHIKIGAMI_HOME || join(env.HOME ?? "", ".shikigami"), "oncall", "memory.sqlite");
type Row = { id: string; title: string; name: string | null; outcome: string; state: string; waits: string; circle: string; since: number; until: number };
const thing = (r: Row): Thing => ({ id: r.id, title: r.name ?? r.title, outcome: r.outcome, state: r.state as Matter["state"], waits: r.waits, circle: r.circle as Circle, from: r.since, to: r.until, renamed: r.name !== null });

export class Matters {
  readonly db: Database;
  private folk: Folk[] = [];
  private items: Item[] = [];
  private asOf = 0;
  constructor(path: string, private from: Sources) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    this.db = new Database(path);
    if (path !== ":memory:") chmodSync(path, 0o600);
    this.db.exec("pragma busy_timeout=5000; pragma journal_mode=wal; pragma secure_delete=on");
    // name: what the user calls it. cut: links they took away. gone: matters they had forgotten, by a hash only, so that they are not made again.
    this.db.exec(`create table if not exists matter(id text primary key, title text, name text, outcome text, state text, waits text, circle text, since integer, until integer);
      create table if not exists step(matter text, day text, at integer, v text, primary key(matter, day));
      create table if not exists link(matter text, kind text, ref text, app text, name text, at integer, why text, primary key(matter, kind, ref));
      create index if not exists link_ref on link(kind, ref);
      create table if not exists cut(matter text, kind text, ref text, primary key(matter, kind, ref)); create table if not exists gone(id text primary key);
      create table if not exists same(id text primary key, root text, title text, name text, at integer);
      create table if not exists marks(k text primary key, v text);
      create virtual table if not exists words using fts5(kind unindexed, ref unindexed, title, body, tokenize='unicode61')`);
    this.db.exec("insert into words(words, rank) values('secure-delete', 1)");
  }
  close(): void { this.db.close(); }
  private mark(k: string): string | undefined { return (this.db.query("select v from marks where k=?").get(k) as { v: string } | null)?.v; }
  private setMark(k: string, v: string): void { this.db.query("insert or replace into marks values(?,?)").run(k, v); }
  private index(kind: string, ref: string, title: string, body: string): void {
    this.unindex(kind, ref);
    this.db.query("insert into words values(?,?,?,?)").run(kind, ref, pieces(title).join(" "), pieces(body).join(" "));
  }
  private unindex(kind: string, ref: string): void { this.db.query("delete from words where kind=? and ref=?").run(kind, ref); }

  /** Takes in what changed since the last look. Nobody waits for an AI, and nothing runs while nobody looks. */
  sync(now = Date.now(), every = 60_000): void {
    if (this.asOf > 0 && now >= this.asOf && now - this.asOf < every) return;
    const reports = this.from.reports(), people = this.from.people().filter((p) => !secretive(p.name)), notes = this.from.notes().filter((n) => !secretive(n.path + "\n" + n.title)), items = (this.from.items?.() ?? []).filter((x) => !secretive(x.title + "\n" + x.line));
    this.db.transaction(() => {
      const changed = this.takeMatters(reports);
      this.takeList("person", people.map((p) => ({ ref: p.key, title: [p.name, ...p.names].join(" "), body: secretive(p.about) ? "" : p.about })));
      // A line with a password in it is not even indexed.
      const fresh = this.takeList("note", notes.map((n) => ({ ref: n.path, title: n.title, body: n.text.split("\n").filter((l) => !secretive(l)).join("\n") })));
      this.cite(notes, changed, fresh);
      const came = new Set<string>();
      for (const kind of ["date", "todo"] as const) for (const ref of this.takeList(kind, items.filter((x) => x.kind === kind).map((x) => ({ ref: x.ref, title: x.title, body: x.line })))) came.add(kind + " " + ref);
      this.agree(items, changed, came);
      const chats = this.db.query("select ref, max(name) name from link where kind='chat' and name<>'' group by ref").all() as { ref: string; name: string }[];
      // One with a person is found by the person.
      const called = new Set(people.flatMap((p) => [...p.keys, p.name, ...p.names]));
      this.takeList("chat", chats.filter((c) => !secretive(c.name) && !called.has(c.name) && !called.has(c.ref)).map((c) => ({ ref: c.ref, title: c.name, body: "" })), false);
    })();
    this.items = items;
    this.folk = people;
    this.asOf = now;
  }
  /** Of a list, those that changed; what is no longer in it goes. */
  private takeList(kind: Kind, list: { ref: string; title: string; body: string }[], links = true): Set<string> {
    const had = new Map(Object.entries(JSON.parse(this.mark(kind) ?? "{}") as Record<string, string>)), now: Record<string, string> = {}, fresh = new Set<string>();
    for (const x of list) { const h = now[x.ref] = hash(x.title + "\n" + x.body); if (had.get(x.ref) !== h) { this.index(kind, x.ref, x.title, x.body); fresh.add(x.ref); } }
    for (const ref of had.keys()) if (now[ref] === undefined) { this.unindex(kind, ref); if (links) this.db.query("delete from link where kind=? and ref=?").run(kind, ref); }
    if (fresh.size > 0 || had.size !== list.length) this.setMark(kind, JSON.stringify(now));
    return fresh;
  }
  private takeMatters(reports: Report[]): Set<string> {
    const had = JSON.parse(this.mark("reports") ?? "{}") as Record<string, string>, now: Record<string, string> = {}, changed = new Set<string>(), days = new Map<string, { day: string; m: Matter }[]>(), roots = this.roots();
    for (const r of reports) {
      const h = now[r.day] = hash(JSON.stringify(r.matters)), fresh = had[r.day] !== h;
      if (fresh) for (const { matter } of this.db.query("select matter from step where day=? or day glob ?").all(r.day, r.day + "#*") as { matter: string }[]) changed.add(matter);
      for (const m of r.matters) { const own = m.first ?? m.id, id = roots.get(own) ?? own; days.set(id, [...(days.get(id) ?? []), { day: r.day, m }]); if (fresh) changed.add(id); }
    }
    for (const id of changed) {
      const all = days.get(id), one = this.db.query("select 1 from gone where id=?").get(hash(id));
      this.db.query("delete from step where matter=?").run(id);
      this.db.query("delete from link where matter=? and why not in ('cited','agreed','said')").run(id);
      if (!all || one) { this.remove(id); continue; }
      all.sort((a, b) => a.day.localeCompare(b.day) || a.m.to - b.m.to);
      const last = all.at(-1)!.m, first = (all.find((x) => (x.m.first ?? x.m.id) === id) ?? all[0]!).m;
      this.db.query("insert into matter values(?,?,null,?,?,?,?,?,?) on conflict(id) do update set title=excluded.title, outcome=excluded.outcome, state=excluded.state, waits=excluded.waits, circle=excluded.circle, since=excluded.since, until=excluded.until")
        .run(id, first.title, last.outcome, last.state, last.waits ?? "", all.some((x) => x.m.life) ? "life" : "work", Math.min(...all.map((x) => x.m.from)), Math.max(...all.map((x) => x.m.to)));
      const taken = new Set<string>();
      for (const { day, m } of all) {
        // Matters that the user made one can have the same day.
        const key = taken.has(day) ? day + "#" + hash(m.id) : day;
        taken.add(key);
        this.db.query("insert or replace into step values(?,?,?,?)").run(id, key, m.to, JSON.stringify({ title: m.title, text: flat(m.outcome || m.title, 120), where: m.where, app: m.app, chat: m.chat, session: m.session, sessionName: m.sessionName }));
        if (m.who) this.link(id, { kind: "person", ref: m.who, app: m.app, name: m.name, at: m.to, why: "with" });
        for (const o of m.others) if (o.who) this.link(id, { kind: "person", ref: o.who, app: m.app, name: o.name, at: m.to, why: "named" });
        if (m.session) this.link(id, { kind: "session", ref: m.session, app: "", name: m.sessionName, at: m.to, why: "worked" });
        if (m.chat) this.link(id, { kind: "chat", ref: m.app + ":" + m.chat, app: m.app, name: m.where || m.name, at: m.to, why: "asked" });
      }
      this.words(id);
    }
    if (changed.size > 0 || Object.keys(had).length !== reports.length) this.setMark("reports", JSON.stringify(now));
    return changed;
  }
  private words(id: string): void {
    const t = this.get(id);
    const old = (this.db.query("select title from matter where id=?").get(id) as { title: string } | null)?.title ?? "";
    if (t) this.index("matter", id, t.title, [...new Set([old, ...this.parts(id).map((p) => p.title), ...this.steps(id).flatMap((s) => [s.title ?? "", s.text])]), ...this.links(id).map((l) => l.name), t.outcome, t.waits].join("\n"));
  }
  private link(matter: string, l: Link): void {
    if (this.db.query("select 1 from cut where matter=? and kind=? and ref=?").get(matter, l.kind, l.ref)) return;
    this.db.query("insert into link values(?,?,?,?,?,?,?) on conflict(matter, kind, ref) do update set at=excluded.at, name=case when excluded.name='' then name else excluded.name end").run(matter, l.kind, l.ref, l.app, l.name, l.at, l.why);
  }
  /** A note belongs to a matter that one of its sessions wrote about by the note's path. The same words are not enough. */
  private cite(notes: Page[], matters: ReadonlySet<string>, fresh: ReadonlySet<string>): void {
    const about = new Map<Page, Set<string>>(), has = (n: Page) => { let s = about.get(n); if (!s) about.set(n, s = new Set(pieces(n.title + "\n" + n.text))); return s; };
    for (const { id } of this.db.query("select id from matter").all() as { id: string }[]) {
      const again = matters.has(id), sessions = this.links(id).filter((l) => l.kind === "session"), words = new Set(asked(this.get(id)!.title));
      if (sessions.length === 0 || words.size === 0) continue;
      for (const n of notes) {
        if (!again && !fresh.has(n.path)) continue;
        // One session does many things: the note has to be about this one, too.
        const both = [...words].filter((w) => has(n).has(w)).length;
        const fits = both >= Math.max(2, Math.ceil(words.size * 0.6)) && sessions.some((s) => this.from.mentions(s.ref, n.path));
        if (fits) this.link(id, { kind: "note", ref: n.path, app: "", name: n.title, at: n.at, why: "cited" });
        else this.db.query("delete from link where matter=? and kind='note' and ref=?").run(id, n.path);
      }
    }
  }

  /** A date or a to-do belongs to a matter when it was agreed in the same chat and is about the same. */
  private agree(items: Item[], changed: ReadonlySet<string>, came: ReadonlySet<string>): void {
    for (const t of this.list()) {
      const chats = new Set(this.links(t.id).filter((l) => l.kind === "chat").map((l) => l.ref)), words = wordsOf(t.title);
      for (const x of items) {
        if (!changed.has(t.id) && !came.has(x.kind + " " + x.ref)) continue;
        if (chats.has(x.chat) && alike(words, wordsOf(x.title)) && Math.abs(x.at - t.to) < MONTH) this.link(t.id, { kind: x.kind, ref: x.ref, app: x.app, name: x.title, at: x.at, why: "agreed" });
        else this.db.query("delete from link where matter=? and kind=? and ref=? and why='agreed'").run(t.id, x.kind, x.ref);
      }
    }
  }
  /** Which matter the user made another one part of. */
  private roots(): Map<string, string> { return new Map((this.db.query("select id, root from same").all() as { id: string; root: string }[]).map((r) => [r.id, r.root])); }
  /** Those that are part of it, as they were called, the last one last. */
  parts(id: string): { id: string; title: string }[] { return this.db.query("select id, title from same where root=? order by at, rowid").all(id) as { id: string; title: string }[]; }
  /** Two matters are one. The first keeps its name; nothing of the other is lost. */
  merge(id: string, other: string, now = Date.now()): boolean {
    const a = this.get(id), b = this.get(other);
    if (!a || !b || id === other || a.circle !== b.circle) return false;
    this.db.transaction(() => {
      this.db.query("update same set root=? where root=?").run(id, other);
      this.db.query("insert or replace into same values(?,?,?,?,?)").run(other, id, b.title, b.renamed ? b.title : null, now);
      this.db.query("update or ignore link set matter=? where matter=? and why='said'").run(id, other);
      // Its own stay for the day it is taken out again.
      this.db.query("insert or ignore into cut select ?, kind, ref from cut where matter=? and not (kind='matter' and ref=?)").run(id, other, id);
      this.remove(other);
      this.setMark("reports", "{}");
    })();
    this.sync(now, 0);
    return true;
  }
  /** Takes one that was made part of it out again. */
  split(id: string, part: string, now = Date.now()): boolean {
    const was = this.db.query("select name from same where id=? and root=?").get(part, id) as { name: string | null } | null;
    if (!was) return false;
    this.db.transaction(() => {
      this.db.query("delete from same where id=?").run(part);
      // They are not proposed again.
      this.db.query("insert or ignore into cut values(?,'matter',?)").run(id, part);
      // Its name comes back with it; the rest is read from the reports.
      if (was.name !== null) this.db.query("insert or ignore into matter values(?,'',?,'','open','','work',0,0)").run(part, was.name);
      this.setMark("reports", "{}");
    })();
    this.sync(now, 0);
    this.db.query("delete from matter where title=''").run();
    return true;
  }
  /** What may belong to it: nothing that the user took away, and nothing of another side of life. */
  maybe(id: string): Maybe[] {
    const t = this.get(id);
    if (!t) return [];
    const words = wordsOf(t.title), own = this.links(id), body = [t.title, t.outcome, ...this.steps(id).map((s) => s.text)].join("\n"), numbers = numbersIn(body), out: (Maybe & { n: number })[] = [];
    const no = (kind: string, ref: string) => this.db.query("select 1 from cut where kind=? and ref=? and matter=?").get(kind, ref, id) !== null;
    const about = (l: readonly Link[], kind: Kind) => new Set(l.filter((x) => x.kind === kind).map((x) => (kind === "person" ? this.person(x.ref)?.key ?? x.ref : x.ref)));
    const mine = { session: about(own, "session"), chat: about(own, "chat"), person: about(own, "person") };
    for (const o of this.list()) {
      if (o.id === id || o.circle !== t.circle || no("matter", o.id) || this.db.query("select 1 from cut where kind='matter' and ref=? and matter=?").get(id, o.id)) continue;
      const theirs = this.links(o.id), shares = (["session", "chat", "person"] as const).find((k) => [...about(theirs, k)].some((x) => mine[k].has(x)));
      const number = [...numbersIn([o.title, o.outcome, ...this.steps(o.id).map((s) => s.text)].join("\n"))].some((x) => numbers.has(x)), near = alike(words, wordsOf(o.title));
      if ((number && (shares !== undefined || near)) || (near && shares !== undefined)) out.push({ kind: "matter", ref: o.id, title: o.title, line: o.outcome, at: o.to, why: number ? "number" : shares!, n: number ? 2 : 1 });
    }
    for (const x of this.items) {
      if (own.some((l) => l.kind === x.kind && l.ref === x.ref) || no(x.kind, x.ref) || (x.circle !== undefined && x.circle !== t.circle) || Math.abs(x.at - t.to) > MONTH) continue;
      if (alike(words, wordsOf(x.title))) out.push({ kind: x.kind, ref: x.ref, title: x.title, line: x.line, at: x.at, why: mine.chat.has(x.chat) ? "chat" : "words", n: 0 });
    }
    return out.sort((a, b) => b.n - a.n || b.at - a.at).slice(0, 4).map(({ n: _n, ...x }) => x);
  }
  /** The user's answer to that. */
  settle(id: string, kind: string, ref: string, yes: boolean): boolean {
    if (kind === "matter") {
      if (!this.get(id) || !this.get(ref)) return false;
      if (yes) return this.merge(id, ref);
    } else {
      const x = this.items.find((i) => i.kind === kind && i.ref === ref);
      if (!x || !this.get(id)) return false;
      if (yes) { this.db.query("delete from cut where matter=? and kind=? and ref=?").run(id, kind, ref); this.link(id, { kind: x.kind, ref, app: x.app, name: x.title, at: x.at, why: "said" }); this.words(id); return true; }
    }
    this.db.query("insert or ignore into cut values(?,?,?)").run(id, kind, ref);
    return true;
  }

  get(id: string): Thing | undefined { const r = this.db.query("select * from matter where id=?").get(id) as Row | null; return r ? thing(r) : undefined; }
  steps(id: string): Step[] { return (this.db.query("select at, v from step where matter=? order by day").all(id) as { at: number; v: string }[]).map((r) => ({ at: r.at, ...(JSON.parse(r.v) as Omit<Step, "at">) })); }
  links(id: string): Link[] { return this.db.query("select kind, ref, app, name, at, why from link where matter=? order by at desc, rowid").all(id) as Link[]; }
  /** Newest first; with a key only those of that person, whichever of their accounts it was, or of that chat. */
  list(who?: string): Thing[] {
    if (who === undefined) return (this.db.query("select * from matter order by until desc").all() as Row[]).map(thing);
    if (this.db.query("select 1 from link where kind='chat' and ref=?").get(who)) return (this.db.query("select * from matter where id in (select matter from link where kind='chat' and ref=?) order by until desc").all(who) as Row[]).map(thing);
    const keys = this.folk.find((p) => p.keys.includes(who))?.keys ?? [who];
    return (this.db.query("select * from matter where id in (select matter from link where kind='person' and ref in (" + keys.map(() => "?").join(",") + ")) order by until desc").all(...keys) as Row[]).map(thing);
  }
  session(address: string): Session | undefined { return this.from.sessions().find((x) => x.address === address); }
  person(key: string): Folk | undefined { return this.folk.find((p) => p.keys.includes(key)); }

  /** The user's word, which no later look changes. */
  rename(id: string, name: string): boolean {
    const n = flat(name, 60);
    if (secretive(n) || this.db.query("update matter set name=? where id=?").run(n === "" ? null : n, id).changes === 0) return false;
    this.words(id);
    return true;
  }
  unlink(id: string, kind: string, ref: string): boolean {
    if (this.db.query("delete from link where matter=? and kind=? and ref=?").run(id, kind, ref).changes === 0) return false;
    this.db.query("insert or ignore into cut values(?,?,?)").run(id, kind, ref);
    this.words(id);
    return true;
  }
  /** Takes it out for good. The daily report it was in stays as it is. */
  forget(id: string): boolean {
    if (!this.get(id)) return false;
    this.db.transaction(() => {
      for (const x of [id, ...this.parts(id).map((p) => p.id)]) this.db.query("insert or ignore into gone values(?)").run(hash(x));
      this.db.query("delete from same where root=?").run(id);
      this.db.query("delete from cut where matter=? or (kind='matter' and ref=?)").run(id, id);
      this.remove(id);
    })();
    // Until then the text is still in the file beside the database.
    this.db.query("pragma wal_checkpoint(TRUNCATE)").all();
    return true;
  }
  private remove(id: string): void {
    for (const t of ["step", "link"]) this.db.query("delete from " + t + " where matter=?").run(id);
    this.db.query("delete from matter where id=?").run(id);
    this.unindex("matter", id);
  }

  /** The best first. Nothing where only a word or two of the question fit. */
  search(question: string, most = 12): Hit[] {
    const q = asked(question).slice(0, MOST);
    if (q.length === 0) return [];
    const quoted = (p: string) => '"' + p.replaceAll('"', "") + '"', need = Math.min(2, q.length);
    const rows = this.db.query("select kind, ref, title, body, bm25(words,0,0,3,1) s from words where words match ? order by s limit 60").all(q.map(quoted).join(" OR ")) as { kind: Hit["kind"]; ref: string; title: string; body: string; s: number }[];
    const count = (r: { title: string; body: string }) => { const has = new Set((r.title + " " + r.body).split(" ")), n = q.filter((p) => has.has(p)).length; return { n, called: r.title.split(" ").filter((p) => q.includes(p)).length }; };
    // Somebody or something called by name is found whatever else is asked.
    const close = rows.filter((r) => r.s <= rows[0]!.s * 0.3), sure = close.filter((r) => { const c = count(r); return c.n >= need || c.called > 0 || q.some((p) => p.length >= 4 && r.body.split(" ").includes(p)); });
    const weak = sure.length === 0, good = weak ? close.slice(0, 3) : sure;
    const notes = new Map(this.from.notes().map((n) => [n.path, n])), out: Hit[] = [];
    for (const r of good) {
      if (r.kind === "matter") { const t = this.get(r.ref)!; out.push({ kind: "matter", ref: t.id, title: t.title, line: t.outcome, at: t.to }); }
      else if (r.kind === "person") { const p = this.person(r.ref); if (p) out.push({ kind: "person", ref: p.key, title: p.name, line: secretive(p.about) ? "" : flat(p.about, 120), at: 0 }); }
      else if (r.kind === "chat") { const l = this.list(r.ref); if (l[0]) out.push({ kind: "chat", ref: r.ref, title: (this.db.query("select name from link where kind='chat' and ref=? and name<>'' limit 1").get(r.ref) as { name: string } | null)?.name ?? r.ref, line: l.slice(0, 2).map((t) => t.title).join(" · "), at: l[0].to }); }
      else if (r.kind === "date" || r.kind === "todo") { const x = this.items.find((i) => i.kind === r.kind && i.ref === r.ref); if (x) out.push({ kind: x.kind, ref: x.ref, title: x.title, line: x.line, at: x.at }); }
      else { const n = notes.get(r.ref); if (n) out.push({ kind: "note", ref: n.path, title: n.title, line: bestLine(n.text, q), at: n.at }); }
    }
    if (weak) for (const h of out) h.weak = true;
    const said = this.from.said(q);
    const sessions = this.from.sessions().map((s) => { const own = new Set(pieces(s.title)); return { s, n: Math.max(said.get(s.id) ?? 0, q.filter((p) => own.has(p)).length), named: q.filter((p) => own.has(p)).length }; })
      .filter((x) => x.n >= Math.ceil(q.length * 0.7)).sort((a, b) => b.named - a.named || b.n - a.n || b.s.last - a.s.last).slice(0, 5);
    for (const { s } of sessions) out.push({ kind: "session", ref: s.id, title: s.title, line: "", at: s.last });
    return out.slice(0, most);
  }
}
const MONTH = 30 * 86_400_000;
const wordsOf = (title: string) => new Set(asked(title));
/** Most of the shorter one is in the other, and more than one word. */
const alike = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean => { const n = [...a].filter((x) => b.has(x)).length; return n >= Math.max(2, Math.ceil(Math.min(a.size, b.size) * 0.6)); };
/** Pull requests, issues, bugs and links: what is written for one thing only. */
const numbersIn = (text: string) => new Set([...text.matchAll(/#\d{2,}|\b[A-Z][A-Z0-9]+-\d+\b|https?:\/\/[^\s，。）)]+/g)].map((m) => m[0]));
/** The line of a note that says most of what was asked, never one with a password in it. */
function bestLine(text: string, q: readonly string[]): string {
  let best = "", most = 0;
  for (const raw of text.split("\n")) {
    const line = raw.replace(/^[#>\-*\s]+/, "").trim();
    if (line === "" || secretive(line)) continue;
    const has = new Set(pieces(line)), n = q.filter((p) => has.has(p)).length;
    if (n > most) { most = n; best = line; }
  }
  return flat(best, 120);
}
