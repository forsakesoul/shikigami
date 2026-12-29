// What the check of a draft will hold against it, told with the wake, so that the first draft can already be right.
// The check itself (stop-slop's IM10: the same shape as our last messages) stays what decides.
import { LINK } from "../../../chat-check.ts";
import { isChinese } from "../../../chinese.ts";
import { unmark } from "../mark.ts";
import type { LarkMessage } from "../chat.ts";

/** Of one of our messages: how it opens and ends, and whether it has three paragraphs or more. Short ones are not compared, but
 * they count among the last ten, as they do in the check: open and close are empty. */
export interface Shape { id: string; open: string; close: string; many: boolean }
const KEPT = 10, LONG = 20, FRESH = 3;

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
  if (letters(said).length < LONG || !isChinese(text)) return { id: m.message_id, open: "", close: "", many: false };
  return { id: m.message_id, open: edge(said, false), close: edge(text, true), many: text.split("\n").filter((l) => l.trim() !== "").length >= 3 };
}

/** With the ones before it, oldest first. A message that is read twice counts once. */
export const withShape = (kept: readonly Shape[] | undefined, s: Shape): Shape[] => [...(kept ?? []).filter((x) => x.id !== s.id), s].slice(-KEPT);

export interface Worn { many: boolean; open: string[]; close: string[] }
/** What the next message must not do again; null when nothing is worn out, or none of the last three longer ones still does it. */
export function worn(kept: readonly Shape[] | undefined): Worn | null { return wornNow(kept, "", []).worn; }
/** The same without what the session was told already. It is told again only after another message that did it. */
export function wornNow(kept: readonly Shape[] | undefined, chat: string, told: readonly string[]): { worn: Worn | null; tells: string[] } {
  const own = (kept ?? []).filter((x) => x.open !== ""), fresh = own.slice(-FRESH), tells: string[] = [];
  const tired = (kind: string, has: (x: Shape) => boolean): boolean => {
    const last = fresh.findLast(has);
    if (last === undefined || own.filter(has).length < 2) return false;
    const key = "worn:" + chat + ":" + Bun.hash(kind).toString(36) + ":" + last.id;
    if (told.includes(key)) return false;
    tells.push(key);
    return true;
  };
  const each = (part: "open" | "close") => [...new Set(fresh.map((x) => x[part]))].filter((w) => tired(part + w, (x) => x[part] === w));
  const many = tired("many", (x) => x.many), open = each("open"), close = each("close");
  return { worn: tells.length > 0 ? { many, open, close } : null, tells };
}
