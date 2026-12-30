// WhatsApp messages for message wake (src/wake.ts), read from what wacli keeps on this computer. Nothing here asks WhatsApp.
import type { Capabilities, ChatPlatform, ChatResult, ChatSource, CliRun, Message } from "../types.ts";
import { isObject, linked, parseWacli, type Json } from "./wacli.ts";

/** A person by phone number or by WhatsApp's hidden id (@lid), or a group. */
export const WHATSAPP_USER_RE = /^\d{5,20}@(?:s\.whatsapp\.net|lid)$/;
export const WHATSAPP_GROUP_RE = /^\d{5,20}(?:-\d{5,15})?@g\.us$/;
export const WHATSAPP_CHAT_RE = /^(?:\d{5,20}@(?:s\.whatsapp\.net|lid)|\d{5,20}(?:-\d{5,15})?@g\.us)$/;
/** A message: its chat and its id ("15550100001@s.whatsapp.net/3EB0A1B2"); an id is only sure to be one of a kind in its chat. */
export const WHATSAPP_MESSAGE_RE = /^(?:\d{5,20}@(?:s\.whatsapp\.net|lid)|\d{5,20}(?:-\d{5,15})?@g\.us)\/[A-Za-z0-9_.-]{4,80}$/;
/** Whoever wrote from the user's own account, on whichever of their devices. */
export const ME = "me";

export const WHATSAPP_CAPABILITIES: Capabilities = {
  tasks: false, groups: false, attachments: false, commentImages: false,
  wake: true, threads: false, party: false,
};

export const whatsappId = (chat: string, id: string): string => chat + "/" + id;
export function splitWhatsappId(id: string): { chat: string; id: string } | null {
  if (!WHATSAPP_MESSAGE_RE.test(id)) return null;
  const at = id.indexOf("/");
  return { chat: id.slice(0, at), id: id.slice(at + 1) };
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const KIND: Record<string, string> = { image: "image", gif: "image", video: "media", audio: "audio", ptt: "audio", document: "file", sticker: "sticker" };
/** chat: the one that was asked for. WhatsApp may keep one person under a number and a hidden id. */
export function toWhatsappMessage(raw: Json, chat: string = str(raw.ChatJID)): Message | null {
  const id = whatsappId(chat, str(raw.MsgID)), time = Date.parse(str(raw.Timestamp));
  if (!WHATSAPP_MESSAGE_RE.test(id) || !Number.isFinite(time)) return null;
  const text = str(raw.Text) || str(raw.MediaCaption), media = KIND[str(raw.MediaType).toLowerCase()];
  // A reaction, a notice, or something wacli could not read: a row without words of its own.
  const system = str(raw.ReactionToID) !== "" || (text === "" && str(raw.MediaType) === "") || isObject(raw.diagnostic);
  const quoted = str(raw.quoted_msg_id), fromMe = raw.FromMe === true, sender = str(raw.SenderJID);
  return {
    message_id: id, chat_id: chat,
    content: text || (system ? "" : str(raw.DisplayText)),
    msg_type: system ? "system" : media && text === "" ? media : "text",
    deleted: raw.Revoked === true || raw.DeletedForMe === true || str(raw.deleted_at) !== "",
    sender: { id: fromMe ? ME : sender || undefined, name: fromMe ? undefined : str(raw.SenderName) || undefined, sender_type: "user" },
    reply_to: quoted !== "" ? whatsappId(chat, quoted) : null,
    thread_id: null,
    // Whole seconds: several messages can share one (positionsMayTie).
    message_position: time, time,
  };
}

const LIMIT = 200;
const listed = (v: unknown): { rows: Json[]; more: boolean } => {
  const x = isObject(v) ? v : {}, page = isObject(x.page) ? x.page : {};
  return { rows: Array.isArray(x.messages) ? x.messages.filter(isObject) : [], more: page.has_more === true };
};
/** Messages of a chat in that time, oldest first, or the newest ones first. */
export async function history(run: CliRun, chat: string, o: { from?: number; to?: number; newest?: boolean; limit?: number }): Promise<ChatResult<{ messages: Message[]; hasMore: boolean }>> {
  const at = (ms: number) => new Date(ms).toISOString().slice(0, 19) + "Z";
  // wacli leaves out both ends, which are whole seconds.
  const r = parseWacli(await run(["messages", "list", "--chat", chat, "--limit", String(o.limit ?? LIMIT), ...(o.newest ? [] : ["--asc"]),
    ...(o.from !== undefined ? ["--after", at(Math.max(0, Math.floor(o.from / 1000) * 1000 - 1000))] : []), ...(o.to !== undefined ? ["--before", at(Math.floor(o.to / 1000) * 1000 + 1000)] : [])]));
  if (!r.ok) return r;
  const { rows, more } = listed(r.value);
  return { ok: true, value: { messages: rows.map((m) => toWhatsappMessage(m, chat)).filter((m): m is Message => m !== null), hasMore: more } };
}

/** What is kept here can be read while signed out, but nothing new comes: that has to be said. */
const SURE_MS = 20_000;
export function whatsappChatSource(run: CliRun, now: () => number = Date.now): ChatSource {
  let sure = -Infinity;
  const signedIn = async (): Promise<ChatResult<true>> => {
    if (now() - sure < SURE_MS) return { ok: true, value: true };
    const r = await linked(run);
    if (!r.ok) return r;
    if (r.value === null) return { ok: false, error: { type: "wacli", subtype: "not_authenticated", message: "WhatsApp is not linked", auth: true } };
    sure = now();
    return { ok: true, value: true };
  };
  return {
    lookup: async (_as, ids) => {
      const ok = await signedIn();
      if (!ok.ok) return ok;
      const found: Message[] = [];
      for (const full of ids) {
        const at = splitWhatsappId(full);
        if (!at) continue;
        const r = parseWacli(await run(["messages", "show", "--chat", at.chat, "--id", at.id]));
        if (!r.ok) { if (/no rows|not found/i.test(r.error.message)) continue; return r; }
        const m = isObject(r.value) ? toWhatsappMessage(r.value, at.chat) : null;
        if (m) found.push(m);
      }
      return { ok: true, value: found };
    },
    chatMode: async (_as, chat) => ({ ok: true, value: WHATSAPP_GROUP_RE.test(chat) ? "group" : "p2p" }),
    listChat: async (_as, chat, start) => {
      const ok = await signedIn();
      return ok.ok ? history(run, chat, { from: Date.parse(start) }) : ok;
    },
    // An answer quotes the message in the chat itself.
    listThread: async () => ({ ok: true, value: [] }),
  };
}

const quote = (s: string) => "'" + s.replace(/'/g, "'\\''") + "'";
export const WHATSAPP_CHAT: ChatPlatform = {
  id: "whatsapp",
  name: "WhatsApp",
  ids: { message: WHATSAPP_MESSAGE_RE, chat: WHATSAPP_CHAT_RE, thread: /^(?!)$/ },
  capabilities: WHATSAPP_CAPABILITIES,
  positionsMayTie: true,
  replyCommand: (m) => "shikigami whatsapp reply -- --reply-to " + quote(String(m.message_id)) + " --text '…'",
  source: whatsappChatSource,
};
