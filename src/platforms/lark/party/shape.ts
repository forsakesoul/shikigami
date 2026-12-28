// What the check of a draft will hold against it, told with the wake, so that the first draft can already be right.
// The check itself (stop-slop's IM10: the same shape as our last messages) stays what decides.
import { LINK } from "../../../chat-check.ts";
import { unmark } from "../mark.ts";
import type { LarkMessage } from "../chat.ts";

/** Of one of our messages: how it opens and ends, and whether it has three paragraphs or more. Short ones are not compared. */
export interface Shape { id: string; open: string; close: string; many: boolean }
const KEPT = 10, LONG = 20;

const LATIN = /[\p{Script=Latin}\p{Nd}]/u, LETTER = /[\p{L}\p{N}]/u;
/** The first or last four letters. Four of an English word, a name or a number are only a piece of it: then all of it (#193). */
function edge(text: string, end: boolean): string {
  const all = [...text], step = end ? -1 : 1, latin = (i: number) => LATIN.test(all[i] ?? "");
  let out = "", n = 0, last = -1;
  for (let i = end ? all.length - 1 : 0; i >= 0 && i < all.length; i += step) {
    if (!LETTER.test(all[i]!)) continue;
    const joined = last === i - step;
    if (n >= 4 && !(joined && latin(i) && latin(last))) break;
    const gap = !joined && last >= 0 && latin(i) && latin(last) ? " " : "";
    out = end ? all[i]! + gap + out : out + gap + all[i]!;
    n++; last = i;
  }
  return out;
}

export function shapeOf(m: LarkMessage): Shape | null {
  if (typeof m.message_id !== "string" || typeof m.content !== "string" || m.deleted === true || (m.msg_type !== undefined && m.msg_type !== "text" && m.msg_type !== "post")) return null;
  // A link first is where it belongs, not a way of writing (#148).
  const text = unmark(m.content).replace(LINK, ""), letters = (s: string) => [...s.replace(/[^\p{L}\p{N}]/gu, "")];
  const said = text.trim().replace(/^(?:@\S+\s+)+/, "");
  if (letters(said).length < LONG || !/\p{Script=Han}/u.test(text)) return null;
  return { id: m.message_id, open: edge(said, false), close: edge(text, true), many: text.split("\n").filter((l) => l.trim() !== "").length >= 3 };
}

/** With the ones before it, oldest first. A message that is read twice counts once. */
export const withShape = (kept: readonly Shape[] | undefined, s: Shape): Shape[] => [...(kept ?? []).filter((x) => x.id !== s.id), s].slice(-KEPT);

const often = (words: readonly string[]): string[] => [...new Set(words.filter((w, i) => words.indexOf(w) !== i))];
/** What the next message must not do again; null when nothing is worn out. */
export function worn(kept: readonly Shape[] | undefined): { many: boolean; open: string[]; close: string[] } | null {
  const own = kept ?? [], many = own.filter((x) => x.many).length >= 2, open = often(own.map((x) => x.open)).slice(-3), close = often(own.map((x) => x.close)).slice(-3);
  return many || open.length > 0 || close.length > 0 ? { many, open, close } : null;
}
