// The one way in which Shikigami hands a message to a session: `ocs dm` is called with what dmCommand() makes and nowhere
// else (test/deliver.test.ts looks for others). Every message is a line in ~/.shikigami/deliveries.db, for all chat apps,
// so that one place can say where it is. What was said is not in it, only which message, to whom and what became of it.
//
// The notes in state.json still decide what is sent again. This is a record beside them: when it cannot be written, because
// the file is locked or the disk is full, the message goes out all the same.
import { Database } from "bun:sqlite";
import { chmodSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { claudeTranscript } from "./claude-context.ts";
import { lastReceipt } from "./held.ts";
import { readRecordTail } from "./seen-wakes.ts";
import { roots } from "./sessions/history.ts";
import { willHear } from "./sessions/put-state.ts";
import { ocsHome } from "./store.ts";
import { shikigamiHome } from "./update-state.ts";
import type { Delivered } from "./wake.ts";

type Env = NodeJS.ProcessEnv;
/** waiting: not with its session yet, here or in ocs. handed: in its inbox, which is not yet read. read: the session's own
 * record has it. held: waits for the user to let it in. nobody: its session is closed, or did not let it in. unknown: ocs
 * did not say in time; it is not sent again for that. */
export type State = "waiting" | "handed" | "read" | "held" | "nobody" | "unknown";
/** What it is about. sent: when the oldest of these messages was written. */
export interface Carried { chat?: string; ids?: readonly string[]; sent?: number }
export interface Delivery { id: number; app: string; chat: string | null; ids: string[]; owner: string; sent: number | null; at: number; state: State; changed: number; tries: number; channel: string | null; seq: number | null }
export type Ticket = number | undefined;

const KEEP_MS = 7 * 86_400_000, WATCH_MS = 86_400_000, LOOK_MS = 60_000, NEVER_MS = 10 * 60_000, LOCKED_MS = 300, TAIL = 2 * 1024 * 1024;
export const deliveriesPath = (env: Env = process.env): string => join(shikigamiHome(env), "deliveries.db");

/** Never throws, and never holds anybody up for long. */
function open<T>(env: Env, work: (db: Database) => T): T | undefined {
  let db: Database | undefined;
  try {
    mkdirSync(shikigamiHome(env), { recursive: true, mode: 0o700 });
    db = new Database(deliveriesPath(env), { create: true });
    db.run("pragma busy_timeout=" + LOCKED_MS);
    if ((db.query("pragma user_version").get() as { user_version: number }).user_version === 0) {
      chmodSync(deliveriesPath(env), 0o600);
      db.run("create table if not exists deliveries(id integer primary key, app text not null, chat text, ids text not null, owner text not null, sent integer, at integer not null, state text not null, changed integer not null, tries integer not null, channel text, seq integer)");
      db.run("create index if not exists deliveries_state on deliveries(state, at)");
      db.run("pragma user_version=1");
    }
    return work(db);
  } catch { return undefined; } finally { try { db?.close(); } catch { /* nothing to keep */ } }
}

/** Right before ocs is called. One that ocs never stored and that goes out again stays the same line. */
export function begin(env: Env, app: string, owner: string, about: Carried = {}, now = Date.now()): Ticket {
  const ids = JSON.stringify(about.ids ?? []);
  return open(env, (db) => {
    const old = ids === "[]" ? null : db.query("select id from deliveries where state='waiting' and channel is null and app=? and owner=? and ids=?").get(app, owner, ids) as { id: number } | null;
    if (old) { db.query("update deliveries set tries=tries+1, at=?, changed=? where id=?").run(now, now, old.id); return old.id; }
    return Number(db.query("insert into deliveries(app,chat,ids,owner,sent,at,state,changed,tries) values(?,?,?,?,?,?,'waiting',?,1)").run(app, about.chat ?? null, ids, owner, about.sent ?? null, now, now).lastInsertRowid);
  });
}

/** What `ocs dm --json` said. */
export function answer(out: string): { wake?: string; channel?: string; seq?: number } {
  for (const line of out.split("\n").reverse()) try {
    const x = JSON.parse(line.slice(line.indexOf("{"))) as { v?: unknown; wake?: unknown; channel?: unknown; seq?: unknown };
    if (x.v !== 1) continue;
    return { ...(typeof x.wake === "string" ? { wake: x.wake } : {}), ...(typeof x.channel === "string" && /^[\w.-]+$/.test(x.channel) && typeof x.seq === "number" ? { channel: x.channel, seq: x.seq } : {}) };
  } catch { /* not the JSON line */ }
  return {};
}
/** code: how it went, where that is known better than from what ocs printed. */
export function stateOf(env: Env, owner: string, out: string | null, code?: Delivered): State {
  if (code === "held") return "held";
  if (code === "refused") return "nobody";
  if (code === null || code === 1) return "waiting"; // nothing was stored: whoever sent it tries again
  const { wake } = answer(out ?? "");
  if (wake === "parked") return willHear(env, owner) ? "waiting" : "nobody";
  if (wake === "deferred" || code === "deferred") return "waiting";
  if (wake === "accepted" || code === 0) return "handed";
  return wake === "failed" ? "nobody" : "unknown";
}
/** What came of it. Also for an answer that comes late. */
export function end(env: Env, ticket: Ticket, owner: string, out: string | null, code?: Delivered, now = Date.now()): void {
  if (ticket === undefined) return;
  open(env, (db) => {
    const { channel, seq } = answer(out ?? "");
    db.query("update deliveries set state=?, changed=?, channel=coalesce(?,channel), seq=coalesce(?,seq) where id=? and state!='read'").run(stateOf(env, owner, out, code), now, channel ?? null, seq ?? null, ticket);
  });
}

/** as: who sends it. Without one it comes from the session that runs this, and a reply reaches that one. */
export const dmCommand = (owner: string, text: string, as?: string, level: readonly string[] = []): string[] => ["dm", "--json", ...(as === undefined ? [] : ["--as", as]), ...level, "--", owner, text];

export interface How { as?: string; about?: Carried; env?: Env }
/** Hands it over with a runner that gives back what ocs printed, or null when it failed. */
export async function dm(run: (...command: string[]) => Promise<string | null>, owner: string, text: string, { as = "shikigami", about, env = process.env }: How = {}): Promise<string | null> {
  const ticket = begin(env, as, owner, about);
  let out: string | null = null;
  try { return out = await run("ocs", ...dmCommand(owner, text, as)); } finally { end(env, ticket, owner, out); }
}
/** The same for a program that waits for it. */
export function dmNow<T extends { status: number | null; stdout: string | null }>(run: (command: string, args: string[]) => T, owner: string, text: string, { as = "shikigami", about, env = process.env }: How = {}): T {
  const ticket = begin(env, as, owner, about), r = run("ocs", dmCommand(owner, text, as));
  end(env, ticket, owner, r.status === 0 ? r.stdout ?? "" : null);
  return r;
}

const rows = (db: Database, where: string, ...args: (string | number)[]): Delivery[] => (db.query("select * from deliveries where " + where + " order by id").all(...args) as (Omit<Delivery, "ids"> & { ids: string })[]).map((r) => ({ ...r, ids: JSON.parse(r.ids) as string[] }));
/** Oldest first. Undefined: the record cannot be read. */
export const deliveries = (env: Env = process.env, since = 0): Delivery[] | undefined => open(env, (db) => rows(db, "at>=?", since));

/** The file in which the session's program keeps the conversation. Null: another computer's, or an AI whose record is not known. */
function recordOf(owner: string, env: Env): string | null {
  const [, ai, id] = /^(claude|codex)-([0-9a-f]{8})$/.exec(owner) ?? [];
  if (id === undefined) return null;
  if (ai === "claude") return claudeTranscript(id, env);
  // The ID begins with the time, but it may have been taken up again on any day since.
  const root = join(roots(env).codex, "sessions"), born = new Date(parseInt(id, 16) * 65_536), two = (n: number) => String(n).padStart(2, "0");
  const found = [-1, 0, 1].flatMap((d) => {
    const t = new Date(born.getTime() + d * 86_400_000), dir = join(root, String(t.getFullYear()), two(t.getMonth() + 1), two(t.getDate()));
    try { return readdirSync(dir).filter((f) => new RegExp("-" + id + "-[0-9a-f-]{27}\\.jsonl$").test(f)).map((f) => join(dir, f)); } catch { return []; }
  });
  return found.length === 1 ? found[0]! : null;
}
/** Whether the session was given this line as something said to it: not what waits in its queue, and not what a command printed. */
const given = (line: string): boolean => line.includes('"role":"user"') ? !line.includes('"tool_result"') : line.includes('"queued_command"');

const looked = new Map<string, number>();
/** Where those are now that were not at the end of their way. Asked for in every round, done once a minute. */
export function track(env: Env = process.env, now = Date.now(), every = LOOK_MS): void {
  const key = deliveriesPath(env), before = looked.get(key);
  if (before !== undefined && now - before < every && now >= before) return;
  looked.set(key, now);
  try { statSync(key); } catch { return; } // nothing was ever sent
  const live = open(env, (db) => {
    db.query("delete from deliveries where at<?").run(now - KEEP_MS);
    // ocs never had it, and nobody tried again.
    db.query("update deliveries set state='nobody', changed=? where state='waiting' and channel is null and at<?").run(now, now - NEVER_MS);
    return rows(db, "state in ('waiting','handed','held','unknown') and channel is not null and at>=?", now - WATCH_MS);
  }) ?? [];
  const changed: [State, number][] = [], channels = new Map<string, string[]>(), records = new Map<string, string[]>();
  for (const r of live) {
    let lines = channels.get(r.channel!), record = records.get(r.owner);
    if (record === undefined) {
      const path = recordOf(r.owner, env);
      records.set(r.owner, record = path === null ? [] : readRecordTail(path, TAIL).filter((l) => l.includes("[ocs ") && given(l)));
    }
    const mark = new RegExp("#" + r.channel!.replace(/[.]/g, "\\.") + "[^#\n]{0,20}[(（]seq " + r.seq + "[,)，）]");
    if (record.some((l) => mark.test(l))) { changed.push(["read", r.id]); continue; }
    if (r.state === "handed") continue;
    if (lines === undefined) channels.set(r.channel!, lines = readRecordTail(join(ocsHome(env), "channels", r.channel! + ".jsonl"), TAIL));
    const fate = lastReceipt(lines, r.seq!), next: State | undefined = fate === "in" ? "handed" : fate === "out" ? "nobody" : fate;
    if (next !== undefined && next !== r.state) changed.push([next, r.id]);
  }
  if (changed.length > 0) open(env, (db) => { const q = db.query("update deliveries set state=?, changed=? where id=? and state!='read'"); db.transaction(() => { for (const [state, id] of changed) q.run(state, now, id); })(); });
}
