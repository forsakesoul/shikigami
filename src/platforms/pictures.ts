// Pictures that a message carries as a file shikigami downloaded (Message.picture), given to an AI with the prompt as images.
// Which platform downloads them is the platform's own matter (dingtalk/media.ts); this is what all of them share.
import { statSync } from "node:fs";
import { PICTURE_SEEN, type Message } from "./types.ts";
/** How many pictures a prompt carries, and how large one may be. */
export const PICTURES_MAX = 4, PICTURE_BYTES = 4 * 1024 * 1024;
/** How long one page of messages may spend on fetching its pictures, all of them together. */
export const PICTURE_PAGE_MS = 30_000;

/** The pictures of these messages, oldest first, that a prompt can carry: those shikigami downloaded, not too many, not too large. */
export function picturesIn(messages: readonly Message[]): string[] {
  const out: string[] = [];
  for (const m of [...messages].reverse()) {
    if (m.picture === undefined || out.length >= PICTURES_MAX) continue;
    try { if (statSync(m.picture).size <= PICTURE_BYTES) out.push(m.picture); } catch { /* gone meanwhile */ }
  }
  return out;
}
