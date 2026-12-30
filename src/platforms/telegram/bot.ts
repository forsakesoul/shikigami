// A bot of Telegram's as the ears and mouth of a front desk (front/), over the official Bot API. It has nothing to do with
// the user's own account (gramjs.ts). The token is the whole bot, and it is part of every address: so no error, log or
// answer from here carries an address or what fetch said about it.
import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { ChannelError, type Channel, type Heard, type News } from "../../front/channel.ts";
import { telegramSessionPath } from "./gramjs.ts";

export const TOKEN = "[0-9]{6,12}:[A-Za-z0-9_-]{30,50}";
export interface Bot { token: string; id: string; username: string; name: string }
export const botPath = (env: NodeJS.ProcessEnv): string => join(dirname(telegramSessionPath(env, false)!), "telegram-bot.json");
export function readBot(env: NodeJS.ProcessEnv): Bot | null {
  try {
    const b = JSON.parse(readFileSync(botPath(env), "utf8")) as Partial<Bot>;
    if (typeof b.token === "string" && new RegExp("^" + TOKEN + "$").test(b.token) && typeof b.id === "string" && typeof b.username === "string" && /^\w{3,40}$/.test(b.username)) return { token: b.token, id: b.id, username: b.username, name: String(b.name ?? "") };
  } catch { /* none */ }
  return null;
}
export function writeBot(env: NodeJS.ProcessEnv, bot: Bot): void {
  const path = botPath(env), next = path + "." + process.pid + ".new";
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  try { writeFileSync(next, JSON.stringify(bot) + "\n", { mode: 0o600 }); chmodSync(next, 0o600); renameSync(next, path); } catch (e) { rmSync(next, { force: true }); throw e; }
}
export const forgetBot = (env: NodeJS.ProcessEnv): void => rmSync(botPath(env), { force: true });
/** Changes with a new token too, and gives nothing of it away. */
export const accountOf = (b: Bot): string => "telegram-bot:" + b.id + ":" + createHash("sha256").update(b.token).digest("hex").slice(0, 12);

const LISTEN_S = 25, CALL_MS = 20_000;
type Reply = { ok?: boolean; result?: unknown; error_code?: number; description?: string; parameters?: { retry_after?: number } };
/** One call. "moved": the group has another ID now. */
export async function botCall(token: string, method: string, body: object, fetchImpl: typeof fetch = fetch, signal?: AbortSignal, ms = CALL_MS): Promise<unknown> {
  const writes = method === "sendMessage";
  let r: Reply;
  try {
    const res = await fetchImpl("https://api.telegram.org/bot" + token + "/" + method, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), redirect: "error", signal: AbortSignal.any([AbortSignal.timeout(ms), ...(signal ? [signal] : [])]) });
    r = (await res.json()) as Reply;
  } catch (e) {
    // Without a connection nothing went out. After that nobody knows.
    const never = ["ConnectionRefused", "FailedToOpenSocket", "ENOTFOUND", "ECONNREFUSED"].includes(String((e as { code?: unknown } | null)?.code));
    throw new ChannelError(writes && !never ? "unsure" : "line");
  }
  if (r?.ok === true) return r.result;
  const code = r?.error_code;
  if (code === 401 || code === 404) throw new ChannelError("key");
  if (code === 409) throw new ChannelError("taken");
  if (code === 429) throw new ChannelError("slow", Math.min(3600, Math.max(1, Number(r.parameters?.retry_after) || 5)) * 1000);
  if (typeof code === "number" && code >= 400 && code < 500) throw new ChannelError("no");
  throw new ChannelError(writes ? "unsure" : "line");
}

type User = { id?: number; is_bot?: boolean; first_name?: string; last_name?: string; username?: string };
type Entity = { type?: string; offset?: number; length?: number; user?: User };
type Chat = { id?: number; type?: string; title?: string };
type Message = {
  message_id?: number; date?: number; chat?: Chat; from?: User; sender_chat?: Chat; text?: string; caption?: string; entities?: Entity[]; caption_entities?: Entity[];
  reply_to_message?: Message; message_thread_id?: number; is_topic_message?: boolean; is_automatic_forward?: boolean; migrate_to_chat_id?: number;
  photo?: unknown; document?: unknown; video?: unknown; voice?: unknown; audio?: unknown; sticker?: unknown; animation?: unknown; video_note?: unknown;
};
type Update = { update_id?: number; message?: Message; my_chat_member?: { chat?: Chat; new_chat_member?: { status?: string; is_member?: boolean } } };
const inGroup = (c?: Chat): c is Chat & { id: number } => typeof c?.id === "number" && (c.type === "group" || c.type === "supergroup");
const kindOf = (m: Message): string | undefined => (m.photo ? "image" : m.document && !m.animation ? "file" : m.video || m.voice || m.audio || m.sticker || m.animation || m.video_note ? "other" : undefined);

/** What a message says to the bot; undefined when it is not for it. Whatever comes in beyond that is dropped here, unread. */
export function toBot(m: Message, bot: Pick<Bot, "id" | "username">): string | undefined {
  const text = m.text ?? m.caption ?? "", at = "@" + bot.username.toLowerCase();
  let rest = text, meant = m.reply_to_message?.from?.id !== undefined && String(m.reply_to_message.from.id) === bot.id;
  // From the end, so that the places of the others stay right.
  for (const e of [...(m.entities ?? m.caption_entities ?? [])].sort((a, b) => (b.offset ?? 0) - (a.offset ?? 0))) {
    const from = e.offset ?? 0, to = from + (e.length ?? 0), word = text.slice(from, to).toLowerCase();
    const cut = () => { meant = true; rest = rest.slice(0, from) + rest.slice(to); };
    if (e.type === "mention" && word === at) cut();
    else if (e.type === "text_mention" && String(e.user?.id) === bot.id) meant = true;
    else if (e.type === "bot_command" && from === 0) {
      if (word === "/start" + at) return undefined; // Telegram writes it when the bot is added
      if (word.endsWith(at)) cut();
      else if (word.includes("@")) return undefined; // for another bot
    }
  }
  return meant ? rest.replace(/[ \t]{2,}/g, " ").trim() : undefined;
}
export function newsOf(u: Update, bot: Pick<Bot, "id" | "username">, readsAll = false): News[] {
  const c = u.my_chat_member;
  if (c) {
    if (!inGroup(c.chat)) return [];
    const id = String(c.chat.id), now = c.new_chat_member, status = now?.status;
    return status === "left" || status === "kicked" || (status === "restricted" && now?.is_member === false) ? [{ left: id }] : [{ group: { id, name: c.chat.title ?? "", all: readsAll || status === "administrator" } }];
  }
  const m = u.message;
  if (!m || !inGroup(m.chat) || typeof m.message_id !== "number") return [];
  const group = String(m.chat.id);
  if (typeof m.migrate_to_chat_id === "number") return [{ moved: { from: group, to: String(m.migrate_to_chat_id) } }];
  const out: News[] = [{ group: { id: group, name: m.chat.title ?? "" } }], text = toBot(m, bot);
  // An admin who writes in the group's name comes as a bot of Telegram's.
  if (text === undefined || m.is_automatic_forward || (m.from?.is_bot && !m.sender_chat)) return out;
  const who = m.sender_chat?.id ?? m.from?.id, kind = kindOf(m), to = m.reply_to_message, topic = m.is_topic_message ? m.message_thread_id : undefined;
  if (who === undefined) return out;
  const theirs = to?.from?.id !== undefined && to.from.id === m.from?.id && !to.sender_chat ? to.text ?? to.caption ?? "" : "", mine = to?.from?.id !== undefined && String(to.from.id) === bot.id;
  const whole = [theirs, text].filter((x) => x !== "").join("\n"), beside = to !== undefined && !mine && theirs === "" && to.message_id !== topic;
  if (whole === "" && kind === undefined && !beside) return out; // only the name of the bot
  const heard: Heard = {
    group, id: String(m.message_id), at: (m.date ?? 0) * 1000, who: String(who), name: m.sender_chat?.title ?? ([m.from?.first_name, m.from?.last_name].filter(Boolean).join(" ") || (m.from?.username ?? "")), text: whole,
    ...(kind ? { kind } : {}), ...(topic !== undefined ? { thread: String(topic) } : {}), ...(mine ? { under: String(to!.message_id) } : {}), ...(beside ? { beside: true } : {}),
  };
  return [...out, { heard }];
}

/** The desk's channel for this bot. */
export function botChannel(bot: Bot, fetchImpl: typeof fetch = fetch): Channel {
  const call = (method: string, body: object, signal?: AbortSignal, ms?: number) => botCall(bot.token, method, body, fetchImpl, signal, ms);
  let readsAll: boolean | undefined;
  return {
    account: accountOf(bot),
    async news(mark, signal) {
      readsAll ??= ((await call("getMe", {}, signal)) as { can_read_all_group_messages?: boolean }).can_read_all_group_messages === true;
      const got = await call("getUpdates", { timeout: LISTEN_S, allowed_updates: ["message", "my_chat_member"], ...(mark === undefined ? {} : { offset: mark }) }, signal, (LISTEN_S + 15) * 1000);
      if (!Array.isArray(got)) throw new ChannelError("line");
      const all = (got as Update[]).filter((u) => typeof u?.update_id === "number"), next = Math.max(...all.map((u) => u.update_id! + 1));
      return { news: all.flatMap((u) => newsOf(u, bot, readsAll)), ...(all.length > 0 ? { mark: next } : {}) };
    },
    async send(group, text, to) {
      const r = (await call("sendMessage", { chat_id: Number(group), text, reply_parameters: { message_id: Number(to.id), allow_sending_without_reply: true }, link_preview_options: { is_disabled: true }, ...(to.thread ? { message_thread_id: Number(to.thread) } : {}) })) as { message_id?: unknown } | null;
      if (typeof r?.message_id !== "number") throw new ChannelError("unsure");
      return String(r.message_id);
    },
    async takeBack(group, id) { await call("deleteMessage", { chat_id: Number(group), message_id: Number(id) }); },
  };
}
