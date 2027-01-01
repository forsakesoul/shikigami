// What the assistant answers a question with. Whether a chat is covered, who waits, what was done on a day, who somebody is
// and what will be asked when are looked up here, and no AI is asked. For how far a matter is, and how to use Shikigami, an AI
// puts one or a few sentences together from what was found. It has read what others wrote, so it can only give back text and
// the numbers of what it took it from: nothing is done by it, and the next sentence is understood without it (assistant.ts).
import GUIDE_EN from "../../docs/guide.md" with { type: "text" };
import GUIDE_ZH from "../../docs/guide.zh-CN.md" with { type: "text" };
import MEMORY_EN from "../../docs/memory.md" with { type: "text" };
import MEMORY_ZH from "../../docs/memory.zh-CN.md" with { type: "text" };
import ONCALL_EN from "../../docs/oncall.md" with { type: "text" };
import ONCALL_ZH from "../../docs/oncall.zh-CN.md" with { type: "text" };
import type { Asker } from "../confined.ts";
import { after, clean, dailyPath, dayAt, flat, grounded, Ledger, numbers, speak } from "../daily.ts";
import { isChatApp, localeOf, type ChatApp, type Locale } from "../i18n.ts";
import { Matters, memoryPath, type Hit } from "../matters.ts";
import { asked, pieces, weigher } from "../pieces.ts";
import { History, type Doing } from "../sessions/history.ts";
import { cardOf, traitsIn } from "./lark/card.ts";
import { addImpression, whoIs } from "./lark/impression.ts";
import { leftIn } from "./lark/left.ts";
import type { AppSession, DailyPage } from "./lark/oncall-app.ts";
import type { Desk } from "./lark/oncall.ts";
import { appOf } from "./lark/people.ts";
import { bare, like } from "./named.ts";
import { dailyPage } from "./oncall-daily.ts";
import { answer, folk, sourcesOf } from "./oncall-memory.ts";
import type { Day, Look, Part, Row, Step, Thing } from "./talk.ts";

/** Rows of a list, and how long an app may look for a name. */
const SHOWN = 10, FIND_MS = 15_000;
/** Does a piece of work and writes down that it is under way. late: it came to no end. */
export type Under = <T>(s: Pick<Step, "do" | "app" | "name">, work: () => Promise<T>, late?: (x: T) => boolean) => Promise<T>;
export interface Question { act: "waiting" | "covered" | Look | "matter" | "day" | "due" | "help" | "session" | "work"; who?: string; nth?: number; app?: ChatApp; day?: Day }
/** Where the answers come from, besides on-call itself. */
export interface Sources { matters(): Matters; daily: Pick<DailyPage, "view">; doing(id: string): Doing | undefined }
export function sources(desk: Desk, env: NodeJS.ProcessEnv = process.env): Sources {
  let history: History | undefined;
  const past = () => (history ??= new History()), from = sourcesOf(() => desk, env, past);
  return { matters: () => new Matters(memoryPath(env), from), daily: dailyPage(() => desk, () => new Ledger(dailyPath(env))), doing: (id) => past().doing(id) };
}

type Chat = Thing & { state: string; scope: string; until?: string; sessionName?: string; followed?: boolean };
type Found = Thing & { state: string };
type State = { chats?: Chat[]; waiting?: (Thing & { idle?: string })[]; apps?: { app: ChatApp; connected: boolean; state: string }[]; follow?: { name: string; app: ChatApp; what: string; state: string; due?: string }[] };
export const thing = ({ id, app, name }: Thing): Thing => ({ id, app, name });
const named = (t: { name: string }) => [t.name];
export const on = (c: { state: string }): boolean => c.state === "covered" || c.state === "stuck";

export class Answers {
  constructor(private desk: Desk, private s: AppSession, private ask: Asker, private now: () => number, private from: () => Sources, private step: Under = (_, work) => work()) {}
  /** What the apps found for this sentence: several things in it are often about the same group. */
  private searched = new Map<string, Promise<{ got: Found[]; late: boolean }>>();
  fresh(): void { this.searched.clear(); }
  private get state(): State { return this.s.state() as State; }
  private get lang(): Locale { return localeOf(this.desk.get("locale")); }
  private desks(app?: ChatApp): Desk[] { return [this.desk, ...this.desk.others].filter((d) => d.plan() && (app === undefined || d.app === app)); }
  private get apps(): ChatApp[] { return [...new Set(this.desks().map((d) => d.app))]; }

  /** last: the one thing that the answer before was about, for "who is that?". */
  async to(q: Question, said: string, last?: Thing): Promise<Part[]> {
    const who = q.who ?? "";
    switch (q.act) {
      case "waiting": {
        const all = like0((this.state.waiting ?? []).filter((w) => !w.idle && (q.app === undefined || w.app === q.app)), who);
        const at = q.app ? this.app(q.app) : undefined;
        return [at?.is === "unlinked" ? at : { kind: "waiting", things: all.slice(0, SHOWN).map(thing), total: all.length, ...(who ? { name: who } : {}), ...(q.app ? { apps: [q.app] } : {}) }];
      }
      case "session": case "work": return (who ? await this.covered(who, q.app) : last ? [this.about(last)] : [{ kind: "which" } as const]).map((p) => (["state", "pick", "missing"].includes(p.kind) ? { ...p, want: q.act === "work" ? "work" : "open" } : p));
      case "covered": return who ? this.covered(who, q.app) : q.app ? [this.app(q.app)] : last ? [this.about(last)] : [{ kind: "which" }];
      case "person": return who ? this.person(who, q.app) : last ? [this.card(last)] : [{ kind: "which" }];
      case "matter": return who ? this.step({ do: "matter", name: who }, () => this.matter(who, said)) : [{ kind: "which" }];
      case "day": return [this.day(q.day ?? "today", who)];
      case "due": {
        const all = like0((this.state.follow ?? []).filter((f) => f.state !== "done" && (q.app === undefined || f.app === q.app)), who).sort((a, b) => (a.due ?? "").localeCompare(b.due ?? ""));
        return [{ kind: "due", total: all.length, ...(who ? { name: who } : {}), rows: all.slice(0, SHOWN).map((f) => ({ title: f.name, line: flat(f.what, 80), app: f.app, ...(f.due ? { at: f.due } : {}) })) }];
      }
      case "help": return this.step({ do: "help" }, () => this.help(said, who));
    }
  }
  /** One that the user picked. */
  one(act: Look, t: Thing): Part { return act === "person" ? this.card(t) : this.about(t); }

  // ---- covered or not ----

  private flags(app: ChatApp) {
    const all = this.desks(app);
    return { ...(all.some((d) => d.get("paused")) ? { paused: true as const } : {}), ...(all.some((d) => d.trial()) ? { trial: true as const } : {}) };
  }
  private app(app: ChatApp): Part {
    const s = this.state, x = s.apps?.find((a) => a.app === app), chats = (s.chats ?? []).filter((c) => c.app === app && on(c)), base = { kind: "app" as const, apps: [app] };
    if (!x?.connected) return { ...base, is: "unlinked" };
    return { ...base, is: this.desks(app).some((d) => d.plan().allSince > 0) ? "all" : chats.length > 0 ? "some" : "none", things: chats.slice(0, SHOWN).map(thing), total: chats.length, ...(x.state === "signin" || x.state === "trouble" ? { why: x.state } : {}), ...this.flags(app) };
  }
  /** found: as the search of its app says, where on-call has nothing to do with it. */
  private about(t: Thing, found?: Found): Part {
    const c = this.state.chats?.find((x) => x.id === t.id && x.app === t.app), is = c ? (c.state === "covered" && c.followed ? "session" : c.state) : found?.state === "covered" ? "covered" : "off";
    return { kind: "state", things: [thing(t)], is, ...(is === "session" && c?.sessionName ? { by: c.sessionName } : {}), ...(c?.until ? { until: c.until } : {}), ...(is === "off" || is === "held" ? { act: "cover" as const, state: "open" as const } : {}), ...this.flags(t.app) };
  }
  private async covered(who: string, app?: ChatApp): Promise<Part[]> {
    const at = app ? this.app(app) : undefined;
    if (at?.is === "unlinked") return [at];
    const rows = like((this.state.chats ?? []).filter((c) => app === undefined || c.app === app), who, named), { found, silent } = rows.length > 0 ? { found: [], silent: [] } : await this.look(who, app ? [app] : this.apps);
    const hits: (Thing & { state?: string })[] = rows.length > 0 ? rows : found;
    // Where one did not answer, there may be another of that name.
    const unsure = silent.length ? { silent } : {};
    if (hits.length === 1) return [{ ...this.about(hits[0]!, found[0]), ...unsure }];
    if (hits.length > 1) return [{ kind: "pick", act: "covered", name: who, things: hits.slice(0, SHOWN).map((t) => ({ ...thing(t), is: t.state === "covered" || t.state === "stuck" ? "covered" : "off" })), total: hits.length, state: "open", ...unsure }];
    const missing: Part = { kind: "missing", act: "covered", name: who, apps: app ? [app] : this.apps, ...unsure };
    // "No, nobody there" comes first. A group of that name in another app is worth a word: it may be the one that was meant.
    const elsewhere = app ? like(this.state.chats ?? [], who, named) : [];
    return [...(at?.is === "none" ? [at] : []), missing, ...(elsewhere.length === 1 ? [this.about(elsewhere[0]!)] : [])];
  }
  /** Asks the apps for chats by a name; silent are those that gave no answer. */
  async look(who: string, apps: ChatApp[]): Promise<{ found: Found[]; silent: ChatApp[] }> {
    const silent = new Set<ChatApp>(), end = Bun.sleep(FIND_MS).then(() => undefined);
    const ask = async (q: string) => (await Promise.all(apps.map(async (app) => { const { got, late } = await this.search(app, q, who, end); if (late) silent.add(app); return got; }))).flat();
    const hits = async (q: string) => { const seen = new Set<string>(); return like(await ask(q), who, named).filter((t) => !seen.has(t.app + t.id) && seen.add(t.app + t.id)); };
    const found = await hits(who), word = who.split(/[^\p{L}\p{N}]+/u).sort((a, b) => b.length - a.length)[0] ?? "";
    // An app may not find "wechat-use" by "wechat use".
    return { found: found.length > 0 || word === "" || word === who.trim() ? found : await hits(word), silent: [...silent] };
  }
  private search(app: ChatApp, q: string, name: string, end: Promise<undefined>): Promise<{ got: Found[]; late: boolean }> {
    const key = app + "\n" + q, had = this.searched.get(key);
    if (had) return had;
    const looking = this.step({ do: "find", app, name }, async () => {
      const got = await Promise.race([this.s.seek(app, q).catch(() => undefined), end]);
      return { got: got ?? [], late: got === undefined };
    }, (x) => x.late);
    this.searched.set(key, looking);
    return looking;
  }

  // ---- people ----

  private card(t: Thing): Part {
    const all = folk(this.desk, this.lang), f = all.find((p) => p.keys.includes(t.id)) ?? like(all, t.name, (p) => [p.name, ...p.names])[0], traits = traitsIn(this.desk.db), gone = leftIn(this.desk.db);
    const part = (what: "team" | "title") => f?.keys.map((k) => cardOf(traits, k, this.now())[what]).find((x) => x?.sure)?.text;
    const team = [part("team"), part("title")].filter(Boolean).join(" · ");
    return { kind: "person", things: [{ ...thing(t), ...(f ? { id: f.key, name: f.name } : {}) }], ...(team ? { by: team } : {}), ...(f?.about ? { text: f.about } : {}), ...(f?.keys.some((k) => gone.has(k)) ? { is: "left" as const } : {}) };
  }
  private person(who: string, app?: ChatApp): Part[] {
    const all = folk(this.desk, this.lang), at = (k: string) => { const a = appOf(k); return isChatApp(a) ? a : undefined; };
    const people = all.flatMap((f): (Thing & { names: string[]; about: string })[] => { const id = f.keys.find((k) => (app ? at(k) === app : at(k))); return id ? [{ id, app: at(id)!, name: f.name, names: [f.name, ...f.names], about: f.about }] : []; });
    // Somebody the user only has a chat with is known by name. And "who looks after the login" is asked of what people do.
    const chats = [...(this.state.chats ?? []).filter((c) => c.scope === "person"), ...(this.state.waiting ?? [])].filter((c) => app === undefined || c.app === app);
    const hits = [() => like(people, who, (p) => p.names), () => like(chats, who, named).filter((c, i, l) => l.findIndex((x) => x.id === c.id && x.app === c.app) === i), () => people.filter((p) => bare(p.about).includes(bare(who)))].reduce<Thing[]>((got, next) => (got.length > 0 ? got : next()), []);
    if (hits.length === 1) return [this.card(hits[0]!)];
    if (hits.length > 1) return [{ kind: "pick", act: "person", name: who, things: hits.slice(0, SHOWN).map(thing), total: hits.length, state: "open" }];
    // "Who looks after the Starmap group?" may mean who answers there.
    const group = like((this.state.chats ?? []).filter((c) => c.scope === "group" && (app === undefined || c.app === app)), who, named);
    if (group.length === 1) return [this.about(group[0]!)];
    // Not a name: "the one with the shop in Chiang Mai". Everybody it fits, each with what shows it.
    const seen = new Set<string>(), fits = whoIs(this.desk, who).filter((x) => at(x.key) !== undefined && (app === undefined || at(x.key) === app)).map((x) => ({ ...this.card({ id: x.key, app: at(x.key)!, name: x.name }), recall: x.line })).filter((p) => !seen.has(p.things![0]!.id) && seen.add(p.things![0]!.id));
    return fits.length ? fits.slice(0, 5) : [{ kind: "missing", act: "person", name: who }];
  }
  /** "Note: Lin is the one from the dinner." Undefined: it does not begin with the name of somebody, so it is something else. */
  note(line: string): Part[] | undefined {
    const at = (keys: readonly string[]) => keys.flatMap((k) => { const a = appOf(k); return isChatApp(a) ? [{ id: k, app: a }] : []; })[0], low = line.toLowerCase();
    const all = folk(this.desk, this.lang).flatMap((f) => { const id = at(f.keys), name = [f.name, ...f.names].filter((n) => n.length > 1 && low.startsWith(n.toLowerCase()) && !/^[\p{Script=Latin}\p{N}]/u.test(/[\p{Script=Latin}\p{N}]$/u.test(n) ? line.slice(n.length) : "")).sort((a, b) => b.length - a.length)[0]; return id && name ? [{ ...id, name: f.name, said: name }] : []; });
    const longest = Math.max(0, ...all.map((x) => x.said.length)), hits = all.filter((x) => x.said.length === longest);
    if (hits.length === 0) return undefined;
    const text = line.slice(longest).replace(/^(?:さん|くん|ちゃん|様)?[\s,，:：、]*(?:(?:就是|是|は)\s*|(?:is|was|es|era)\s+)?/iu, "").trim();
    if (text === "") return undefined;
    return hits.length === 1 ? [this.noted(hits[0]!, text)] : [{ kind: "pick", act: "person", name: hits[0]!.said, things: hits.slice(0, SHOWN).map(thing), total: hits.length, state: "open", recall: text }];
  }
  noted(t: Thing, text: string): Part { return { ...this.card(t), recall: text, noted: addImpression(this.desk, t.id, t.name, text, this.now()), undo: "can" }; }

  // ---- what was done, and how far it is ----

  private day(day: Day, who: string): Part {
    const today = dayAt(this.now()), days = day === "today" ? [today] : day === "yesterday" ? [after(today, -1)] : Array.from({ length: (new Date(today + "T12:00").getDay() + 6) % 7 + 1 }, (_, i) => after(today, -i));
    type Matter = { id: string; title: string; outcome: string; state: string; app: string; where: string; name: string; others: string[]; again: boolean };
    const seen = days.map((d) => this.from().daily.view(d) as { day: string; ready: boolean; sent: number; matters: Matter[] }), titles = new Set<string>();
    // Over a week a matter comes once, as it stood last.
    const all = like0(seen.flatMap((v) => v.matters.map((m) => ({ ...m, day: v.day }))), who, (m) => [m.name, m.where, ...m.others]).filter((m) => !titles.has(m.title) && titles.add(m.title));
    return { kind: "day", day, total: all.length, ...(who ? { name: who } : {}), ...(seen.some((v) => v.ready) ? {} : { why: "early" }), ref: day === "week" ? today : days[0]!, rows: all.slice(0, SHOWN).map((m) => ({ title: m.title, line: m.outcome, state: m.state, ...(isChatApp(m.app) ? { app: m.app } : {}) })) };
  }
  private async matter(topic: string, said: string): Promise<Part[]> {
    const { matters, doing } = this.from(), m = matters();
    try {
      m.sync();
      // Never a note: they are not for a phone, and the phone shows this too.
      const hits = m.search(topic).filter((h) => h.kind === "matter" || h.kind === "date" || h.kind === "session"), now = (id: string) => { const d = doing(id); return d ? [d.stood?.text || d.text, d.stood?.state ?? ""].filter(Boolean).join(" / ") : ""; };
      const open = (h: Hit): Pick<Row, "origins"> => { const l = (h.origins ?? []).filter((o) => ["chat", "session", "report", "user"].includes(o.kind)).map((o) => ({ ...o, at: o.at ? new Date(o.at).toISOString() : "" })); return l.length > 0 ? { origins: l } : {}; };
      const rows = (list: typeof hits): Row[] => list.map((h) => ({ kind: h.kind as Row["kind"], ref: h.ref, title: h.title, ...(h.kind === "session" ? {} : { line: flat(h.line, 120) }), ...(h.at ? { at: new Date(h.at).toISOString() } : {}), ...open(h) }));
      if (hits.length === 0) return [{ kind: "missing", act: "matter", name: topic }];
      const weak = hits.every((h) => h.weak), got = weak ? undefined : await answer(m, said, hits, this.lang, this.ask, new AbortController().signal, now);
      return [{ kind: "matter", name: topic, ...(got ? { text: got.text } : weak ? { why: "weak" } : {}), rows: rows(got?.from ?? hits.slice(0, 4)) }];
    } finally { m.close(); }
  }

  // ---- how to use it ----

  private async help(said: string, topic: string): Promise<Part[]> {
    const list = passages(/\p{Script=Han}/u.test(said) && !/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(said) ? "zh" : "en", said + " " + topic), missing: Part = { kind: "missing", act: "help", name: said };
    if (list.length === 0) return [missing];
    const text = JSON.stringify(list.map((p, i) => ({ n: i + 1, about: p.title, says: p.text })));
    const got = await this.ask("Somebody asks how to use the app Shikigami. Answer them in " + speak[this.lang] + " in one to three short, plain sentences, only from the notes below. If they ask how to do something, say what to tap in the Mac or phone app, not in Rex or in Lark; the assistant that they are asking can also stop, resume and cover chats when told to. Do not name buttons in another language than the answer's: say what they do. Never a command to type, no links, nothing that the notes do not say. If they do not answer the question, use null instead of saying so, and never mention the notes. \"from\" has the numbers of the notes used.\nQuestion: " + JSON.stringify(said.slice(0, 300)) + "\nNotes: " + text, HELP, new AbortController().signal);
    if (!got.ok) return [{ kind: "unclear", why: got.why }];
    try {
      const r = JSON.parse(got.text) as { answer: unknown; from: unknown }, answer = typeof r.answer === "string" ? clean(r.answer, 400) : "", used = Array.isArray(r.from) ? list.filter((_, i) => (r.from as unknown[]).includes(i + 1)) : [];
      if (answer === "" || used.length === 0 || COMMAND.test(answer) || !grounded(answer, new Set(numbers(text + said)))) return [missing];
      const titles = new Set<string>();
      return [{ kind: "help", text: answer, rows: used.filter((p) => !titles.has(p.title) && titles.add(p.title)).slice(0, 3).map((p) => ({ kind: "docs", ref: p.ref, title: p.title })) }];
    } catch { return [missing]; }
  }
}
/** All of them where nobody was named. */
function like0<T extends { name: string }>(all: readonly T[], who: string, names: (t: T) => readonly string[] = named): T[] { return who === "" ? [...all] : like(all, who, names); }

const HELP = { type: "object", properties: { answer: { type: ["string", "null"] }, from: { type: "array", items: { type: "integer" } } }, required: ["answer", "from"], additionalProperties: false };
const COMMAND = /\b(?:shikigami|shiki) [a-z-]|\b(?:brew|curl|lark-cli|dws|npm) /;
interface Passage { title: string; ref: string; text: string; words: Set<string> }
const LONG = 500, TAKEN = 14;
const manual: Partial<Record<"zh" | "en", Passage[]>> = {};
/** The manual that comes with the program, piece by piece, without what has to be typed in a terminal. */
export function passages(lang: "zh" | "en", question: string): Passage[] {
  const all = (manual[lang] ??= Object.entries(lang === "zh" ? { "oncall.zh-CN.md": ONCALL_ZH, "guide.zh-CN.md": GUIDE_ZH, "memory.zh-CN.md": MEMORY_ZH } : { "oncall.md": ONCALL_EN, "guide.md": GUIDE_EN, "memory.md": MEMORY_EN }).flatMap(([file, md]) => {
    const out: Passage[] = [];
    let title = "", ref = file, text = "";
    const put = () => { if (text.length > 15 && title) out.push({ title, ref, text, words: new Set(pieces(title + " " + text)) }); text = ""; };
    for (const raw of md.replace(/```[\s\S]*?```/g, "").split("\n")) {
      const head = /^#{1,4} +(.+)$/.exec(raw);
      if (head) { put(); title = head[1]!.trim(); ref = file + "#" + title.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, "").replace(/\s/g, "-"); continue; }
      const line = raw.replace(/<[^>]*>/g, "").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").trim();
      if (line === "" || line.startsWith("|")) continue;
      const kept = line.split(/(?<=[。！？])|(?<=[.!?]) +/).filter((x) => !/`[^`]*(?: |\/|=)[^`]*`/.test(x)).join(" ").replace(/[*`]/g, "");
      // A paragraph that is about several things is taken apart, so that the one that was asked about is found.
      for (const x of kept.match(/[^。！？]{1,400}(?:[。！？]|$)|[\s\S]{1,400}/g) ?? []) { if (text.length + x.length > LONG) put(); text += x; }
      put();
    }
    return out;
  }));
  const q = asked(question), weigh = weigher(all.map((p) => p.words));
  return all.map((p) => { const head = new Set(pieces(p.title)); return { p, n: (weigh(q.filter((w) => p.words.has(w))) + weigh(q.filter((w) => head.has(w))) / 2) / (1 + p.text.length / 2_000) }; }).filter((x) => x.n > 0).sort((a, b) => b.n - a.n).slice(0, TAKEN).map((x) => x.p);
}
