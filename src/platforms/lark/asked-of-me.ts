// Somebody else's session asks the user to decide, in a direct chat (choices.ts). Nobody but the user answers that: here it is
// kept, so that they can pick an option in the app or on the tab. The answer goes out as their own message in that chat.
import { randomUUID } from "node:crypto";
import type { Desk } from "./oncall.ts";
import type { LarkMessage } from "./chat.ts";
import { LETTERS, option, questions, read, type Question } from "../../choices.ts";
import { unmark } from "../../mark.ts";
import type { Locale } from "../../i18n.ts";
import { messageTime } from "../../wake.ts";
import { larkOut } from "./mark.ts";
import { verdict } from "./verdict.ts";

type Item = Question & { done?: number; /** So that a second try does not send it twice. */ key?: string };
export type Asking = { message: string; chat: string; who: string; name: string; at: number; items: Item[]; looked?: number };
export const askingWords: Record<Locale, { title: (who: string) => string; pick: string; drop: string; best: string; otherwise: string }> = {
  zh: { title: (w) => "替 " + w + " 决定（选了会从你的飞书回给对方）", pick: "选这个", drop: "不用管", best: "（对方建议）", otherwise: "不答的话：" },
  en: { title: (w) => "Decide for " + w + " (your choice goes out from your Lark)", pick: "Pick", drop: "Skip", best: " (advised)", otherwise: "Without an answer: " },
  ja: { title: (w) => w + " さんの代わりに決める（選ぶと、あなたの Lark から返信します）", pick: "これにする", drop: "対応しない", best: "（おすすめ）", otherwise: "返事がない場合: " },
  es: { title: (w) => "Decide por " + w + " (tu elección sale desde tu Lark)", pick: "Elegir", drop: "Omitir", best: " (recomendado)", otherwise: "Sin respuesta: " },
};
const KEY = "asks-me:", KEEP_MS = 14 * 86_400_000, LOOK_MS = 5 * 60_000;
const list = (desk: Desk): Asking[] => (desk.db.query("select v from local where k glob 'asks-me:*' and v!='null' order by rowid").all() as { v: string }[]).map((r) => JSON.parse(r.v) as Asking).sort((a, b) => a.at - b.at);
const save = (desk: Desk, a: Asking) => desk.set(KEY + a.message, a);
export const asksToDecide = (m: LarkMessage, owner: string): boolean => !m.deleted && m.sender?.sender_type === "user" && m.sender.id !== owner && m.msg_type === "text" && questions(unmark(m.content ?? "")).length > 0;

/** What a direct chat shows, as it was read: new questions, those that the user answered there, and those taken back. */
export async function noteAsking(desk: Desk, chat: { chat: string; name: string }, messages: LarkMessage[], at: number): Promise<void> {
  const me = desk.plan()?.owner;
  if (!me) return;
  const known = new Map(list(desk).map((a) => [a.message, a]));
  for (const a of known.values()) if (at - a.at > KEEP_MS) desk.db.run("delete from local where k=?", [KEY + a.message]);
  for (const m of messages) {
    if (!m.message_id || known.has(m.message_id) || !asksToDecide(m, me)) continue;
    const a: Asking = { message: m.message_id, chat: chat.chat, who: m.sender!.id!, name: chat.name, at: messageTime(m) ?? at, items: questions(unmark(m.content!)) };
    if (at - a.at <= KEEP_MS) { save(desk, a); known.set(a.message, a); }
  }
  const here = [...known.values()].filter((a) => a.chat === chat.chat), open = here.filter((a) => a.items.some((x) => !x.done));
  for (const a of open) {
    let items = a.items, looked = a.looked;
    const place = messages.findIndex((m) => m.message_id === a.message); // the newest is first; a question further back is not in there
    if (messages[place]?.deleted) items = items.map((x) => ({ ...x, done: x.done ?? at }));
    for (const m of place < 0 ? messages : messages.slice(0, place)) {
      if (m.sender?.id !== me || m.deleted || !m.content) continue;
      // Without a quote it is clear only while nothing else is asked there.
      if (m.reply_to ? m.reply_to !== a.message : open.length > 1) continue;
      const text = unmark(m.content);
      items = items.map((x) => { const r = x.done ? undefined : read(text, x, x.n, x.of); return r === undefined || (r === "unclear" && !m.reply_to) || (r !== "unclear" && r.kind === "words" && !m.reply_to) ? x : { ...x, done: at }; });
    }
    if (items.some((x) => !x.done) && at - (looked ?? 0) >= LOOK_MS) {
      looked = at;
      const got = ((await desk.api.get("im", "reactions", "list", "--params", JSON.stringify({ message_id: a.message, page_size: 50 })).catch(() => ({}))).items ?? []) as { reaction_type?: { emoji_type?: string }; operator?: { operator_id?: string }; action_time?: string }[];
      if (verdict(got.map((i) => ({ emoji: i.reaction_type?.emoji_type, by: i.operator?.operator_id, at: Number(i.action_time) || at })), me)) items = items.map((x) => ({ ...x, done: x.done ?? at }));
    }
    const now = desk.get<Asking | null>(KEY + a.message); // the user may have answered in the app meanwhile
    if (now) save(desk, { ...now, looked, items: now.items.map((x, i) => (x.done || !items[i]!.done ? x : { ...x, done: items[i]!.done })) });
  }
}

/** For the app and the tab, the oldest first. The ID names the message and the number in it. */
export const askingView = (desk: Desk) => list(desk).flatMap((a) => a.items.filter((x) => !x.done).map((x) => ({ id: a.message + "#" + x.n, who: a.who, name: a.name, at: a.at, question: x.question, background: x.background, options: x.options, best: x.best, otherwise: x.otherwise })));
/** The chats with a question that is still open. */
export const askingChats = (desk: Desk): Set<string> => new Set(list(desk).filter((a) => a.items.some((x) => !x.done)).map((a) => a.chat));
/** The user's own answer: an option, or their words. It goes out as a reply to the question. False: it is answered or gone. */
export async function answerAsking(desk: Desk, id: string, answer: { pick: number } | { said: string }, at = Date.now()): Promise<boolean> {
  const [message = "", n = ""] = id.split("#"), get = () => desk.get<Asking | null>(KEY + message), change = (more: Partial<Item>) => { const a = get(); if (a) save(desk, { ...a, items: a.items.map((x) => (x.n === Number(n) ? { ...x, ...more } : x)) }); };
  const a = get(), item = a?.items.find((x) => x.n === Number(n));
  if (!a || !item || item.done || ("pick" in answer && !item.options[answer.pick]) || ("said" in answer && !answer.said.trim())) return false;
  if (desk.api.identity() !== desk.plan()?.owner) throw Error("Lark login changed");
  const said = "pick" in answer ? option(item, answer.pick) : answer.said.trim(), text = item.of > 1 ? n + ("pick" in answer ? LETTERS[answer.pick] + "（" + item.options[answer.pick] + "）" : ": " + said) : said;
  const key = item.key ?? randomUUID();
  change({ done: at, key }); // a second click finds it answered
  try {
    const sent = await desk.api.get("im", "+messages-reply", "--message-id", a.message, "--msg-type", "text", "--content", JSON.stringify({ text: larkOut(text, { chat: a.chat, person: a.who, approved: true }) }), "--idempotency-key", key);
    if (typeof sent?.message_id !== "string") throw Error("Unconfirmed send");
  } catch (error) { change({ done: undefined }); throw error; }
  return true;
}
/** Not to be answered here: it leaves the list, and nothing goes out. */
export function dropAsking(desk: Desk, id: string, at = Date.now()): boolean {
  const [message = "", n = ""] = id.split("#"), a = desk.get<Asking | null>(KEY + message);
  if (!a?.items.some((x) => x.n === Number(n) && !x.done)) return false;
  save(desk, { ...a, items: a.items.map((x) => (x.n === Number(n) ? { ...x, done: at } : x)) });
  return true;
}
