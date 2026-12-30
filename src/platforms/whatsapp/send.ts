// The one way a text goes out in WhatsApp, for on-call and for sessions: only to somebody the user has talked with, at a pace
// a person could keep, and never twice.
import { outgoing } from "../../mark.ts";
import type { ChatError, CliRun } from "../types.ts";
import { history, ME, WHATSAPP_CHAT_RE, WHATSAPP_GROUP_RE, whatsappId, WHATSAPP_MESSAGE_RE } from "./chat.ts";
import { isHold, turn, type Hold, type Turn } from "./pace.ts";
import { isObject, parseWacli, surelyUnsent } from "./wacli.ts";

export type Posted =
  | { ok: true; id: string }
  /** Nothing went out. */
  | { ok: false; held: Hold } | { ok: false; stranger: true } | { ok: false; unsent: ChatError }
  /** It may have gone out. */
  | { ok: false; unclear: ChatError };

/** Has anything been said in this chat before, by either side? */
export async function talked(run: CliRun, chat: string): Promise<boolean | ChatError> {
  const r = await history(run, chat, { newest: true, limit: 20 });
  if (!r.ok) return r.error;
  if (r.value.messages.some((m) => m.msg_type !== "system")) return true;
  // An old chat of which WhatsApp gave the date and not the messages.
  const c = parseWacli(await run(["chats", "show", "--jid", chat]));
  return c.ok && isObject(c.value) && Date.parse(String(c.value.last_message_ts)) > 0;
}

type To = { chat: string; text: string; /** The user agreed to this very text. */ approved?: boolean; reply?: { id: string; sender?: string } };
/** May this go out, and when? It counts from now on. */
export async function take(run: CliRun, chat: string, text: string, env: NodeJS.ProcessEnv = process.env): Promise<Turn | { ok: false; held: Hold } | { ok: false; stranger: true } | { ok: false; unsent: ChatError }> {
  if (!WHATSAPP_CHAT_RE.test(chat)) throw Error("Invalid WhatsApp chat");
  const before = await talked(run, chat);
  if (typeof before !== "boolean") return { ok: false, unsent: before };
  if (!before) return { ok: false, stranger: true };
  const mine = turn(chat, text, env);
  return isHold(mine) ? { ok: false, held: mine } : mine;
}
/** Sends it now, once. */
export async function put(run: CliRun, to: To, mine: Turn, env: NodeJS.ProcessEnv = process.env): Promise<{ ok: true; id: string } | { ok: false; unsent: ChatError } | { ok: false; unclear: ChatError }> {
  const quoted = to.reply ? ["--reply-to", to.reply.id, ...(WHATSAPP_GROUP_RE.test(to.chat) && to.reply.sender && to.reply.sender !== ME ? ["--reply-to-sender", to.reply.sender] : [])] : [];
  const text = outgoing(to.text, { chat: to.chat, person: WHATSAPP_GROUP_RE.test(to.chat) ? undefined : "whatsapp:" + to.chat, approved: to.approved }, env);
  // Without a preview: fetching one would tell the site that a link was sent.
  const r = parseWacli(await run(["send", "text", "--to", to.chat, "--message=" + text, "--no-preview", ...quoted]));
  if (!r.ok) {
    if (!surelyUnsent(r.error)) return { ok: false, unclear: r.error };
    mine.undo();
    return { ok: false, unsent: r.error };
  }
  const id = whatsappId(to.chat, isObject(r.value) ? String(r.value.id ?? "") : "");
  return isObject(r.value) && r.value.sent === true && WHATSAPP_MESSAGE_RE.test(id) ? { ok: true, id } : { ok: false, unclear: { type: "wacli", subtype: "", message: "no message id" } };
}
export async function post(run: CliRun, to: To, env: NodeJS.ProcessEnv = process.env, sleep: (ms: number) => Promise<void> = Bun.sleep): Promise<Posted> {
  const mine = await take(run, to.chat, to.text, env);
  if ("ok" in mine) return mine;
  await sleep(mine.wait);
  return put(run, to, mine, env);
}
