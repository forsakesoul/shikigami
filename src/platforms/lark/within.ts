// Whether a chat is inside the user's organisation, as Lark last said. Read by every sender (mark.ts), so nothing else is needed here.
import type { Database } from "bun:sqlite";

export type Within = { at: number; inside: boolean };
/** Does Lark say that nobody from outside is there? Not known, or known long ago: no. */
export function within(db: Database, chat: string, at = Date.now()): boolean {
  const row = db.query("select v from local where k=?").get("within:" + chat) as { v: string } | null, x = row ? JSON.parse(row.v) as Within | null : null;
  return x?.inside === true && at - x.at < 2 * 86_400_000;
}
