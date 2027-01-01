// What the user has to do, found in what others write to them. The one record of it, whichever channel it came from and on
// every system; an app for reminders is only a place where it also shows. No chat app and no mailbox is known here.
// What is found was written by strangers and judged by a model. So it is decided here, not there, what is noted by itself: from
// whom, how many a day, and that what the user ticked off or removed does not come back.
import { createHash, randomUUID } from "node:crypto";
import { dayOf } from "./dates.ts";
import type { Locale } from "./i18n.ts";
import { kept } from "./kept.ts";

const HOUR = 3_600_000, DAY = 24 * HOUR;
/** Noted by themselves: a day, of these from half-known senders, from one sender, and in the first round, which reads a week. */
const A_DAY = 10, HALF = 3, EACH = 2, FIRST = 5;
/** So long one that found no room is tried again. */
const TRIES = 3 * DAY;
/** Between two looks, and questions a day. */
export const EVERY = 30 * 60_000;
const ASKS = 12;
const SEEN = 30 * DAY, KEEP = 180 * DAY, DEALT = 365 * DAY, MOST = 500;

/** auto: noted by itself. list: only shown, the user picks. off: nothing is read by itself. */
export type Level = "auto" | "list" | "off";
/** known: the user wrote to them or has them among their people. half: from a company the user wrote to, or the user dealt with something of theirs before. */
export type Standing = "known" | "half" | "stranger";
export type Want = "money" | "link" | "data";
/** Why it is only shown. careful: somebody not known wants money, a click or data. full: no room today. wait: not decided yet. */
export type Held = "listed" | "withheld" | "careful" | "stranger" | "unsure" | "full" | "wait";
export interface Todo {
  id: string;
  /** Stays the same for one matter: what else shows it finds it by this. */
  key: string;
  source: string;
  /** Hashes: the conversation, the sender, and the messages in it that ask. */
  thread: string; from: string; asks: string[];
  who: string; where: string; title: string;
  /** Where the channel finds the message again. */
  place?: { id: string; account: string };
  /** reply: an answer ends it. do: it takes more than an answer. */
  kind: "reply" | "do";
  /** YYYY-MM-DD */
  due?: string;
  /** When the last message about it was written. */
  at: number;
  made: number;
  standing: Standing;
  wants?: Want[];
  held?: Held;
  state: "open" | "done" | "dropped";
  /** Taken back by whatever found it, not by the user: it may come again. */
  withdrawn?: true;
  /** at: when it was done, which may be long before it was heard of. why: the words that say so. */
  ended?: { by: "reply" | "said" | "user"; at: number; why?: string };
  /** The user said it is not done: only what comes after this counts. */
  undone?: number;
  /** As it was last written to the app for reminders (reminders.ts). */
  written?: { title: string; due?: string; state: "open" | "done" };
  /** That app does not take it. */
  refused?: true;
  /** The user changed it there: from then on it is not changed or ended by itself. */
  theirs?: true;
  /** It looks done, and is theirs to tick off. */
  seems?: Todo["ended"];
}
export interface Todos {
  on?: { at: number; level: Level; boxes: string[]; locale: Locale };
  /** The first round is over. */
  begun?: true;
  looked?: number;
  failed?: { n: number; at: number };
  asked?: { day: string; n: number };
  noted?: { day: string; n: number; half: number; each: Record<string, number> };
  /** The messages that were looked at, by hash. */
  seen: Record<string, number>;
  /** Senders with whom the user dealt with something, by hash. */
  dealt: Record<string, number>;
  /** The app for reminders. cursor: what was heard of it. trouble: none, it is not installed. access: it was not allowed yet. denied: the user said no. list: our list is gone, or one of the user's has its name. */
  app?: { cursor: number; list?: string; trouble?: "none" | "access" | "denied" | "list" | "failed" };
  todos: Todo[];
}
/** One finding, as a channel hands it in. Its words are cleaned already. */
export interface Offer {
  source: string; thread: string; from: string; ask: string; who: string; where: string; what: string;
  kind: Todo["kind"]; due?: string; at: number; standing: Standing; sure: boolean; wants?: Want[]; withheld?: boolean; place?: Todo["place"];
}

export const hash = (s: string): string => createHash("sha256").update(s).digest("hex").slice(0, 24);
const whole = (s: Partial<Todos>): Todos => ({ ...s, seen: s.seen ?? {}, dealt: s.dealt ?? {}, todos: s.todos ?? [] });
function tidy(s: Todos, now: number): void {
  for (const [k, at] of Object.entries(s.seen)) if (now - at > SEEN) delete s.seen[k];
  for (const [k, at] of Object.entries(s.dealt)) if (now - at > DEALT) delete s.dealt[k];
  s.todos = s.todos.filter((t) => (t.state === "open" && !t.held) || now - Math.max(t.at, t.made, t.ended?.at ?? 0) <= KEEP).slice(-MOST);
}
export const { change, look } = kept("todos", "todos.json", whole, tidy);
export const active = (s: Todos): boolean => s.on !== undefined && s.on.level !== "off";

// ---- when to look

export function turnOn(env: NodeJS.ProcessEnv, level: Level, boxes: string[], locale: Locale, now: number): void {
  change(env, now, (s) => { s.on = { at: now, level, boxes, locale }; s.looked = undefined; s.failed = undefined; });
}
/** What is waiting for a decision follows; what is noted stays noted. */
export function setLevel(env: NodeJS.ProcessEnv, level: Level, now: number): boolean {
  return change(env, now, (s) => {
    if (!s.on) return false;
    s.on.level = level;
    if (level !== "auto") for (const t of s.todos) if (t.held === "wait" || t.held === "full") t.held = "listed";
    return true;
  });
}
/** Is it time for a look? */
export function ready(s: Todos, now: number): boolean {
  if (!active(s)) return false;
  if (s.failed && now - s.failed.at < HOUR * 2 ** Math.min(s.failed.n - 1, 2)) return false;
  return s.looked === undefined || now - s.looked >= EVERY;
}
export const asksLeft = (s: Todos, now: number): number => ASKS - (s.asked?.day === dayOf(now) ? s.asked.n : 0);
export function countAsk(s: Todos, now: number): void { const day = dayOf(now); s.asked = { day, n: (s.asked?.day === day ? s.asked.n : 0) + 1 }; }
/** How a look ended. */
export function looked(s: Todos, ok: boolean, now: number): void { if (ok) s.failed = undefined; else s.failed = { n: (s.failed?.n ?? 0) + 1, at: now }; }

// ---- what is found

const NAMED: Record<Locale, (who: string, what: string) => string> = {
  zh: (w, t) => "回" + w + "：" + t, en: (w, t) => "Reply to " + w + ": " + t, ja: (w, t) => w + "さんに返信：" + t, es: (w, t) => "Responder a " + w + ": " + t,
};
/** The name is the sender's own word, so little of it is taken. */
export const nameIn = (who: string): string => { const n = who.replace(/\S*(?:@|:\/\/|www\.)\S*|\d{5,}/gi, "").replace(/\s+/g, " ").trim(); return [...n].length > 20 ? [...n].slice(0, 20).join("") + "…" : n; };
export function titleOf(o: Pick<Offer, "kind" | "who" | "what">, locale: Locale): string { const n = nameIn(o.who); return o.kind === "reply" && n !== "" ? NAMED[locale](n, o.what) : o.what; }

/** closed: the user removed what this conversation asked before. */
function heldFor(o: Offer, level: Level, closed: boolean): Held {
  if (o.withheld) return "withheld";
  if (o.standing !== "known" && o.wants?.length) return "careful";
  if (level !== "auto" || closed) return "listed";
  return o.standing === "stranger" ? "stranger" : o.sure ? "wait" : "unsure";
}
const keyFor = (source: string, thread: string, before: number): string => source + ":" + thread + (before > 0 ? ":" + (before + 1) : "");
const threadOf = (s: Todos, source: string, thread: string): Todo[] => s.todos.filter((t) => t.source === source && t.thread === thread);

/** Takes a finding in. One matter is one entry. */
export function offer(s: Todos, o: Offer, now: number): Todo | undefined {
  if (!s.on || o.what === "") return undefined;
  const all = threadOf(s, o.source, o.thread), last = all.at(-1), title = titleOf(o, s.on.locale), closed = all.some((t) => t.state === "dropped");
  if (last) {
    // Which conversation a message belongs to is the sender's word: a stranger does not change what somebody else asked for.
    if (o.standing !== "known" && o.from !== last.from) return undefined;
    // Removed by the user: what is asked later is only shown.
    if (last.state === "dropped" && o.at <= last.at) return undefined;
    if (last.state === "open") {
      const later = o.at > last.at;
      if (!last.asks.includes(o.ask)) last.asks[later ? "push" : "unshift"](o.ask);
      if (!later) return last;
      if (last.seems && last.seems.at < o.at) delete last.seems;
      Object.assign(last, { kind: o.kind, at: o.at, ...(o.place ? { place: o.place } : {}), ...(last.theirs ? {} : { title, ...(o.due ? { due: o.due } : {}) }), ...(o.wants?.length ? { wants: o.wants } : {}) });
      // Noted stays noted. One that is only shown is judged anew.
      if (last.held) last.held = heldFor(o, s.on.level, closed);
      return last;
    }
    // Asked before it was done, and only heard of now.
    if (last.state === "done" && o.at <= (last.ended?.at ?? 0)) return undefined;
  }
  const t: Todo = {
    id: randomUUID().slice(0, 8), key: keyFor(o.source, o.thread, all.length), source: o.source, thread: o.thread, from: o.from, asks: [o.ask],
    who: o.who, where: o.where, title, ...(o.place ? { place: o.place } : {}), kind: o.kind, ...(o.due ? { due: o.due } : {}), at: o.at, made: now, standing: o.standing, ...(o.wants?.length ? { wants: o.wants } : {}), held: heldFor(o, s.on.level, closed), state: "open",
  };
  s.todos.push(t);
  return t;
}
/** What the user is to do by something that they had read themselves, such as the notes of a meeting. Nobody wrote it to them, so it counts on no day
 * and does not need the mails. key is its own. sure: it is theirs. fresh: it may come in anew. */
export interface Jot { source: string; key: string; thread: string; who: string; where: string; title: string; due?: string; at: number; place?: Todo["place"]; sure: boolean; fresh: boolean }
export function jot(s: Todos, x: Jot, now: number): void {
  const key = x.source + ":" + x.key, t = s.todos.find((y) => y.key === key), thread = hash(x.thread), title = (y: string) => y.replace(/[\p{P}\p{S}\s]+/gu, "").toLowerCase();
  if (t) {
    if (t.state === "dropped" && t.withdrawn && x.fresh) { t.state = "open"; if (!x.sure) t.held = "unsure"; }
    if (t.state !== "open") return;
    delete t.withdrawn;
    if (x.sure) delete t.held;
    if (!t.theirs) { Object.assign(t, { title: x.title, who: x.who, where: x.where }); if (x.due) t.due = x.due; else delete t.due; }
    return;
  }
  // Said in other words now, and the user is done with it.
  if (!x.fresh || s.todos.some((y) => y.source === x.source && y.thread === thread && y.state !== "open" && !y.withdrawn && title(y.title) === title(x.title))) return;
  s.todos.push({
    id: randomUUID().slice(0, 8), key, source: x.source, thread, from: hash(x.source), asks: [hash(x.key)], who: x.who, where: x.where, title: x.title, ...(x.place ? { place: x.place } : {}), kind: "do", ...(x.due ? { due: x.due } : {}),
    at: x.at, made: now, standing: "known", ...(x.sure ? {} : { held: "unsure" as const }), state: "open",
  });
}
/** Those of a source that are no longer said there. What the user ticked off or changed stays as it is. */
export function withdraw(s: Todos, source: string, keep: ReadonlySet<string>): void {
  for (const t of s.todos) if (t.source === source && t.state === "open" && !t.theirs && !keep.has(t.key)) { t.state = "dropped"; t.withdrawn = true; }
}
/** After a round: notes what there is room for, the nearest date first. */
export function fill(s: Todos, now: number): void {
  const day = dayOf(now), n = s.noted?.day === day ? s.noted : { day, n: 0, half: 0, each: {} as Record<string, number> };
  const most = s.begun ? A_DAY : FIRST;
  s.begun = true;
  if (s.on?.level !== "auto") return;
  const all = s.todos.filter((t) => t.state === "open" && (t.held === "wait" || t.held === "full") && now - t.made < TRIES)
    .sort((a, b) => (a.due ?? "9").localeCompare(b.due ?? "9") || b.at - a.at);
  for (const t of all) {
    if (n.n >= most || (n.each[t.from] ?? 0) >= EACH || (t.standing === "half" && n.half >= HALF)) { t.held = "full"; continue; }
    n.n++; n.each[t.from] = (n.each[t.from] ?? 0) + 1;
    if (t.standing === "half") n.half++;
    delete t.held;
  }
  s.noted = n;
}

// ---- how it ends

function end(s: Todos, t: Todo, ended: NonNullable<Todo["ended"]>): void {
  if (t.theirs && ended.by !== "user") { t.seems = ended; return; }
  delete t.seems;
  Object.assign(t, { state: "done", ended });
  // That a sender says so shows nothing about the user.
  if (ended.by !== "said") s.dealt[t.from] = Math.max(s.dealt[t.from] ?? 0, ended.at);
}
const since = (t: Todo): number => Math.max(t.at, t.undone ?? 0);
/** The user's answers: the hash of what they answered, and when. */
export function answered(s: Todos, source: string, answers: ReadonlyMap<string, number>): void {
  for (const t of s.todos) {
    if (t.source !== source || t.state !== "open" || t.kind !== "reply") continue;
    const at = Math.max(0, ...t.asks.map((a) => answers.get(a) ?? 0));
    if (at > since(t)) end(s, t, { by: "reply", at });
  }
}
/** Ticked off elsewhere, and maybe heard of only much later. What was asked after that is a matter of its own. */
export function ticked(s: Todos, t: Todo, at: number, now: number): void {
  if (t.state !== "open") return;
  if (at < t.at && t.asks.length > 1) {
    const { written: _w, theirs: _t, seems: _s, undone: _u, ...rest } = t;
    s.todos.push({ ...rest, id: randomUUID().slice(0, 8), key: keyFor(t.source, t.thread, threadOf(s, t.source, t.thread).length), asks: t.asks.slice(-1), made: now });
  }
  end(s, t, { by: "user", at });
}
/** The open matter that a message may be about, if its sender may say something about it. */
export function openIn(s: Todos, source: string, thread: string, from: string, standing: Standing): Todo | undefined {
  const t = threadOf(s, source, thread).at(-1);
  return t?.state === "open" && (standing === "known" || t.from === from) ? t : undefined;
}
/** A message says that it is done. */
export function saidDone(s: Todos, t: Todo, at: number, why: string): boolean {
  if (t.state !== "open" || at <= since(t)) return false;
  end(s, t, { by: "said", at, why });
  return true;
}
export type Verb = "keep" | "done" | "undone" | "drop";
/** What the user says about one. at: when they did it. */
export function decide(s: Todos, id: string, verb: Verb, at: number): boolean {
  const t = s.todos.find((x) => x.id === id);
  if (!t) return false;
  if (verb === "undone") { if (t.state !== "done") return false; t.undone = t.ended?.at ?? at; t.state = "open"; delete t.ended; return true; }
  if (t.state !== "open") return false;
  if (verb === "keep") delete t.held;
  else if (verb === "done") end(s, t, { by: "user", at });
  else t.state = "dropped";
  return true;
}

// ---- who writes

/** Anybody can have an address there. */
const PUBLIC = /^(?:gmail|googlemail|outlook|hotmail|live|msn|yahoo|ymail|icloud|me|mac|aol|proton(?:mail)?|pm|gmx|web|mail|yandex|zoho|fastmail|hey|tutanota|qq|foxmail|163|126|yeah|139|189|sina|sohu|aliyun|naver|daum|hanmail|docomo|ezweb|softbank|au|libero|orange|wanadoo|free|laposte|terra|uol|bol)\.[a-z.]{2,8}$/i;
export function standingOf(address: string, written: ReadonlySet<string>, people: ReadonlySet<string>, dealt: Readonly<Record<string, number>>): Standing {
  if (written.has(address) || people.has(address)) return "known";
  const domain = address.slice(address.lastIndexOf("@") + 1);
  if (dealt[hash(address)] !== undefined) return "half";
  return domain !== "" && !PUBLIC.test(domain) && [...written].some((w) => w.endsWith("@" + domain)) ? "half" : "stranger";
}

// ---- for showing

const SHOWN_DONE = 3 * DAY;
/** What matters first: due today or tomorrow, then what asks for money, then by date. */
export function shown(s: Todos, now: number): Todo[] {
  const soon = dayOf(now + DAY), rank = (t: Todo) => (t.state !== "open" ? 3 : t.due !== undefined && t.due <= soon ? 0 : t.held && t.wants?.includes("money") ? 1 : 2);
  return s.todos.filter((t) => t.state === "open" || (t.state === "done" && now - (t.ended?.at ?? 0) <= SHOWN_DONE))
    .sort((a, b) => rank(a) - rank(b) || (a.due ?? "9").localeCompare(b.due ?? "9") || b.at - a.at);
}
