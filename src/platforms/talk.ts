// What the user says to the assistant in the app, and what came of it. The app writes a sentence down here and the service of
// on-call does it (assistant.ts), so it is done although the phone went to sleep meanwhile. The Mac and the phone show the same.
import type { ChatApp } from "../i18n.ts";
import type { Refusal } from "../confined.ts";
import type { Desk } from "./lark/oncall.ts";

export type Act = "hold" | "cover" | "pause" | "resume" | "skip";
/** What can be asked about one of several. */
export type Look = "covered" | "person";
export type Day = "today" | "yesterday" | "week";
export interface Thing { id: string; app: ChatApp; name: string; /** In a list to pick from: covered or off. */ is?: string }
/** A line of an answer, and what it is taken from. A phone is not told where to find it. */
export interface Row { kind?: "matter" | "date" | "session" | "docs"; ref?: string; title: string; line?: string; app?: ChatApp; at?: string; state?: string }
/** One card. It has no words of its own: the app has them, in the language it shows.
 * waiting, covered: a list. did: it is done. ask: it needs a yes. pick: which one is meant. nobody: no such name.
 * already: nothing to do. failed: it did not work. unclear: not understood, and why. page: that is done on its own page.
 * later: it has a time, a condition or an exception, which cannot be done yet. Nothing was changed.
 * state, app: how it stands with one chat, or one app. person: who that is. day: what was done. due: what is asked when.
 * matter, help: text is by an AI, from the rows. which: about whom? missing: nothing by that name, and where that was looked for. */
export interface Part {
  kind: "waiting" | "covered" | "did" | "ask" | "pick" | "nobody" | "already" | "failed" | "unclear" | "page" | "later" | "state" | "app" | "person" | "day" | "due" | "matter" | "help" | "which" | "missing";
  act?: Act | Look | "matter" | "help"; things?: Thing[]; /** Of a list that shows only its beginning. */ total?: number; /** What the user called it. */ name?: string;
  /** Apps in which everybody is covered; of an answer, those it is about. */ apps?: ChatApp[]; /** Those that did not answer. */ silent?: ChatApp[]; paused?: true; /** Only drafts. */ trial?: true;
  why?: Refusal | "gone" | "failed" | "signin" | "trouble" | "early" | "weak"; detail?: string;
  /** Of state: covered, session, yours, stuck, held or off. Of app: unlinked, none, some or all. Of person: left. */ is?: string;
  /** The session that answers, or somebody's team. */ by?: string; until?: string; text?: string; rows?: Row[]; day?: Day; /** Of a day: which one to open. */ ref?: string;
  /** Of ask and pick. late: the user took too long. */
  state?: "open" | "yes" | "no" | "late"; /** Which one was picked, from 1. */ pick?: number;
  /** moved: something else was done with it since. */
  undo?: "can" | "done" | "moved"; /** Of cover: the user had not switched it off before. */ fresh?: true;
}
export type Press = { do: "pick" | "yes" | "no" | "undo"; part: number; n?: number };
/** lost: the service was not there, or ended while it was at it. Nothing is ever done a second time by itself. */
export interface Entry { id: string; at: number; from: "mac" | "phone"; said: string; state: "asked" | "working" | "done" | "lost"; since: number; parts: Part[]; press?: Press }

const KEY = "talk:", USED = "talk-used", DAY = 86_400_000, KEEP_MS = 7 * DAY, KEEP = 200, ASKED_MS = 60_000, WORK_MS = 180_000, QUEUE = 5;
/** As long as perform() gives a question. */
export const ANSWER_MS = 120_000;
export const MAX_SAID = 1_000;

/** Nothing is agreed to with these: they stay open. */
const asks = (p: Part): boolean => p.kind === "state" || (p.kind === "pick" && (p.act === "covered" || p.act === "person"));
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
export function say(desk: Desk, id: string, said: string, from: Entry["from"], now: number): boolean {
  if (!/^[\w-]{8,64}$/.test(id) || said === "" || said.length > MAX_SAID) return false;
  return desk.db.transaction(() => {
    if (desk.get(KEY + id)) return true;
    const all = entries(desk, now);
    if (all.filter((e) => e.state === "asked" || e.state === "working").length >= QUEUE) return false;
    const old = all.filter((e, i) => now - e.at > KEEP_MS || all.length - i >= KEEP);
    for (const e of old) desk.db.run("delete from local where k=?", [KEY + e.id]);
    if (old.length > 0) desk.set(USED, [...new Set([...(desk.get<string[] | null>(USED) ?? []), ...did(old)])]);
    desk.set(KEY + id, { id, at: Math.max(now, (all.at(-1)?.at ?? 0) + 1), from, said, state: "asked", since: now, parts: [] } satisfies Entry);
    return true;
  }).immediate();
}
/** Whether a button of a card still does something. */
export const pressable = (p: Part | undefined, x: Press): boolean =>
  x.do === "undo" ? p?.undo === "can" : p?.state === "open" && (x.do === "pick" ? p.kind === "pick" && !!p.things?.[(x.n ?? 0) - 1] : x.do === "no" || p.kind === "ask" || p.kind === "state");
export const press = (desk: Desk, id: string, x: Press, now: number): boolean => change(desk, id, "done", now, (e) => (pressable(e.parts[x.part], x) ? { state: "asked", press: x } : undefined));
/** On a phone a matter has the sentence or two of the answer, and the name of what that is from. */
const row = (r: Row): Row => (r.kind === "matter" || r.kind === "date" || r.kind === "session" ? { kind: r.kind, title: r.kind === "session" ? "" : r.title, ...(r.at ? { at: r.at } : {}) } : r);
/** What the app gets. far: a phone, which hears of a session only that it was one. */
export const talkView = (desk: Desk, now: number, far = false) => ({ ...(desk.get<string[] | null>(USED)?.length ? { used: desk.get<string[]>(USED)! } : {}), entries: entries(desk, now).map(({ since: _, press: _p, at, parts, ...e }) => ({ ...e, at: new Date(at).toISOString(), parts: parts.map(({ fresh: _f, ...p }) => (far && p.rows ? { ...p, rows: p.rows.map(row) } : p)) })) });
