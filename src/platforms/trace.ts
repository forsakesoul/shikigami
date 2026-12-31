// What became of a message, step by step, for the page of chats in the app: when a reply was begun, what went out, or why nothing
// did. Kept for a week on this computer: ids, times, what was done and why. What people wrote is not kept; it is read again when
// the user opens a row.
import { messageTime } from "../wake.ts";
import type { LarkMessage } from "./lark/chat.ts";
import type { Target } from "./lark/oncall-policy.ts";
import type { Reason } from "./lark/oncall-view.ts";
import type { Desk } from "./lark/oncall.ts";
import { readRows, wordsOf } from "./last-said.ts";
import { hear, heardIn, undropWaiting } from "./waiting.ts";

/** quiet: no answer needed. you: it waits for the user. trouble: it could not. yours: the user wrote there themselves. */
export type Outcome = "write" | "again" | "later" | "sent" | "quiet" | "you" | "trouble" | "yours";
interface Row { at: number; key: string; state: Outcome; why: Reason | ""; note: string; ids: string }
export interface Ending { is: Outcome; why?: Reason; text?: string; at: number }
/** One line of what happened. said: a message, or lost where the chat does not give it any more. */
export interface Step { is: Outcome | "said" | "lost"; from?: string; mine?: true; text?: string; type?: string; why?: Reason; at: number }

export const KEEP_MS = 7 * 86_400_000;
const MOST = 5, ROWS = 50;

export const tracesTable = "create table if not exists traces(at integer,chat text,key text,state text,why text,note text,ids text);create index if not exists traces_chat on traces(chat,at);";

/** The messages an answer is about, the oldest first. The oldest stays the same while more of them come in. */
export function idsOf(fresh: readonly LarkMessage[]): string[] {
  const ids = fresh.flatMap((x) => (x.message_id && !x.deleted ? [x.message_id] : [])).reverse();
  return ids.length > MOST ? [ids[0]!, ...ids.slice(1 - MOST)] : ids;
}

function outcome(status: string, why: Reason | undefined): Outcome | undefined {
  switch (status) {
    case "starting": return "write";
    case "changed": return "again";
    case "waiting": return "later";
    case "handoff": return "yours";
    case "delivered": return "sent";
    case "silent": return why === undefined ? "quiet" : "you";
    case "unread": return "trouble";
    case "review": return why === "shown" || why === "tag" ? "you" : "trouble";
    default: return undefined;
  }
}

/** Notes a new state of a chat. note: the AI's own reason. sent: the id of what went out. */
export function trace(desk: Desk, chat: string, status: string, why: Reason | undefined, about: readonly string[] | undefined, note: string | undefined, sent: string | undefined, now: number): void {
  const state = outcome(status, why), key = about?.[0];
  if (!state || !key) return;
  const put = (state: Outcome, why: Reason | "", note: string, ids: readonly string[]) => {
    const list = JSON.stringify(ids);
    // Tried once more, with the same end: the last time counts.
    if (state !== "sent") desk.db.run("delete from traces where chat=? and key=? and state=? and why=?", [chat, key, state, why]);
    desk.db.run("insert into traces values(?,?,?,?,?,?,?)", [now, chat, key, state, why, note, list]);
  };
  put(state, state === "sent" ? "" : why ?? "", state === "quiet" || why === "open" ? note ?? "" : "", state === "sent" ? (sent ? [sent] : []) : about!);
  // It said that the user is on it.
  if (state === "sent" && why === "look") put("you", why, "", about!);
}
/** The user sent the answer themselves, from the app. What went out has no id yet. */
export function answeredFrom(desk: Desk, chat: string, now: number): void {
  const last = desk.db.query("select key,state from traces where chat=? order by rowid desc limit 1").get(chat) as { key: string; state: Outcome } | null;
  if (last && ["you", "trouble", "quiet"].includes(last.state)) desk.db.run("insert into traces values(?,?,?,'sent','','','[]')", [now, chat, last.key]);
}
/** It needs an answer after all: the newest message it was about waits for the user again. */
export async function missedOne(desk: Desk, t: Omit<Target, "since">, now: number): Promise<boolean> {
  const row = desk.db.query("select ids from traces where chat=? and state!='sent' order by rowid desc limit 1").get(t.chat) as { ids: string } | null;
  if (!row || desk.isShut(t.chat)) return false;
  hear(desk, heardIn(t, await readRows(desk, t, now, ROWS), desk.plan().owner, (JSON.parse(row.ids) as string[]).at(-1)));
  undropWaiting(desk, t.chat);
  return true;
}
export const tidyTraces = (desk: Desk, now: number): void => { desk.db.run("delete from traces where at<?", [now - KEEP_MS]); };

/** How it ended in each chat, as far as it is known. */
export function endings(desk: Desk, now: number): Map<string, Ending> {
  const rows = desk.db.query("select chat,state,why,note,at,max(rowid) from traces where at>=? group by chat").all(now - KEEP_MS) as (Row & { chat: string })[];
  return new Map(rows.filter((r) => !desk.isShut(r.chat)).map((r) => [r.chat, { is: r.state, ...(r.why ? { why: r.why } : {}), ...(r.note ? { text: r.note } : {}), at: r.at }]));
}

/** Whether this chat finished handling a message strictly after `after`. */
export function endedAfter(desk: Desk, chat: string, after: number): boolean {
  return desk.db.query("select 1 from traces where chat=? and at>? and state in ('sent','quiet','you','trouble') limit 1").get(chat, after) !== null;
}

/** How the last message of a chat was dealt with, with what was said read from the chat now. */
export async function stepsOf(desk: Desk, t: Omit<Target, "since">, now: number): Promise<Step[]> {
  if (desk.isShut(t.chat)) return [];
  const rows = desk.db.query("select * from traces where chat=? and at>=? and key=(select key from traces where chat=? order by rowid desc limit 1) order by rowid").all(t.chat, now - KEEP_MS, t.chat) as Row[];
  if (rows.length === 0) return [];
  const said = await readRows(desk, t, now, ROWS).catch(() => [] as LarkMessage[]), owner = desk.plan().owner, byId = new Map(said.map((m) => [m.message_id, m]));
  if (desk.isShut(t.chat)) return []; // switched off meanwhile
  const about = [...new Set(rows.filter((r) => r.state !== "sent").flatMap((r) => JSON.parse(r.ids) as string[]))];
  const words = about.flatMap((id): Step[] => {
    const m = byId.get(id), at = m ? messageTime(m) : null;
    if (!m || m.deleted || at === null) return [];
    const mine = m.sender?.id === owner;
    return [{ is: "said", ...(mine ? { mine: true as const } : { from: m.sender?.name || (t.scope === "person" ? t.name : "") }), ...wordsOf(m), at }];
  }).sort((a, b) => a.at - b.at);
  const lost: Step[] = words.length < about.length ? [{ is: "lost", at: 0 }] : [];
  const done = rows.map((r): Step => {
    const m = r.state === "sent" ? byId.get((JSON.parse(r.ids) as string[])[0]) : undefined;
    return { is: r.state, ...(r.why ? { why: r.why } : {}), ...(m && !m.deleted ? wordsOf(m) : r.note ? { text: r.note } : {}), at: r.at };
  });
  // Each step stands behind the messages that were there by then.
  const out: Step[] = [...lost];
  for (const d of done) { while (words.length > 0 && words[0]!.at <= d.at) out.push(words.shift()!); out.push(d); }
  return [...out, ...words];
}
