// The mark on what an AI sends (src/mark.ts), with what only Lark has: groups marked earlier with `party label`.
import { Database } from "bun:sqlite";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { isMarked as marked, markedLeave, marksOf, outgoing, outgoingArgs, setMark, type MarkChange, type Recipient } from "../../mark.ts";
import { readState, updateState, type WakeState } from "../../wake.ts";
import { within } from "./within.ts";
import { larkChatSource, parseLarkJson, type LarkMessage, type LarkRun } from "./chat.ts";

export { mark, unmark, unmarked } from "../../mark.ts";
type Member = { chat: string; label?: boolean };
const labelled = (s: WakeState): Member[] => ((s as unknown as { party?: { members?: Member[] } }).party?.members ?? []).filter((m) => m.label === true);
const known = (to: Recipient, env: NodeJS.ProcessEnv): Recipient => (to.chat !== undefined && labelled(readState(env)).some((m) => m.chat === to.chat) ? { ...to, label: true } : to);
/** Only while the user is on leave does it matter whether outsiders can read it. Not known: as if they could. */
function placed(to: Recipient, env: NodeJS.ProcessEnv): Recipient {
  const path = join(env.SHIKIGAMI_HOME || join(env.HOME || homedir(), ".shikigami"), "oncall", "desk.sqlite");
  if (to.chat === undefined || to.approved || !markedLeave(env) || !existsSync(path)) return known(to, env);
  let inside = false;
  try { const db = new Database(path, { readonly: true }); try { db.exec("pragma busy_timeout=2000"); inside = within(db, to.chat); } finally { db.close(); } } catch { /* no date */ }
  return { ...known(to, env), inside };
}

/** Is what goes there marked? */
export const isMarked = (to: Recipient, env: NodeJS.ProcessEnv = process.env): boolean => marked(known(to, env), env);
/** The text as it goes out to Lark. */
export const larkOut = (text: string, to: Recipient, env: NodeJS.ProcessEnv = process.env): string => outgoing(text, placed(to, env), env);
export const larkArgs = (args: readonly string[], to: Recipient, env: NodeJS.ProcessEnv = process.env) => outgoingArgs(args, placed(to, env), env);

/** What the user set for one chat; null: as for everybody. */
export const chatMark = (chat: string, env: NodeJS.ProcessEnv = process.env): boolean | null => marksOf(env).chats[chat] ?? known({ chat }, env).label ?? null;
/** For showing: the general setting and every chat of its own. Nothing when it cannot be read. */
export function shownMarks(env: NodeJS.ProcessEnv = process.env): { on: boolean; people: Record<string, boolean>; chats: Record<string, boolean> } | undefined {
  try { const m = marksOf(env); return { ...m, chats: { ...Object.fromEntries(labelled(readState(env)).map((x) => [x.chat, true])), ...m.chats } }; } catch { return undefined; }
}
/** An earlier label becomes the setting of its group, so that there is one place to change it. */
export function setChatMark(chat: string, to: boolean | null, env: NodeJS.ProcessEnv = process.env): MarkChange {
  if (known({ chat }, env).label) {
    if (marksOf(env).chats[chat] === undefined) setMark("chats", [chat], true, env);
    updateState(env, (s) => { for (const m of labelled(s)) if (m.chat === chat) delete m.label; });
  }
  return setMark("chats", [chat], to, env);
}

/** Where a command's message goes, as far as an exception needs it: the chat of the message it answers, and whose direct
 * chat it is. Asks Lark only when there is an exception that it could be. */
export async function recipientOf(run: LarkRun, to: { chat?: string; user?: string; message?: string }, env: NodeJS.ProcessEnv = process.env): Promise<Recipient> {
  const m = marksOf(env), people = Object.keys(m.people).filter((k) => k.startsWith("ou_")), chats = Object.keys(m.chats).length > 0 || labelled(readState(env)).length > 0;
  if (to.user !== undefined) return { person: to.user };
  let chat = to.chat;
  if (chat === undefined && to.message !== undefined && (people.length > 0 || chats)) {
    const got = parseLarkJson(await run(["im", "+messages-mget", "--as", "user", "--message-ids", to.message, "--format", "json"]));
    if (!got.ok) throw Error(got.error.message || got.error.type);
    chat = (got.data.messages as LarkMessage[] | undefined)?.[0]?.chat_id;
  }
  if (chat === undefined || people.length === 0 || chatMark(chat, env) !== null) return chat === undefined ? {} : { chat };
  const mode = await larkChatSource(run).chatMode("user", chat);
  if (!mode.ok) throw Error(mode.error.message || mode.error.type);
  if (mode.value !== "p2p") return { chat };
  const listed = parseLarkJson(await run(["im", "+chat-messages-list", "--chat-id", chat, "--as", "user", "--order", "desc", "--page-size", "50", "--no-reactions", "--format", "json"]));
  if (!listed.ok) throw Error(listed.error.message || listed.error.type);
  const person = ((listed.data.messages as LarkMessage[] | undefined) ?? []).map((x) => x.sender?.id).find((id) => id !== undefined && people.includes(id));
  return { chat, ...(person ? { person } : {}) };
}
