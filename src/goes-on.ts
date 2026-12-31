// Who a message in a group goes on from when it quotes nothing. For groups that a session follows and for those where one only waits.
import { isAck, isQuestion, saysNothing } from "./platforms/index.ts";
import type { Message } from "./platforms/types.ts";
import { messageTime } from "./wake.ts";

const num = (v: unknown): number | null => { const n = typeof v === "number" ? v : typeof v === "string" && v !== "" ? Number(v) : NaN; return Number.isFinite(n) ? n : null; };
/** Whom it mentions, by id, as each chat app gives them. */
const named = (m: Message): string[] => [...((m as { mentions?: { id?: string }[] }).mentions ?? []).flatMap((x) => (x.id !== undefined ? [x.id] : [])), ...(m.to_ids ?? [])];

/** How long somebody whom the session just addressed may go on without a quote or an @. */
const FOLLOW_MS = 10 * 60_000;
/** Whoever was just asked something in a group mostly answers without a quote (#375). The message of our agents that this
 * goes on from: it @-mentions the writer or quotes them, a few minutes ago, and nobody else has written since. Null when
 * the message is put to somebody else, or says no more than "ok". */
export function goesOnFrom(message: Message, listed: readonly Message[], mine: (m: Message) => boolean, byUs: (id: string) => boolean, now = Date.now()): string | null {
  const who = message.sender?.id, pos = num(message.message_position), at = messageTime(message) ?? now;
  if (who === undefined || mine(message) || pos === null || (message.sender?.sender_type ?? "user") !== "user") return null;
  if (message.msg_type === "sticker" || typeof message.reply_to === "string" || named(message).length > 0 || isAck(message.content ?? "")) return null;
  const before = listed.filter((m) => m.deleted !== true && m.msg_type !== "system" && (num(m.message_position) ?? Infinity) < pos).sort((a, b) => num(b.message_position)! - num(a.message_position)!);
  const others = new Set<string>();
  for (const m of before) {
    if (at - (messageTime(m) ?? now) > FOLLOW_MS) return null;
    const from = m.sender?.id;
    if (!mine(m)) { if (from !== undefined && from !== who && (m.sender?.sender_type ?? "user") === "user") others.add(from); continue; }
    // The user writes here themselves: it is their talk now.
    if (typeof m.message_id !== "string" || !byUs(m.message_id)) return null;
    const quoted = typeof m.reply_to === "string" ? listed.find((x) => x.message_id === m.reply_to)?.sender?.id : undefined;
    const to = new Set([...named(m), ...(quoted !== undefined ? [quoted] : [])]);
    if (!to.has(who)) continue;
    // Somebody else has joined in: it may be them who is spoken to.
    if ([...others].some((x) => !to.has(x)) || (!isQuestion(m.content ?? "") && (message.msg_type ?? "text") === "text" && saysNothing(message.content ?? ""))) return null;
    return m.message_id;
  }
  return null;
}
