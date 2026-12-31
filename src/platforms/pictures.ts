// Pictures that a message carries as a file shikigami downloaded (Message.picture), given to an AI with the prompt as images.
// Which platform downloads them is the platform's own matter (dingtalk/media.ts); this is what all of them share.
import { statSync } from "node:fs";
import type { Message } from "./types.ts";

/** What a message with a `picture` says in the material given to an AI; the picture itself goes with the prompt, as an image. */
export const PICTURE_SEEN = "[picture, attached to this prompt as an image]";
/** How many pictures a prompt carries, and how large one may be. */
export const PICTURES_MAX = 4, PICTURE_BYTES = 4 * 1024 * 1024;

/** The pictures of these messages, oldest first, that a prompt can carry: those shikigami downloaded, not too many, not too large. */
export function picturesIn(messages: readonly Message[]): string[] {
  const out: string[] = [];
  for (const m of [...messages].reverse()) {
    if (m.picture === undefined || out.length >= PICTURES_MAX) continue;
    try { if (statSync(m.picture).size <= PICTURE_BYTES) out.push(m.picture); } catch { /* gone meanwhile */ }
  }
  return out;
}
