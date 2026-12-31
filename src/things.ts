// A direct chat can hold several matters at once, each with the session that sees to it (docs/lark.md, "Several matters in one chat").
//
// Nobody registers one: it is noted when a session sends, in the same change of state.json. One chat has one host, the session
// that has it as a whole; whatever answers nobody else's question goes there. At most a line of what was asked is kept, and
// only while the matter is open.
import { randomUUID } from "node:crypto";
import { unmark } from "./mark.ts";
import { aimOf, nods, asks } from "./platforms/index.ts";
import { passedTo, type Claim, type WakeState } from "./wake.ts";

export interface Thing {
  id: string; chat: string; owner: string;
  /** What it is about, in a few words. */
  title: string;
  since: number;
  /** When something last happened. */
  at: number;
  /** Whose turn it is. Left out: nobody's, as far as is known. */
  waits?: "them" | "us";
  /** What they were asked and have not answered. */
  asked?: string;
  /** The last message that came for it, and how it stood before: passed on, it stands like that again. */
  got?: { id: string; waits?: "them" | "us"; asked?: string; fresh?: true };
  moved?: { from: string; at: number };
  /** The person it was sent to, where the command named no chat. */
  peer?: string;
}
/** Quiet for this long, a matter is put away. */
const QUIET_MS = 24 * 3_600_000, /** By then a session has noted what it sent: some apps confirm a message only after a while. */ UNSURE_MS = 60_000, TITLE = 40, ASKED = 200, KEEP = 500;

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const short = (text: string, most: number): string => { const all = [...unmark(text).replace(/\s+/g, " ").trim()]; return all.length <= most ? all.join("") : all.slice(0, most - 1).join("") + "…"; };
/** The first sentence that asks something, else the beginning. */
const question = (text: string): string => short(unmark(text).split(/(?<=[?？。！!\n])/).find((s) => /[?？]/.test(s)) ?? text, ASKED);

/** The open matters of a chat, the oldest first. */
export const thingsIn = (state: WakeState, chat: string, now = Date.now()): Thing[] =>
  Object.values(state.things ?? {}).filter((t) => t.chat === chat && now - t.at < QUIET_MS).sort((a, b) => a.since - b.since);

/** Puts away what is over. With no session waiting in the chat any more, the poller would not come by to do it. */
export function tidyThings(state: WakeState, now: number): void {
  for (const [id, x] of Object.entries(state.typed ?? {})) if (now - x.at >= UNSURE_MS || state.senders?.[id] !== undefined) {
    if (state.senders?.[id] === undefined) for (const [thing, at] of Object.entries(x.things)) { const t = state.things?.[thing]; if (t?.waits === "us" && t.at === at) delete t.waits; }
    delete state.typed![id];
  }
  if (state.things === undefined) return;
  const read = new Set(state.watches.map((w) => w.chat));
  state.things = Object.fromEntries(Object.entries(state.things).filter(([, t]) => now - t.at < QUIET_MS && read.has(t.chat)).slice(-KEEP));
}

/** Which matter of a session a message belongs to: the one it answers, else the one that waits for us, else the last. */
function pick(state: WakeState, chat: string, owner: string, answers: string | undefined, now: number): Thing | undefined {
  const own = thingsIn(state, chat, now).filter((t) => same(t.owner, owner)), named = answers === undefined ? undefined : state.senders?.[answers]?.thing;
  return own.find((t) => t.id === named || (answers !== undefined && t.got?.id === answers)) ?? own.filter((t) => t.waits === "us").sort((a, b) => b.at - a.at)[0] ?? own.sort((a, b) => b.at - a.at)[0];
}
function begin(state: WakeState, chat: string, owner: string, title: string, now: number): Thing {
  const t: Thing = { id: "t" + randomUUID().slice(0, 7), /* never all digits: such keys would come first */ chat, owner, title: short(title, TITLE), since: now, at: now };
  state.things = { ...state.things, [t.id]: t };
  return t;
}

/** What a session sends. `work`: what it is at, for the title. */
export interface Said { text: string; work?: string; answers?: string; peer?: string }
/** A session sent `id`, which is in `senders` already. */
export function thingSent(state: WakeState, id: string, chat: string, owner: string, said: Said, now: number): void {
  const t = pick(state, chat, owner, said.answers, now) ?? begin(state, chat, owner, said.work || said.text, now), aim = aimOf(said.text);
  t.at = now;
  if (said.peer !== undefined) t.peer = said.peer;
  delete t.got;
  if (aim === "asks") { t.waits = "them"; t.asked = question(said.text); }
  else if (aim === "owes") { t.waits = "us"; delete t.asked; }
  // More about what was asked: the question is still open.
  else if (t.waits !== "them") delete t.waits;
  const sender = state.senders?.[id];
  if (sender !== undefined) sender.thing = t.id;
}
/** A message reached the session it is for. `answers`: the message of ours by which it was found. `begins`: a new matter if it has none. */
export function thingCame(state: WakeState, id: string, chat: string, owner: string, text: string, o: { answers?: string; begins: boolean }, now: number): Thing | undefined {
  const had = pick(state, chat, owner, o.answers, now), t = had ?? (o.begins ? begin(state, chat, owner, text, now) : undefined);
  if (t === undefined) return undefined;
  t.got = { id, ...(had === undefined ? { fresh: true as const } : {}), ...(t.waits !== undefined ? { waits: t.waits } : {}), ...(t.asked !== undefined ? { asked: t.asked } : {}) };
  t.at = now;
  delete t.asked;
  if (nods(text)) delete t.waits; else t.waits = "us";
  return t;
}
/** Would a message like this begin a matter? */
export const begins = (text: string): boolean => asks(text) && !nods(text);

/** A message goes to another session: with the one before, everything is as if it had never come. */
export function thingPassed(state: WakeState, id: string, chat: string, to: string, text: string, now: number): Thing {
  for (const t of thingsIn(state, chat, now)) if (t.got?.id === id && !same(t.owner, to)) {
    const { waits, asked, fresh } = t.got;
    if (fresh) { delete state.things![t.id]; continue; }
    delete t.got; delete t.waits; delete t.asked;
    if (waits !== undefined) t.waits = waits;
    if (asked !== undefined) t.asked = asked;
  }
  return thingCame(state, id, chat, to, text, { begins: true }, now)!;
}
/** The user seems to have written there themselves: then nobody owes an answer to what came before (`earlier`). A session's message is
 * read before the session has noted it, so this is settled only later, in `tidyThings`. */
export function typedThere(state: WakeState, id: string, chat: string, earlier: (message: string) => boolean, now: number): void {
  const owed = thingsIn(state, chat, now).filter((t) => t.waits === "us" && (t.got === undefined || earlier(t.got.id)));
  if (owed.length > 0) state.typed = { ...state.typed, [id]: { at: now, things: Object.fromEntries(owed.map((t) => [t.id, t.at])) } };
}
/** Everything a session has in one chat, or in all, is another one's now. */
export function moveThings(state: WakeState, from: string, to: string, chat: string | undefined, now: number): void {
  for (const t of Object.values(state.things ?? {})) if (same(t.owner, from) && !same(from, to) && (chat === undefined || t.chat === chat)) { t.owner = to; t.moved = { from, at: now }; }
  for (const q of state.queue ?? []) if (same(q.owner, from) && (chat === undefined || q.chat === chat)) q.owner = to;
}
/** One matter goes to another session, with what was sent for it. Whose it was; undefined: there is no such matter, or it is that session's. */
export function moveThing(state: WakeState, id: string, to: string, now = Date.now()): string | undefined {
  const t = state.things?.[id], from = t?.owner;
  if (t === undefined || from === undefined || same(from, to)) return undefined;
  t.owner = to; t.moved = { from, at: now };
  for (const q of state.queue ?? []) if (q.thing === id) q.owner = to;
  for (const [sent, s] of Object.entries(state.senders ?? {})) if (s.thing === id) {
    s.owner = to; delete s.looked;
    // The chat itself stays with its host.
    for (const w of state.watches) if (w.id === sent && w.sole === undefined) w.owner = to;
  }
  return from;
}
/** Which session answers this message: it was passed to it, or it was woken by it. */
export function answering(state: WakeState, id: string | undefined, now = Date.now()): string | undefined {
  if (id === undefined) return undefined;
  const passed = passedTo(state, id, now);
  if (passed !== undefined) return passed.owner;
  const owner = Object.values(state.things ?? {}).find((t) => t.got?.id === id && now - t.at < QUIET_MS)?.owner ?? state.watches.find((w) => w.p2p === true && w.expires > now && w.replies.includes(id))?.owner;
  // The chat was that session's, and it is gone: anybody may answer.
  return owner !== undefined && state.watches.some((w) => w.sole?.gone !== undefined && same(w.owner, owner) && (w.replies.includes(id) || state.watches.some((x) => x.chat === w.chat && x.replies.includes(id)))) ? undefined : owner;
}
export function dropThings(state: WakeState, chat: string, owners?: readonly string[]): void {
  for (const t of Object.values(state.things ?? {})) if (t.chat === chat && (owners === undefined || owners.some((o) => same(t.owner, o)))) delete state.things![t.id];
}

/** The one matter that waits for them, by its last message. Undefined with none or several, or when the last word there was not a session's: it may answer that. */
export function onlyAsked(state: WakeState, chat: string, last: string | undefined, now: number): Claim | undefined {
  const open = thingsIn(state, chat, now).filter((t) => t.waits === "them");
  if (open.length !== 1 || (last !== undefined && (state.senders?.[last] === undefined || state.senders[last]!.got === true))) return undefined;
  const sent = Object.entries(state.senders ?? {}).filter(([, s]) => s.thing === open[0]!.id && s.got !== true && s.over !== true).sort(([, a], [, b]) => b.at - a.at)[0];
  return sent && { ...sent[1], id: sent[0] };
}

/** What a session has to know of the matters that others have in a chat, with the way to pass a message on. */
export function othersLine(app: string, rows: readonly Thing[], id: string, zh: boolean, now = Date.now()): string {
  const min = (t: Thing) => Math.max(1, Math.round((now - t.at) / 60_000)), list = rows.slice(-4).map((t) => zh
    ? "「" + t.title + "」归 " + t.owner + (t.waits === "them" ? "，在等对方答：" + short(t.asked ?? "", 80) : t.waits === "us" ? "，该它回" : "") + "（" + min(t) + " 分钟前）"
    : "\"" + t.title + "\" is with " + t.owner + (t.waits === "them" ? ", which asked: " + short(t.asked ?? "", 80) : t.waits === "us" ? ", which still has to answer" : "") + " (" + min(t) + " min ago)");
  const pass = "shikigami " + app + " pass " + id + " --to " + rows.at(-1)!.owner;
  return zh ? "这个聊天里别的会话手上还有事：" + list.join("；") + "。这条要是在说其中一件，别自己回，转过去：" + pass + "。一条里说了两件，就用 ocs 问清那个会话，合成一条回。"
    : "Other sessions have matters in this chat: " + list.join("; ") + ". If this message is about one of them, do not answer it, pass it on: " + pass + ". If it is about two, ask that session with ocs and send one answer for both.";
}

export type Host = { session: string } | { oncall: true } | null;
export interface ChatView { chat: string; app: string; name: string; group: boolean; host: Host; things: { id: string; title: string; session: string; waits: "them" | "us" | null; asked?: string; since: number; moved?: { from: string; at: number } }[]; queue: { id: string; thing: string | null; session: string; text: string; after: string; since: number }[] }
/** One chat, for the app and `list`. `host`: who has it when no session has it as a whole. */
export function chatView(state: WakeState, app: string, chat: string, host: Host = null, now = Date.now()): ChatView {
  const here = state.watches.filter((w) => w.chat === chat && w.expires > now), whole = here.find((w) => w.sole !== undefined);
  return { chat, app, name: whole?.sole?.name ?? "", group: whole?.sole?.group === true || here.some((w) => w.p2p === false), host: whole !== undefined && whole.sole!.gone === undefined ? { session: whole.owner } : host,
    things: thingsIn(state, chat, now).map((t) => ({ id: t.id, title: t.title, session: t.owner, waits: t.waits ?? null, ...(t.asked !== undefined ? { asked: t.asked } : {}), since: t.since, ...(t.moved !== undefined ? { moved: t.moved } : {}) })),
    queue: (state.queue ?? []).filter((q) => q.chat === chat).map((q) => ({ id: q.id, thing: q.thing ?? null, session: q.owner, text: q.text, after: q.after, since: q.since })) };
}
