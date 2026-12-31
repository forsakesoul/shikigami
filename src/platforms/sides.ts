// A group that on-call covers and in which a session that never took it keeps writing: two sides answer there. The user hears of it
// once and picks one, or leaves both. Sessions in direct chats have their matters there (src/things.ts), so those do not count.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { APPS, localeOf, type ChatApp, type Locale } from "../i18n.ts";
import { handedTo, SENT_KEEP_MS, type WakeState } from "../wake.ts";
import { ONCALL } from "../things.ts";
import { release } from "./lark/handoff.ts";
import { Desk, home } from "./lark/oncall.ts";
import { permitted, type Target } from "./lark/oncall-policy.ts";
import { clear, tell } from "./lark/notify.ts";
import { chatPlatform } from "./index.ts";
import { sideDir } from "./side-faults.ts";

/** One or two messages for the user are no second side, nor are several in a row. */
const LEAST = 3, APART_MS = 10 * 60_000, WITHIN_MS = 24 * 3_600_000, LOOK_MS = 60_000;
export type Pick = "session" | "oncall" | "both";
/** What was asked about a group, and what the user said. `sole`: the hand-over that the answer made. */
interface Said { owner: string; at: number; pick?: Pick; sole?: number }
export interface Both { app: ChatApp; chat: string; name: string; owner: string; at: number }
const key = (chat: string) => "sides:" + chat;
const said = (desk: Desk, chat: string): Said | undefined => desk.get<Said | null>(key(chat)) ?? undefined;
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Does a session have this group, or read all of it? */
const followed = (state: WakeState, chat: string, now: number): boolean => handedTo(state, chat, now) !== undefined || state.watches.some((w) => w.chat === chat && w.owner !== ONCALL && w.chatWide && w.expires > now) ||
  (state as { party?: { members?: { chat: string }[] } }).party?.members?.some((m) => m.chat === chat) === true;
/** The group, where on-call answers in it. */
function covered(desk: Desk, chat: string): Target | undefined {
  const p = desk.plan(), t = p?.targets[chat] ?? (p?.allSince ? desk.rooms().find((r) => r.target.chat === chat)?.target : undefined);
  return t !== undefined && t.scope === "group" && permitted(p, t) ? t : undefined;
}
/** What sessions sent, by chat. */
function wrote(state: WakeState, now: number): Map<string, { owner: string; at: number }[]> {
  const by = new Map<string, { owner: string; at: number }[]>();
  for (const s of [...Object.values(state.senders ?? {}).filter((s) => s.got !== true && s.owner !== ONCALL), ...(state.lost ?? [])]) if (now - s.at < WITHIN_MS) by.set(s.chat, [...(by.get(s.chat) ?? []), s]);
  return by;
}
/** The session that keeps writing there; the last one, if there are several. */
function keeps(rows: { owner: string; at: number }[]): { owner: string; at: number } | undefined {
  const found = [...new Set(rows.map((r) => r.owner))].flatMap((owner) => {
    let n = 0, last = -Infinity;
    for (const { at } of rows.filter((r) => r.owner === owner).sort((a, b) => a.at - b.at)) if (at - last >= APART_MS) { n++; last = at; }
    return n >= LEAST ? [{ owner, at: last }] : [];
  });
  return found.sort((a, b) => b.at - a.at)[0];
}
/** The groups of one app that two sides answer in and that the user said nothing about. `live`: does the session run? */
export function bothIn(desk: Desk, live: (owner: string) => boolean, now = Date.now(), state: WakeState = desk.wake()): Both[] {
  return [...wrote(state, now)].flatMap(([chat, rows]) => {
    const w = keeps(rows), t = w && live(w.owner) && !followed(state, chat, now) ? covered(desk, chat) : undefined, before = said(desk, chat);
    return w === undefined || t === undefined || before?.pick !== undefined ? [] : [{ app: desk.app as ChatApp, chat, name: t.name, owner: w.owner, at: before?.at ?? w.at }];
  });
}

const words: Record<Locale, { title: (group: string) => string; look: string; asks: (session: string) => string; now: (session: string) => string; session: (session: string) => string; oncall: (session: string) => string; both: string; otherwise: string; list: string }> = {
  zh: { title: (g) => "「" + g + "」有两边在回", look: "值班和一个会话都在这个群里回。在式神 App 的「对话 › 等你回」里选一边。", asks: (x) => "值班和会话「" + x + "」都在这个群里回", now: (x) => "现在对方接着「" + x + "」的话说的归它，其余归值班。",
    session: (x) => "交给「" + x + "」，直接发。想收回，在对话页把这个群换回值班", oncall: (x) => "交给值班，「" + x + "」不再往这里发", both: "先都留着，不再提醒", otherwise: "两边照旧", list: "这些群现在有两边在回。正式代答以后，对方发一条可能收到两个回复。可以先取消，在「对话 › 等你回」里选好一边：" },
  en: { title: (g) => "Two sides answer in " + g, look: "On-call and a session both answer in this group. Pick one in the Shikigami app under Chats › Waiting.", asks: (x) => "On-call and the session “" + x + "” both answer here", now: (x) => "What answers “" + x + "” goes to it, the rest to on-call.",
    session: (x) => "“" + x + "” takes it and sends without asking. To take it back, give the group to on-call on the Chats page", oncall: (x) => "On-call takes it, “" + x + "” stops writing here", both: "Keep both, do not remind me", otherwise: "both go on", list: "Two sides answer in these groups now. Once on-call answers for real, people there may get two replies to one message. You can cancel and pick a side first under Chats › Waiting:" },
  ja: { title: (g) => "「" + g + "」に二者が返信しています", look: "当番とセッションの両方がこのグループで返信しています。式神アプリの「チャット › 返信待ち」でどちらかを選んでください。", asks: (x) => "当番とセッション「" + x + "」の両方が返信しています", now: (x) => "「" + x + "」への返事はそのセッションに、ほかは当番に届きます。",
    session: (x) => "「" + x + "」に任せ、確認なしで送る。戻すときは、チャットのページでこのグループを当番に替えます", oncall: (x) => "当番に任せ、「" + x + "」はここに書かない", both: "このまま両方、もう知らせない", otherwise: "両方そのまま", list: "次のグループでは今、二者が返信しています。本番にすると、1 通に 2 つの返信が届くことがあります。いったんキャンセルして「チャット › 返信待ち」で先に選べます：" },
  es: { title: (g) => "En " + g + " responden dos", look: "La guardia y una sesión responden en este grupo. Elige una en la app Shikigami, en Chats › Esperan.", asks: (x) => "Aquí responden la guardia y la sesión «" + x + "»", now: (x) => "Lo que responde a «" + x + "» le llega a ella; el resto, a la guardia.",
    session: (x) => "Se lo queda «" + x + "» y envía sin preguntar. Para recuperarlo, dale el grupo a la guardia en la página Chats", oncall: (x) => "Se lo queda la guardia; «" + x + "» deja de escribir aquí", both: "Dejar las dos, sin más avisos", otherwise: "siguen las dos", list: "En estos grupos responden dos ahora. Si la guardia responde de verdad, puede haber dos respuestas a un mismo mensaje. Puedes cancelar y elegir antes en Chats › Esperan:" },
};
/** Read by the session. */
const told = {
  en: { stop: (app: string, name: string, chat: string) => "[" + app + "] Your user left the group " + name + " (" + chat + ") to on-call. Do not write there any more; answers there no longer wake you. Something you still have for it: tell your user.",
    refused: "Not sent: the user left this group to on-call. If they told you in this session to send exactly this now, run the same command with ", first: (take: string) => "On-call answers in this group. A message now and then is fine. To follow it for longer, take it first, so that only one of you answers: " + take, wish: "The user wants for this chat: " },
  zh: { stop: (app: string, name: string, chat: string) => "[" + app + "] 用户把群「" + name + "」（" + chat + "）留给值班了。别再往那里发，那里的回答也不再叫醒你。手上还有要说的，告诉用户。",
    refused: "没发出去：用户把这个群留给值班了。用户在这个会话里让你现在就发这一条，就在同一条命令里加 ", first: (take: string) => "这个群值班在管。偶尔替用户发一条没关系；要长期接，先接手，免得两边都回：" + take, wish: "用户对这个聊天的要求：" },
};
const text = (lang: Locale) => (lang === "zh" ? told.zh : told.en);

const PICKS = (app: ChatApp): Pick[] => (app === "slack" ? ["oncall", "both"] : ["session", "oncall", "both"]); // a channel of Slack cannot be given to one session
const ID = "sides|";
/** For the app: the same shape as other questions with options. */
export const question = (x: Both, session: string, l: Locale) => ({ id: ID + x.app + "|" + x.chat, who: "", name: x.name, at: x.at, sides: true, question: words[l].asks(session), background: words[l].now(session),
  options: PICKS(x.app).map((p) => (p === "both" ? words[l].both : words[l][p](session))), best: -1, otherwise: words[l].otherwise });
export function pickOf(id: string, at: number): { app: ChatApp; chat: string; pick: Pick } | undefined {
  const [, app = "", ...chat] = id.startsWith(ID) ? id.split("|") : [], pick = app in APPS ? PICKS(app as ChatApp)[at] : undefined;
  return pick === undefined ? undefined : { app: app as ChatApp, chat: chat.join("|"), pick };
}
export const isSides = (id: string): boolean => id.startsWith(ID);
const notice = (x: Both) => "sides:" + x.app + ":" + x.chat;

/** Shown before a trial ends; undefined where nothing is open. `session`: its name for the user. */
export const listed = (rows: Both[], session: (owner: string) => string, l: Locale): string | undefined => (rows.length === 0 ? undefined : [words[l].list, ...rows.map((x) => "· " + x.name + " · " + APPS[x.app][l] + " · " + session(x.owner))].join("\n"));

/** The user picked. For a session the chat has changed hands by now. */
export async function settle(main: Desk, desk: Desk, x: Both, pick: Pick, deliver: (owner: string, text: string) => Promise<unknown>, lang: Locale, now = Date.now()): Promise<void> {
  const P = chatPlatform(x.app), sole = pick === "session" ? handedTo(desk.wake(), x.chat, now)?.sole?.at : undefined;
  desk.set(key(x.chat), { owner: x.owner, at: now, pick, ...(sole !== undefined ? { sole } : {}) } satisfies Said);
  clear(main, notice(x));
  if (pick !== "oncall") return;
  // Answers to what it wrote are on-call's from here on: the session could not answer them.
  release(process.env, x.chat, P, [x.owner.toLowerCase()]);
  await deliver(x.owner, text(lang).stop(APPS[x.app][lang], x.name, x.chat));
}

/** The desk of the app whose chat this is, if on-call was ever set up. */
function withDesk<T>(app: ChatApp, chat: string, use: (desk: Desk) => T): T | undefined {
  const dir = app === "lark" ? home() : sideDir(app, chat);
  if (!existsSync(join(dir, "desk.sqlite"))) return undefined;
  const desk = app === "lark" ? new Desk() : new Desk(undefined, dir);
  try { return use(desk); } finally { desk.db.close(); }
}
/** Before a session writes: `no`, why it may not; `hint`, what it should know the first time. `flag`: how the user's order gets by. */
export function before(app: ChatApp, chat: string, who: () => readonly string[], state: WakeState, lang: Locale, flag: string, now = Date.now(), open: typeof withDesk = withDesk): { no?: string; hint?: string } {
  if (followed(state, chat, now)) return {};
  return open(app, chat, (desk) => {
    if (covered(desk, chat) === undefined) return {};
    const me = who(), s = said(desk, chat), mine = (o: string) => me.some((x) => same(x, o));
    if (s?.pick === "oncall" && mine(s.owner)) return { no: text(lang).refused + flag };
    const known = me.length === 0 || s?.pick === "both" || Object.values(state.senders ?? {}).some((x) => x.chat === chat && x.got !== true && now - x.at < SENT_KEEP_MS && mine(x.owner));
    return known || app === "slack" ? {} : { hint: text(lang).first(app === "lark" ? "shikigami lark party join " + chat : "shikigami " + app + " take '" + chat + "'") };
  }) ?? {};
}
/** Did the user themselves give this group to the session that has it now, to write there without asking? Not one that it took itself. */
export function freely(desk: Desk, state: WakeState, chat: string, now = Date.now()): boolean {
  const s = said(desk, chat), w = handedTo(state, chat, now);
  return s?.pick === "session" && s.sole !== undefined && w !== undefined && w.sole!.at === s.sole && same(w.owner, s.owner);
}
/** What the user wants in this chat, for the session that gets it. */
export const wishFor = (app: ChatApp, chat: string, lang: Locale): string => withDesk(app, chat, (desk) => { const wish = desk.get<string | null>("note:" + chat); return wish ? text(lang).wish + wish : ""; }) ?? "";

/** One look of the service: the user is told of each group once. */
export async function lookAtSides(main: Desk, live: () => Promise<((owner: string) => boolean) | undefined>, now = Date.now()): Promise<void> {
  const desks = [main, ...main.others].filter((d) => d.plan() && Object.hasOwn(APPS, d.app));
  if (!desks.some((d) => bothIn(d, () => true, now).length > 0)) return;
  const runs = await live();
  if (runs === undefined) return;
  for (const d of desks) for (const x of bothIn(d, runs, now)) {
    if (said(d, x.chat) !== undefined) continue;
    d.set(key(x.chat), { owner: x.owner, at: now } satisfies Said);
    const w = words[localeOf(main.get("locale"))], title = w.title(x.name);
    await tell(main, title + "\n" + w.look, { id: notice(x), tier: "fault", title, body: w.look, open: { page: "chats", chat: x.chat, app: d.app } }, now);
  }
}
export async function followSides(main: Desk, live: Parameters<typeof lookAtSides>[1]): Promise<void> {
  while (!main.stopping) { await Bun.sleep(LOOK_MS); await lookAtSides(main, live).catch(() => {}); }
}
