// How much of what is said in a group today was written for the user by an AI. Only numbers are kept, no text and no names.
import { messageTime } from "../../wake.ts";
import type { LarkMessage } from "./chat.ts";
import type { Desk } from "./oncall.ts";

/** all: messages of today that on-call has read there. ai: those of them that an AI wrote for the user. last: the newest one counted. */
interface Count { day: string; all: number; ai: number; last?: string; at: number }
export interface Share { ai: number; all: number; /** So many that the group may find it too much. */ much?: true }

const key = (chat: string) => "share:" + chat;
const dayOf = (at: number): string => new Date(at).toLocaleDateString("sv-SE");

/** Counts what came since the last time. `messages` has the newest first, `byAi` tells who wrote one of the user's own. */
export function countShare(desk: Desk, chat: string, messages: readonly LarkMessage[], byAi: (m: LarkMessage) => boolean, now: number): void {
  const day = dayOf(now), had = desk.get<Count | null>(key(chat)), before = had?.day === day ? had : undefined;
  const at = before?.last === undefined ? -1 : messages.findIndex((m) => m.message_id === before.last);
  // The last one is not on the page any more, or was taken back: then by the time, which some apps give to the minute only.
  const fresh = (at >= 0 ? messages.slice(0, at) : messages.filter((m) => (messageTime(m) ?? 0) > (before?.at ?? -1)))
    .filter((m) => { const t = messageTime(m); return m.message_id !== undefined && !m.deleted && m.msg_type !== "system" && t !== null && dayOf(t) === day; });
  if (fresh.length === 0) return;
  desk.set(key(chat), { day, all: (before?.all ?? 0) + fresh.length, ai: (before?.ai ?? 0) + fresh.filter(byAi).length, last: fresh[0]!.message_id!, at: messageTime(fresh[0]!)! } satisfies Count);
}
/** Undefined where nothing was said today. A few messages say nothing about the share. */
export function shareOf(desk: Desk, chat: string, now: number): Share | undefined {
  const c = desk.get<Count | null>(key(chat));
  if (!c || c.day !== dayOf(now)) return undefined;
  return { ai: c.ai, all: c.all, ...(c.ai >= 8 && c.ai * 3 >= c.all ? { much: true as const } : {}) };
}
