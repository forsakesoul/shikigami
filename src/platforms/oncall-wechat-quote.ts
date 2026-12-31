// When an answer in a WeChat group quotes the message it is for (#435). Right below that message everybody sees whom it is
// for, and a quote would only be in the way. Once somebody else has written in between, it is quoted. This is counted here
// and not left to an AI.
import type { LarkMessage } from "./lark/chat.ts";
import { NotSent } from "./lark/oncall-api.ts";

/** wechat-use from this version on takes --quote. */
export const QUOTES_FROM = "1.19.53";
/** An answer without its quote is still understood below so many messages of others. */
const NEAR = 5;
/** WeChat would not quote that message, and nothing went out: too old for it (1.19.53), or of a kind that cannot be quoted. */
const REFUSED = ["quote_not_loaded", "quote_unavailable", "native_compose_unsupported"];
export class NotQuoted extends NotSent {}
/** Nothing went out, and without the quote it would come out of nowhere by now: the user gets it as a draft. */
export class Moved extends NotSent {}
export const cannotQuote = (reason: string): boolean => REFUSED.includes(reason);

/** What was written after this message, by the account itself too, but not by whoever wrote it: they may go on in a second
 * line. The newest is first. Undefined: it is not among these. */
function after(messages: readonly LarkMessage[], id: string): number | undefined {
  const at = messages.findIndex((m) => m.message_id === id), who = messages[at]?.sender?.id;
  return at < 0 ? undefined : messages.slice(0, at).filter((m) => !m.deleted && m.msg_type !== "system" && (who === undefined || m.sender?.id !== who)).length;
}
export const needsQuote = (messages: readonly LarkMessage[], id: string): boolean => after(messages, id) !== 0;
/** Read anew after WeChat refused the quote. Is the group still where it was: nobody has written since, and the message is near? */
export function stillThere(before: readonly LarkMessage[], now: readonly LarkMessage[], id: string): boolean {
  const known = new Set(before.map((m) => m.message_id)), n = after(now, id);
  return n !== undefined && n <= NEAR && now[now.findIndex((m) => m.message_id === id)]!.deleted !== true && !now.slice(0, now.findIndex((m) => m.message_id === id)).some((m) => !known.has(m.message_id) && m.msg_type !== "system");
}
/** WeChat puts "@name" and a narrow space of its own before the text of a real mention. */
export const withoutMentions = (text: string): string => text.replace(/^(?:@[^\u2005\n]{1,80}\u2005)+/u, "");
