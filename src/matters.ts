// What the user can look up again (docs/memory.md): matters, and the people, sessions, chats and notes that belong to them.
// Matters come from the daily reports. Kept here are only their titles, links with the reason for each, and what the user
// changed; no text of a message. It never leaves this Mac.
import { Database } from "bun:sqlite";
import { chmodSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { flat, hash, type Matter, type Report } from "./daily.ts";
import { secretive } from "./secretive.ts";

export type Circle = "work" | "life";
export type Kind = "person" | "session" | "chat" | "note" | "date";
/** Why two things belong together. The app says it in the user's language. */
export type Why = "with" | "named" | "worked" | "asked" | "cited" | "agreed" | "about";
export interface Link { kind: Kind; ref: string; app: string; name: string; at: number; why: Why }
/** One day of a matter: what came of it then. */
export interface Step { at: number; text: string; where: string; app: string; chat: string; session: string; sessionName: string }
export interface Thing { id: string; title: string; outcome: string; state: Matter["state"]; waits: string; circle: Circle; from: number; to: number; renamed: boolean }
export interface Folk { key: string; /** All their accounts. */ keys: string[]; name: string; /** What else they are called. */ names: string[]; about: string }
export interface Page { /** Path in the notes. */ path: string; title: string; text: string; at: number }
export interface Session { id: string; /** What the reports call it. */ address: string; title: string; dir: string; last: number }
/** A date that was agreed on. chat: where, as a link has it. who: the name of whoever said it, empty for the user. */
export interface Agreed { id: string; title: string; line: string; app: string; chat: string; at: number; who?: string; /** When it is over. */ until?: number }
export interface Sources {
  reports(): Report[];
  dates?(): Agreed[];
  /** Matters that the user said are not over, by their ID, and when they said so. */
  kept?(): Map<string, number>;
  people(): Folk[];
  notes(): Page[];
  sessions(): Session[];
  /** Which sessions said something with these pieces in it, and how many of them. */
  said(pieces: string[]): Map<string, number>;
  /** Did this session say this, word for word? */
  mentions(address: string, text: string): boolean;
}
export type Hit = { kind: "matter" | Exclude<Kind, "chat">; ref: string; title: string; line: string; at: number; /** Only one word of the question fits: it may be something else. */ weak?: true };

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
export const asked = (q: string) => [...new Set(pieces(q))].filter((p) => !EMPTY.has(p) && !(PAIR.test(p) && JOINS.test(p)) && (p.length > 1 || CJK_ONE.test(p) || /\d/.test(p)));
const PAIR = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]{2}$/u;
const CJK_ONE = /^\p{Script=Han}$/u;
const MOST = 24;

export const memoryPath = (env: NodeJS.ProcessEnv): string => join(env.SHIKIGAMI_HOME || join(env.HOME ?? "", ".shikigami"), "oncall", "memory.sqlite");
type Row = { id: string; title: string; name: string | null; outcome: string; state: string; waits: string; circle: string; since: number; until: number };
const thing = (r: Row): Thing => ({ id: r.id, title: r.name ?? r.title, outcome: r.outcome, state: r.state as Matter["state"], waits: r.waits, circle: r.circle as Circle, from: r.since, to: r.until, renamed: r.name !== null });

export class Matters {
  readonly db: Database;
  private folk: Folk[] = [];
  private dates: Agreed[] = [];
  private kept = new Map<string, number>();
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
    if (this.asOf > 0 && now - this.asOf < every) return;
    const reports = this.from.reports(), people = this.from.people().filter((p) => !secretive(p.name)), notes = this.from.notes().filter((n) => !secretive(n.path + "\n" + n.title)), dates = (this.from.dates?.() ?? []).filter((d) => !secretive(d.title + "\n" + d.line));
    this.db.transaction(() => {
      const changed = this.takeMatters(reports);
      this.takeList("person", people.map((p) => ({ ref: p.key, title: [p.name, ...p.names].join(" "), body: secretive(p.about) ? "" : p.about })));
      // A line with a password in it is not even indexed.
      const fresh = this.takeList("note", notes.map((n) => ({ ref: n.path, title: n.title, body: n.text.split("\n").filter((l) => !secretive(l)).join("\n") })));
      this.cite(notes, changed, fresh);
      const came = this.takeList("date", dates.map((d) => ({ ref: d.id, title: d.title, body: d.line })));
      if (changed.size > 0 || came.size > 0 || this.mark("agree") !== AGREE) { this.agree(dates, people); this.setMark("agree", AGREE); }
    })();
    this.folk = people;
    this.dates = dates;
    this.kept = this.from.kept?.() ?? new Map();
    this.asOf = now;
  }
  /** Of a list, those that changed; what is no longer in it goes. */
  private takeList(kind: Kind, list: { ref: string; title: string; body: string }[]): Set<string> {
    const had = new Map(Object.entries(JSON.parse(this.mark(kind) ?? "{}") as Record<string, string>)), now: Record<string, string> = {}, fresh = new Set<string>();
    for (const x of list) { const h = now[x.ref] = hash(x.title + "\n" + x.body); if (had.get(x.ref) !== h) { this.index(kind, x.ref, x.title, x.body); fresh.add(x.ref); } }
    for (const ref of had.keys()) if (now[ref] === undefined) { this.unindex(kind, ref); this.db.query("delete from link where kind=? and ref=?").run(kind, ref); }
    if (fresh.size > 0 || had.size !== list.length) this.setMark(kind, JSON.stringify(now));
    return fresh;
  }
  private takeMatters(reports: Report[]): Set<string> {
    const had = JSON.parse(this.mark("reports") ?? "{}") as Record<string, string>, now: Record<string, string> = {}, changed = new Set<string>(), days = new Map<string, { day: string; m: Matter }[]>();
    for (const r of reports) {
      const h = now[r.day] = hash(JSON.stringify(r.matters)), fresh = had[r.day] !== h;
      if (fresh) for (const { matter } of this.db.query("select matter from step where day=?").all(r.day) as { matter: string }[]) changed.add(matter);
      for (const m of r.matters) { const id = m.first ?? m.id; days.set(id, [...(days.get(id) ?? []), { day: r.day, m }]); if (fresh) changed.add(id); }
    }
    for (const id of changed) {
      const all = days.get(id), one = this.db.query("select 1 from gone where id=?").get(hash(id));
      this.db.query("delete from step where matter=?").run(id);
      this.db.query("delete from link where matter=? and why<>'cited'").run(id);
      if (!all || one) { this.remove(id); continue; }
      const last = all.at(-1)!.m, first = all[0]!.m;
      this.db.query("insert into matter values(?,?,null,?,?,?,?,?,?) on conflict(id) do update set title=excluded.title, outcome=excluded.outcome, state=excluded.state, waits=excluded.waits, circle=excluded.circle, since=excluded.since, until=excluded.until")
        .run(id, first.title, last.outcome, last.state, last.waits ?? "", all.some((x) => x.m.life) ? "life" : "work", first.from, last.to);
      for (const { day, m } of all) {
        this.db.query("insert or replace into step values(?,?,?,?)").run(id, day, m.to, JSON.stringify({ text: flat(m.outcome || m.title, 120), where: m.where, app: m.app, chat: m.chat, session: m.session, sessionName: m.sessionName }));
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
    if (t) this.index("matter", id, t.title, [old, ...this.steps(id).map((s) => s.text), ...this.links(id).map((l) => l.name), t.outcome, t.waits].join("\n"));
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

  /** A date belongs to a matter that it is about, whichever chat it was agreed in. In a chat of the matter, or from
   * somebody who is in it, two words of it are enough; from anywhere else it takes most of them. Words that are in many
   * matters say little. Of several matters only those that fit best get it. */
  private agree(dates: readonly Agreed[], people: readonly Folk[]): void {
    this.db.query("delete from link where kind='date'").run();
    const called = new Map(people.flatMap((p) => p.keys.map((k) => [k, [p.name, ...p.names]] as const))), often = new Map<string, number>();
    const all = this.list().map((t) => {
      const links = this.links(t.id), first = (this.db.query("select title from matter where id=?").get(t.id) as { title: string }).title;
      const title = new Set(asked(t.title + "\n" + first)), whole = new Set([...title, ...asked(this.steps(t.id).map((s) => s.text).join("\n"))]);
      for (const w of whole) often.set(w, (often.get(w) ?? 0) + 1);
      return { t, title, whole, chats: new Set(links.filter((l) => l.kind === "chat").map((l) => l.ref)), names: new Set(links.filter((l) => l.kind === "person").flatMap((l) => [l.name, ...(called.get(l.ref) ?? [])])) };
    });
    const weigh = (words: Iterable<string>) => { let n = 0; for (const w of words) n += Math.log(1 + all.length / (often.get(w) ?? 1)); return n; };
    for (const d of dates) {
      const words = asked(d.title), full = weigh(words), fits: { id: string; near: boolean; score: number }[] = [];
      for (const x of all) {
        if (d.at < x.t.from - MONTH || d.at > x.t.to + MONTH) continue;
        const near = x.chats.has(d.chat) || (!!d.who && x.names.has(d.who)), own = words.filter((w) => x.title.has(w)), any = words.filter((w) => x.whole.has(w));
        const score = own.length === 0 ? 0 : Math.max(weigh(own) / Math.min(full, weigh(x.title)), weigh(any) / full);
        // Two pairs of Chinese characters may be one word of three, such as "review meeting": elsewhere that is too little.
        if (near ? (any.length >= 2 && score >= 0.6) || (apart(any) >= 2 && score >= 0.35) : (any.length >= 3 || own.filter((w) => !PAIR.test(w)).length >= 2) && score >= 0.7) fits.push({ id: x.t.id, near, score });
      }
      const near = fits.some((f) => f.near), best = Math.max(...fits.filter((f) => f.near === near).map((f) => f.score));
      for (const f of fits) if (f.near === near && f.score >= best * 0.8) this.link(f.id, { kind: "date", ref: d.id, app: d.app, name: d.title, at: d.at, why: this.db.query("select 1 from link where matter=? and kind='chat' and ref=?").get(f.id, d.chat) ? "agreed" : "about" });
    }
  }

  get(id: string): Thing | undefined { const r = this.db.query("select * from matter where id=?").get(id) as Row | null; return r ? thing(r) : undefined; }
  steps(id: string): Step[] { return (this.db.query("select at, v from step where matter=? order by day").all(id) as { at: number; v: string }[]).map((r) => ({ at: r.at, ...(JSON.parse(r.v) as Omit<Step, "at">) })); }
  links(id: string): Link[] { return this.db.query("select kind, ref, app, name, at, why from link where matter=? order by at desc, rowid").all(id) as Link[]; }
  /** Newest first; with a key only those of that person, whichever of their accounts it was. */
  list(who?: string): Thing[] {
    if (who === undefined) return (this.db.query("select * from matter order by until desc").all() as Row[]).map(thing);
    const keys = this.folk.find((p) => p.keys.includes(who))?.keys ?? [who];
    return (this.db.query("select * from matter where id in (select matter from link where kind='person' and ref in (" + keys.map(() => "?").join(",") + ")) order by until desc").all(...keys) as Row[]).map(thing);
  }
  /** Nothing was heard of it for long. That is not an end: it only stands further down. What waits for the user stays much
   * longer, and what has a date ahead is on its way. */
  quiet(t: Thing, now = Date.now()): boolean {
    if (t.state === "done" || now - Math.max(t.to, this.kept.get(t.id) ?? 0) < (t.waits === "me" ? MONTH : WEEK)) return false;
    return !this.links(t.id).some((l) => l.kind === "date" && (this.dates.find((d) => d.id === l.ref)?.until ?? 0) > now);
  }
  /** The newest first, and after all of them those that are quiet. */
  ranked(who?: string, now = Date.now()): (Thing & { quiet: boolean })[] {
    return this.list(who).map((t) => ({ ...t, quiet: this.quiet(t, now) })).sort((a, b) => Number(a.quiet) - Number(b.quiet));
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
    this.db.transaction(() => { this.db.query("insert or ignore into gone values(?)").run(hash(id)); this.remove(id); })();
    // Until then the text is still in the file beside the database.
    this.db.query("pragma wal_checkpoint(TRUNCATE)").all();
    return true;
  }
  private remove(id: string): void {
    for (const t of ["step", "link", "cut"]) this.db.query("delete from " + t + " where matter=?").run(id);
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
      else if (r.kind === "date") { const d = this.dates.find((x) => x.id === r.ref); if (d) out.push({ kind: "date", ref: d.id, title: d.title, line: d.line, at: d.at }); }
      else if (r.kind === "person") { const p = this.person(r.ref); if (p) out.push({ kind: "person", ref: p.key, title: p.name, line: secretive(p.about) ? "" : flat(p.about, 120), at: 0 }); }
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
const WEEK = 7 * 86_400_000, MONTH = 30 * 86_400_000;
/** How many words of their own the pieces make: neighbouring pairs of characters are one. */
const apart = (list: readonly string[]): number => list.filter((w) => !(PAIR.test(w) && list.some((v) => v !== w && PAIR.test(v) && [...v][1] === [...w][0]))).length;
/** How dates are given to matters: another value has it done anew. */
const AGREE = "2";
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
