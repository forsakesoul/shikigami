// Who waits for the user's answer, in every chat app. Mostly it costs nothing: whatever on-call reads anyway is noted here. An
// app that on-call does not read by itself is asked now and then, and only while the user has Shikigami's app in front of them.
import { unmark } from "../mark.ts";
import { messageTime } from "../wake.ts";
import { calledBy, greets, massy, plainOf, wishes } from "./greetings.ts";
import { ownNames } from "./lark/routing.ts";
import { mannerOf } from "./lark/manner.ts";
import { autoSince, commentOf, commentsIn, lookForComments, markComment, tidyComments } from "./moments.ts";
import type { LarkMessage } from "./lark/chat.ts";
import type { Target } from "./lark/oncall-policy.ts";
import type { Desk } from "./lark/oncall.ts";

/** One message, as much as the list needs. */
export interface Heard { chat: string; scope: Target["scope"]; name: string; mine: boolean; /** In a group: who wrote it. */ who: string; /** In a direct chat: the id of the other one. */ peer?: string; text: string; type: string; at: number; /** The user saw it in the app itself. */ seen?: boolean; /** Only that something was said there, not by whom. */ unsure?: true; /** The user's own, and it wishes them a happy New Year. */ wished?: true }
/** at: the last message that waits, from: the first. mine, drop: up to then the user answered, or wants no more of it. */
interface Wait extends Omit<Heard, "mine" | "unsure" | "wished"> { /** All that waits are New Year greetings. */ greets?: boolean; /** When the user last sent one. */ wished?: number; from: number; mine: number; drop: number; /** Nothing but thanks and the like. */ thanks: boolean }
export type Idle = "thanks" | "seen" | "dropped" | "wished";
export interface Waiting { id: string; app: Desk["app"]; account?: string; scope: Target["scope"]; name: string; who: string; /** The id of the other one in a direct chat. */ peer?: string; text: string; type: string; at: number; from: number; idle?: Idle; /** Nothing but a New Year greeting. mass: it reads as sent to many. unnamed: it is not noted what the user calls them. */ greeting?: { mass?: true; unnamed?: true }; /** A comment on a post of the user in WeChat Moments (moments.ts): the post, whether it answers a comment of theirs, and whether an answer can be sent from here. */ moment?: { post: string; mine: boolean; send: boolean } }

const KEY = "waits:", WANTED = "waits-wanted", LOOKED = "waits-looked", TRIED = "waits-tried";
const DAY = 86_400_000, KEEP_MS = 7 * DAY, FIRST_MS = 3 * DAY, WANTED_MS = 90_000;
/** How often an app is asked that on-call does not read by itself. WeChat copies its whole list of chats for it. */
export const everyMs = (app: string): number => (app === "wechat" ? 5 : 2) * 60_000;

const THANKS = /^(?:好的?[呀啊哦呢了的]?|好嘞|行|嗯+|哦+|收到|谢谢你?|多谢|感谢|辛苦了?|明白了?|知道了|了解了?|理解了?|懂了|清楚了?|可以了?|可以的|没问题|没事了?|没关系|不用了|不客气|客气了?|好[滴哒]|嗯呢|谢啦|辛苦啦|ok(?:ay)?|k|thanks?(?: you| a lot)?|thx|got it|noted|sure|great|perfect|will do|understood|no (?:problem|worries)|np|sounds good|makes sense|(?:(?:i'?m|we'?re) )?(?:on it|looking into it|checking)|ありがとう(?:ございます|ございました)?|了解(?:です|しました|いたしました)?|承知(?:です|しました|いたしました)|分かりました|わかりました|はい|理解しました|大丈夫です|問題(?:ない|ありません)です?|(?:muchas )?gracias|vale|entendido|perfecto|de acuerdo|sin problema|está bien|de nada)$/i;
/** They are at it themselves: "嗯嗯，小林在查了". Only beside a yes, or of themselves: "the boss is looking" alone may well want an answer. */
const AT_IT = /^(?!.*[你您吗呢])(我们?|咱们?)?.{0,12}?(?:正?在)(?:查|看|处理|弄|改|修|跟进?|排查|确认)(?:了|着|中|呢)$/;
/** Whoever asked has it settled: no answer is needed to the question before it either. */
const SETTLED = /^(?:(?:已经|现在|又|我)*(?:可以|好|解决|搞定|弄好|找到|没事)了|不用了|never ?mind|solved|fixed(?: it)?|(?:it )?works(?: now)?|found it|解決しました|もう大丈夫です|solucionado|resuelto|ya está|ya funciona)$/i;
/** Nothing to answer: thanks, a yes, or only a picture face. */
export function onlyThanks(type: string, text: string): boolean {
  if (type === "sticker") return true;
  if (type !== "text" || text.trim() === "" || /[?？¿]/.test(text)) return false;
  const thanks = (x: string) => THANKS.test(x) || THANKS.test(x.replace(/^(.{1,3}?)\1+$/u, "$1")) || SETTLED.test(x), all = clauses(text), yes = (x: string) => thanks(x) || x.split(/ +/).every(thanks);
  return all.every((x) => yes(x) || (AT_IT.test(x) && (AT_IT.exec(x)![1] !== undefined || all.some(yes))));
}
/** Without whom it names at its start. Faces come as a picture letter or as a name in brackets. */
const clauses = (text: string): string[] => text.replace(/^\s*(?:@\S+\s+)+/, "").replace(/\[[^\[\]\s]{1,12}\]/g, "").split(/[，,。.！!~～、;；\n]+/).map((x) => x.replace(/[^\p{L}\p{N}' ]/gu, "").trim()).filter(Boolean);
const settles = (type: string, text: string): boolean => type === "text" && onlyThanks(type, text) && clauses(text).some((x) => SETTLED.test(x));

/** What the two in a direct chat are called, as far as it is known. */
function namesIn(desk: Desk, x: Heard): string[] {
  const main = (desk as { main?: Desk }).main ?? desk, of = <T>(get: () => T): T | undefined => { try { return get(); } catch { return undefined; } };
  return [x.name, x.who, of(() => calledBy(main)(desk.app, x.peer)) ?? "", ...(of(() => ownNames(main.wake())) ?? [])];
}

/** Notes what was said. It may come again, and in any order. */
export function hear(desk: Desk, rows: readonly Heard[]): void {
  const now = Date.now(), byChat = new Map<string, Heard[]>();
  for (const x of rows) if (x.at > now - KEEP_MS && x.chat !== desk.get("self")) byChat.set(x.chat, [...(byChat.get(x.chat) ?? []), x]);
  for (const [chat, all] of byChat) {
    const old = desk.get<Wait | null>(KEY + chat);
    let w = old;
    for (const x of all.sort((a, b) => a.at - b.at)) {
      const open = w && w.at > Math.max(w.mine, w.drop);
      if (x.unsure) {
        // They were in that chat, so they most likely answered. Whoever reads it later and finds the other's words puts them back.
        if (w && open) w = x.at > w.at ? { ...w, mine: Math.max(w.mine, x.at - 1) } : { ...w, seen: true };
        continue;
      }
      if (x.mine) { w = { ...(w ?? { ...x, wished: undefined, at: 0, from: 0, drop: 0, thanks: false }), mine: Math.max(w?.mine ?? 0, x.at), ...(x.wished ? { wished: Math.max(w?.wished ?? 0, x.at) } : {}) }; continue; }
      if (w && x.at <= Math.max(w.mine, w.drop, w.at)) continue;
      const thanks = onlyThanks(x.type, x.text);
      // "Thanks" after a question does not answer the question. "It works now" does.
      if (w && open && thanks && !w.thanks && !settles(x.type, x.text)) { w = { ...w, at: x.at, seen: undefined }; continue; }
      const { mine: _, unsure: _u, wished: _w, ...said } = x;
      w = { ...said, greets: x.scope === "person" && wishes(x.type, x.text) && greets(x.type, unmark(x.text), namesIn(desk, x)) && (!open || w!.thanks || w!.greets === true), ...(w?.wished ? { wished: w.wished } : {}), text: unmark(x.text).trim().slice(0, 300), name: x.name || w?.name || "", from: open && !w!.thanks && !thanks ? w!.from : x.at, mine: w?.mine ?? 0, drop: w?.drop ?? 0, thanks };
    }
    if (w && JSON.stringify(w) !== JSON.stringify(old)) desk.set(KEY + chat, w);
  }
}

/** What waits in a chat, for an answer to it. */
export const waitOf = (desk: Desk, chat: string): Readonly<Wait> | undefined => desk.get<Wait | null>(KEY + chat) ?? undefined;

/** Is it for the user? In a group only what names them or answers them. */
function meant(m: LarkMessage, owner: string, own: ReadonlySet<string>): boolean {
  const x = m as LarkMessage & { to_me?: boolean; mentions?: unknown };
  return x.to_me === true || (Array.isArray(x.mentions) && x.mentions.some((p) => (p as { id?: string } | null)?.id === owner)) || (typeof m.reply_to === "string" && own.has(m.reply_to));
}
/** Lark tells the minute only. Within it the place in the chat decides, so that an answer in the same minute is seen as one. */
const timeOf = (m: LarkMessage): number | null => { const at = messageTime(m); return at === null || typeof (m as { time?: number }).time === "number" ? at : at + ((Number(m.message_position) || 0) % 59_999); };
/** The messages of a chat, as an app gives them: the newest first. shown: one whose answer waits for the user, so it is for them in a group too. */
export function heardIn(t: Pick<Target, "chat" | "scope" | "name">, messages: readonly LarkMessage[], owner: string, shown?: string): Heard[] {
  const own = new Set(messages.filter((m) => m.sender?.id === owner).map((m) => m.message_id!));
  // Several in one second, as WeChat counts them, keep their order.
  const times = messages.map(timeOf);
  for (let i = times.length - 2; i >= 0; i--) { const a = times[i], older = times[i + 1]; if (typeof a === "number" && typeof older === "number" && a <= older && older - a < 1_000) times[i] = older + 1; }
  return messages.flatMap((m, i): Heard[] => {
    const at = times[i]!, mine = m.sender?.id === owner;
    if (at === null || m.deleted || m.msg_type === "system" || !m.sender?.id || (!mine && (m.sender.sender_type ?? "user") !== "user") || (t.scope === "group" && !mine && m.message_id !== shown && !meant(m, owner, own))) return [];
    return [{ chat: t.chat, scope: t.scope, name: t.name, mine, who: t.scope === "group" && !mine ? m.sender.name ?? "" : "", ...(t.scope === "person" && !mine ? { peer: m.sender.id } : {}), text: mine ? "" : m.content ?? "", ...(mine && wishes(m.msg_type ?? "text", unmark(m.content ?? "")) ? { wished: true as const } : {}), type: mine ? "text" : m.msg_type ?? "text", at }];
  });
}

/** The user has the app in front of them. */
export function wantWaiting(main: Desk, now: number): void { if (now - (main.get<number>(WANTED) ?? 0) > WANTED_MS / 3) main.set(WANTED, now); }

/** One look at the apps that are due. */
export async function lookForWaiting(main: Desk, now = Date.now()): Promise<void> {
  if (now - (main.get<number>(WANTED) ?? 0) > WANTED_MS) {
    if (!main.get("paused")) for (const d of [main, ...main.others]) {
      if (d.app === "wechat" && autoSince(d) && !d.get("paused")) await lookForComments(d, now).catch(() => {});
    }
    return;
  }
  const all = [main, ...main.others];
  // Beside the chats, which wait for nothing here.
  const comments = all.map(async (d) => { if (d.plan()) await lookForComments(d, now).catch(() => {}); });
  await Promise.all(all.map(async (d) => {
    const p = d.plan() as ReturnType<Desk["plan"]> | undefined, last = d.get<number>(LOOKED) ?? 0;
    if (!p || !d.api.glance || now - Math.max(last, d.get<number>(TRIED) ?? 0) < everyMs(d.app)) return;
    // Under "cover all" its own rounds bring everything; only what was there before is asked for, once. In WeChat they do not
    // tell who wrote last in a chat that is shut, since that one is not opened.
    if (last > 0 && p.allSince > 0 && !(d.app === "wechat" && p.excluded.length > 0)) { d.set(LOOKED, now); return; }
    d.set(TRIED, now);
    try {
      if (!d.api.owner) d.ready();
      if (d.api.owner !== p.owner) return;
      await d.api.glance(Math.max(last - 60_000, now - FIRST_MS));
      d.set(LOOKED, now);
    } catch { /* what is known stays, and it is tried again */ }
  }));
  await Promise.all(comments);
}
export async function followWaiting(main: Desk): Promise<void> {
  for (let tidied = 0; !main.stopping; await Bun.sleep(5_000)) {
    await lookForWaiting(main).catch(() => {});
    if (Date.now() - tidied > 3_600_000) { tidied = Date.now(); for (const d of [main, ...main.others]) tidyWaiting(d, tidied); }
  }
}

const FIRST = /老板|上级|领导|主管|客户|甲方|上司|顧客|取引先|お客|\b(?:boss|manager|customer|client|jefe|jefa|cliente)\b/i;
/** The list, those the user tagged as their boss or a customer first, then who has waited longest. asking: chats whose question is shown with its options. */
export function waitingView(desks: readonly Desk[], now: number, tagsOf: (desk: Desk, peer: string) => readonly string[], asking: ReadonlySet<string>): Waiting[] {
  const out: (Waiting & { first: boolean })[] = desks.flatMap((d) => commentsIn(d, now).map((w) => ({ ...w, first: false })));
  for (const d of desks) for (const { v } of d.db.query("select v from local where k glob 'waits:*' and v!='null'").all() as { v: string }[]) {
    const w = JSON.parse(v) as Wait;
    if (now - w.at > KEEP_MS || w.at <= w.mine || asking.has(w.chat)) continue;
    // Read in the app itself, and left alone for a day: they do not mean to answer.
    const idle: Idle | undefined = w.at <= w.drop ? "dropped" : w.thanks || onlyThanks(w.type, w.text) ? "thanks" : w.greets && w.wished !== undefined && w.at - w.wished < FIRST_MS ? "wished" : w.seen && now - w.at > DAY ? "seen" : undefined;
    out.push({ id: w.chat, app: d.app, ...(d.label ? { account: d.label } : {}), scope: w.scope, name: w.name || w.who, who: w.who, ...(w.peer ? { peer: w.peer } : {}), text: w.type === "text" || w.type === "post" ? w.text : "", type: w.type, at: w.at, from: w.from, ...(idle ? { idle } : w.greets && w.scope === "person" && !answersItself(d, w.chat) ? { greeting: { ...(massy(w.text) ? { mass: true as const } : {}) } } : {}), first: w.peer !== undefined && tagsOf(d, w.peer).some((t) => FIRST.test(t)) });
  }
  // The same words from two people were sent to many.
  const same = new Map<string, number>();
  for (const w of out) if (w.greeting && [...plainOf(w.text)].length >= 12) same.set(plainOf(w.text), (same.get(plainOf(w.text)) ?? 0) + 1);
  for (const w of out) if (w.greeting && (same.get(plainOf(w.text)) ?? 0) > 1) w.greeting.mass = true;
  return out.sort((a, b) => Number(!!a.idle) - Number(!!b.idle) || Number(b.first) - Number(a.first) || a.from - b.from).slice(0, 100).map(({ first: _, ...x }) => x);
}
/** On-call answers there by itself, as the user chose: nothing is asked of them. */
function answersItself(d: Desk, chat: string): boolean {
  const p = d.plan() as ReturnType<Desk["plan"]> | undefined;
  return !!p && !d.get("paused") && !d.get("drill") && (p.targets[chat] !== undefined || (p.allSince > 0 && !p.excluded.includes(chat))) && mannerOf(d, chat) !== "careful";
}
/** No answer needed. It comes back when they write again. */
export function dropWaiting(desk: Desk, chat: string): boolean {
  if (commentOf(desk, chat)) return markComment(desk, chat, { drop: true });
  const w = desk.get<Wait | null>(KEY + chat);
  if (!w || w.at <= Math.max(w.mine, w.drop)) return false;
  desk.set(KEY + chat, { ...w, drop: w.at });
  return true;
}
/** It needs one after all. */
export function undropWaiting(desk: Desk, chat: string): boolean {
  if (commentOf(desk, chat)) return markComment(desk, chat, { drop: false });
  const w = desk.get<Wait | null>(KEY + chat);
  if (!w || w.drop === 0 || w.at > w.drop) return false;
  desk.set(KEY + chat, { ...w, drop: 0 });
  return true;
}
/** Nothing older is shown, so nothing older is kept. */
export function tidyWaiting(desk: Desk, now: number): void {
  tidyComments(desk, now);
  desk.db.run("delete from local where k glob 'waits:*' and max(json_extract(v,'$.at'),json_extract(v,'$.mine'))<?", [now - KEEP_MS]);
}
