// In a group whose every message is for the session (--all): which of them cannot wait a few minutes for the others.
// Rather once too often: a question that nobody else was asked, trouble, our name, or an answer to what we asked.
import { asks, TROUBLE } from "../../urgent.ts";
import { selfNameHits } from "./party.ts";

/** Our own question in the group, and whom it was put to (nobody in particular: anyone may answer). */
export interface Wait { at: number; of: string[]; /** false: we asked for something to be done, and wanted to know nothing. */ q?: false }
export const WAIT_MS = 60 * 60_000;

export function pressing(m: { text: string; from?: string; /** @-mentions somebody else or replies to them. */ toOthers: boolean }, names: readonly string[], wait: Wait | undefined, now: number): boolean {
  if (selfNameHits(m.text, names).length > 0) return true;
  if (wait !== undefined && now - wait.at < WAIT_MS && (wait.of.length > 0 ? m.from !== undefined && wait.of.includes(m.from) : !m.toOthers)) return true;
  return !m.toOthers && (asks(m.text) || TROUBLE.test(m.text));
}
