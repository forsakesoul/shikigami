// What the user says to the assistant in the app, and what came of it. The app writes a sentence down here and the service of
// on-call does it (assistant.ts), so it is done although the phone went to sleep meanwhile. The Mac and the phone show the same.
import type { Origin } from "../memory-origin.ts";
import { APPS, type ChatApp, type Locale } from "../i18n.ts";
import type { Refusal } from "../confined.ts";
import type { Draft } from "../draft.ts";
import type { Desk } from "./lark/oncall.ts";

export type Act = "hold" | "cover" | "pause" | "resume" | "skip";
/** What can be asked about one of several. */
export type Look = "covered" | "person";
export type Day = "today" | "yesterday" | "week";
export interface Thing { id: string; app: ChatApp; name: string; /** In a list to pick from: covered or off. */ is?: string }
/** A line of an answer, and what it is taken from. A phone is not told where to find it. */
export interface Row { kind?: "matter" | "date" | "session" | "docs"; ref?: string; title: string; line?: string; app?: ChatApp; at?: string; state?: string; /** Where it comes from; never a note or a recording. */ origins?: (Omit<Origin, "at"> & { at: string })[] }
/** One card. It has no words of its own: the app has them, in the language it shows.
 * waiting, covered: a list. did: it is done. ask: it needs a yes. pick: which one is meant. nobody: no such name.
 * already: nothing to do. failed: it did not work. unclear: not understood, and why. page: that is done on its own page.
 * later: it has a time, a condition or an exception, which cannot be done yet. Nothing was changed.
 * state, app: how it stands with one chat, or one app. person: who that is. day: what was done. due: what is asked when.
 * matter, help: text is by an AI, from the rows. which: about whom? missing: nothing by that name, and where that was looked for;
 * date: something to come, as it was understood, to keep or not (draft.ts). tap: a yes that was only spoken; it has to be tapped.
 * with silent it is not known, since some did not answer. work: a session has it (job.ts); how it goes is added when it is shown. */
export interface Part {
  kind: "waiting" | "covered" | "did" | "ask" | "pick" | "nobody" | "already" | "failed" | "unclear" | "page" | "later" | "state" | "app" | "person" | "day" | "due" | "matter" | "help" | "which" | "missing" | "work" | "date" | "tap";
  /** Of several things in one sentence: the user's own words for the ones that this answers. */ of?: string[];
  /** Of ask: only since it was spoken. */ aloud?: true;
  act?: Act | Look | "matter" | "help"; things?: Thing[]; /** Of a list that shows only its beginning. */ total?: number; /** What the user called it. */ name?: string;
  /** Apps in which everybody is covered; of an answer, those it is about. */ apps?: ChatApp[]; /** Those that did not answer. */ silent?: ChatApp[]; paused?: true; /** Only drafts. */ trial?: true;
  why?: Refusal | "gone" | "failed" | "signin" | "trouble" | "early" | "weak"; detail?: string;
  /** Of state: covered, session, yours, stuck, held or off. Of app: unlinked, none, some or all. Of person: left. */ is?: string;
  /** The session that answers, or somebody's team. */ by?: string; until?: string; text?: string; /** Of person: what the user is to remember them by. Not for a phone. */ recall?: string; /** That was noted just now, by this ID. */ noted?: string; rows?: Row[]; day?: Day; /** Of a day: which one to open. */ ref?: string; /** Of page: which one. */ page?: Page;
  /** What is wanted of the chat that is looked for: its session on the screen, or something done there. */ want?: "open" | "work";
  /** Of state: a session can be shown, and whether it is to be, was, or could not. */ session?: true; open?: "want" | "done" | "no"; /** What a session can be opened for, and what it would read then. */ job?: string; reads?: "group" | "person";
  draft?: Draft;
  /** Of ask, pick and date. late: the user took too long. */
  state?: "open" | "yes" | "no" | "late"; /** Which one was picked, from 1. */ pick?: number;
  /** moved: something else was done with it since. */
  undo?: "can" | "done" | "moved"; /** Of cover: the user had not switched it off before. */ fresh?: true;
}
/** The pages of the app that do what the assistant cannot. */
export const PAGES = ["chats", "sessions", "people", "daily", "todos", "dates", "memory", "tools", "mail", "douyin", "settings"] as const;
export type Page = (typeof PAGES)[number];
/** again: look once more where an app did not answer. */
export type Press = { do: "pick" | "yes" | "no" | "undo" | "again"; part: number; n?: number; /** Of a date: what the user saw when they kept it. */ words?: string };
/** What is done for a sentence, as it goes on: words of an AI or of a chat are never in it, and a name is as the user typed it.
 * queue: others came first. read: what is meant, which is n things. find: a name in an app. matter, help: looked up and put together. give: handed to the session of the chat of that name. */
export interface Step { do: "queue" | "read" | "find" | "matter" | "help" | "give"; app?: ChatApp; name?: string; n?: number; at: number; /** How long it took. Not there: it is under way. */ ms?: number; /** It did not come to an end. */ late?: true }
/** lost: the service was not there, or ended while it was at it. Nothing is ever done a second time by itself. */
export interface Entry { id: string; at: number; from: "mac" | "phone"; /** Spoken: a yes in it agrees to nothing. */ aloud?: true; said: string; state: "asked" | "working" | "done" | "lost"; since: number; parts: Part[]; press?: Press; steps?: Step[]; /** From the sentence to the last answer. */ took?: number }

const KEY = "talk:", USED = "talk-used", DAY = 86_400_000, KEEP_MS = 7 * DAY, KEEP = 200, ASKED_MS = 60_000, WORK_MS = 180_000, QUEUE = 5;
/** As long as perform() gives a question. */
export const ANSWER_MS = 120_000;
export const MAX_SAID = 1_000;

/** Nothing is agreed to with these: they stay open. */
const asks = (p: Part): boolean => p.kind === "state" || p.kind === "date" || (p.kind === "pick" && (p.act === "covered" || p.act === "person"));
const current = (e: Entry, now: number): Entry => {
  const parts = now - e.since > ANSWER_MS ? e.parts.map((p) => (p.state === "open" && !asks(p) ? { ...p, state: "late" as const } : p)) : e.parts;
  if ((e.state !== "asked" || now - e.since <= ASKED_MS) && (e.state !== "working" || now - e.since <= WORK_MS)) return { ...e, parts };
  return { ...e, parts, state: e.press ? "done" : "lost", press: undefined };
};
export const entries = (desk: Desk, now: number): Entry[] =>
  (desk.db.query("select v from local where k glob 'talk:*' and v!='null'").all() as { v: string }[]).map((r) => current(JSON.parse(r.v) as Entry, now)).sort((a, b) => a.at - b.at);
/** Two processes write here: only what is still as it was read may be changed. */
export function change(desk: Desk, id: string, from: Entry["state"], now: number, to: (e: Entry) => Partial<Entry> | undefined): boolean {
  return desk.db.transaction(() => {
    const kept = desk.get<Entry | null>(KEY + id), e = kept && current(kept, now), next = e?.state === from ? to(e) : undefined;
    if (!e || !next) return false;
    desk.set(KEY + id, { ...e, since: now, ...next } satisfies Entry);
    return true;
  }).immediate();
}
/** What the user has had it do, so that the app does not suggest it again: also after the sentence itself is gone. */
const did = (list: readonly Entry[]): string[] => list.flatMap((e) => e.parts.flatMap((p) => (p.kind === "waiting" || p.kind === "covered" ? [p.kind] : p.act !== undefined && (p.kind === "did" || p.kind === "already") ? [p.act] : [])));
/** The app made up the id, so that a sentence that it sends again is not done again. */
export function say(desk: Desk, id: string, said: string, from: Entry["from"], now: number, aloud = false): boolean {
  if (!/^[\w-]{8,64}$/.test(id) || said === "" || said.length > MAX_SAID) return false;
  return desk.db.transaction(() => {
    if (desk.get(KEY + id)) return true;
    const all = entries(desk, now);
    if (all.filter((e) => e.state === "asked" || e.state === "working").length >= QUEUE) return false;
    const old = all.filter((e, i) => now - e.at > KEEP_MS || all.length - i >= KEEP);
    for (const e of old) desk.db.run("delete from local where k=?", [KEY + e.id]);
    if (old.length > 0) desk.set(USED, [...new Set([...(desk.get<string[] | null>(USED) ?? []), ...did(old)])]);
    desk.set(KEY + id, { id, at: Math.max(now, (all.at(-1)?.at ?? 0) + 1), from, ...(aloud ? { aloud } : {}), said, state: "asked", since: now, parts: [] } satisfies Entry);
    return true;
  }).immediate();
}
/** Whether a button of a card still does something. */
export const pressable = (p: Part | undefined, x: Press): boolean =>
  x.do === "undo" ? p?.undo === "can" : x.do === "again" ? p?.kind === "missing" && !!p.silent?.length : p?.state === "open" && (x.do === "pick" ? p.kind === "pick" && !!p.things?.[(x.n ?? 0) - 1] : x.do === "no" || p.kind === "ask" || p.kind === "state" || (p.kind === "date" && (x.words !== undefined || !p.draft?.doubt)));
export const press = (desk: Desk, id: string, x: Press, now: number): boolean => change(desk, id, "done", now, (e) => (pressable(e.parts[x.part], x) ? { state: "asked", press: x } : undefined));
/** On a phone a matter has the sentence or two of the answer, and the name of what that is from. */
const row = (r: Row): Row => (r.kind === "matter" || r.kind === "date" || r.kind === "session" ? { kind: r.kind, title: r.kind === "session" ? "" : r.title, ...(r.at ? { at: r.at } : {}) } : r);
/** What an app shows that does not say what it knows. */
const FIRST: readonly string[] = ["waiting", "covered", "did", "ask", "pick", "nobody", "already", "failed", "unclear", "page", "later"];
/** A card as an app can show it. An older one says of a kind that it does not know that nothing was understood, which is not so. */
export function fitting(p: Part, cards: readonly string[] | undefined, lang: Locale): Part {
  // The first ones do not say of whom it is that nobody waits.
  if ((cards ?? FIRST).includes(p.kind) && !(cards === undefined && p.kind === "waiting" && p.name && !p.total)) return p;
  const of = p.of ? { of: p.of } : {}, app = p.apps?.[0], as = (act: Act, things = p.things): Part => ({ kind: "already", act, ...(things ? { things } : {}), ...of });
  switch (p.kind) {
    case "waiting": return { kind: "nobody", name: p.name!, ...of };
    case "state": return as(p.is === "off" || p.is === "held" ? "hold" : "cover");
    case "app": return p.is === "some" ? { kind: "covered", things: p.things ?? [], total: p.total ?? 0, ...(p.paused ? { paused: true } : {}), ...of } : as(p.is === "all" ? "cover" : "hold", app ? [{ id: "", app, name: APPS[app][lang] }] : []);
    case "missing": if (p.act !== "matter" && p.act !== "help") return p.silent?.length ? { kind: "failed", why: "failed", ...of } : { kind: "nobody", name: p.name ?? "", ...of }; break;
    case "which": case "tap": return { kind: "unclear", ...of };
    case "work": return { kind: "page", page: "sessions", ...of };
    case "date": return { kind: "page", page: "dates", ...of };
  }
  return { kind: "page", ...of };
}
/** What the app gets. far: a phone, which hears of a session only that it was one. cards: the kinds that it can show. */
export const talkView = (desk: Desk, now: number, far = false, cards: readonly string[] | undefined, lang: Locale, work: (id: string) => Partial<Part> = () => ({})) => ({
  // It takes spoken sentences and tells them from typed ones, which an older one does not.
  aloud: true,
  ...(desk.get<string[] | null>(USED)?.length ? { used: desk.get<string[]>(USED)! } : {}),
  entries: entries(desk, now).map(({ since: _, press: _p, at, parts, steps, ...e }) => ({
    ...e, at: iso(at), ...(steps?.length ? { steps: steps.map((s) => ({ ...s, at: iso(s.at) })) } : {}),
    parts: parts.map((p) => { const { fresh: _f, want: _w, recall, noted, ...x } = fitting(p.kind === "work" ? { ...p, ...work(p.job!) } : p, cards, lang), mine = far ? {} : { ...(recall ? { recall } : {}), ...(noted ? { noted: true } : {}) }; return far && x.rows ? { ...x, rows: x.rows.map(row) } : { ...x, ...mine }; }),
  })),
});
const iso = (at: number): string => new Date(at).toISOString();
