// What was brought from another computer (oncall-backup.ts) meets a new sign-in to Lark. Lark calls people by an ID of its own
// for every app, and a new computer mostly gets a new one, so the user has another ID there. Chats keep theirs. Whether it is
// the same user is told by the chat they have with themselves.
import { Database } from "bun:sqlite";
import { existsSync } from "node:fs";
import type { Colleague } from "../../backup-file.ts";
import { dailyPath } from "../../daily.ts";
import { memoryPath } from "../../matters.ts";
import type { Paused } from "./oncall-controls.ts";
import type { Desk } from "./oncall.ts";
import type { Target } from "./oncall-policy.ts";

const KEY = "moved-lark", PEOPLE = "moved-people";
type Old = { owner: string; self: string; people: Colleague[]; all: number };
export function brought(desk: Desk, owner: string, self: string, people: Colleague[], all: number): void { desk.set(PEOPLE, null); desk.set(KEY, { owner, self, people, all } satisfies Old); }

/** Somebody signed in who has another ID than the one that was brought: is it the same user? */
export async function sameUser(desk: Desk, owner: string): Promise<boolean> {
  const old = desk.get<Old | null>(KEY);
  if (!old) return false;
  return old.owner === owner || (await desk.api.self(owner))[0]?.chat_id === old.self;
}
/** Within the change of the plan. True: it is the same user under a new ID, so the IDs of others are not theirs any more either. Who it is in a direct chat is seen by its messages. */
export function adopt(desk: Desk, owner: string, self: string): boolean {
  const old = desk.get<Old | null>(KEY);
  if (!old) return false;
  desk.set(KEY, null);
  if (old.owner === owner) return false;
  // Somebody else's chats are none of theirs.
  if (old.self !== self) { desk.set("paused", null); return false; }
  desk.db.run("update local set v=replace(v,?1,?2) where instr(v,?1)>0", [old.owner, owner]);
  desk.set(PEOPLE, { left: old.people ?? [], met: [], all: old.all ?? 0 } satisfies Moving);
  const paused = desk.get<Paused | null>("paused");
  if (paused) desk.set("paused", { ...paused, targets: Object.fromEntries(Object.entries(paused.targets).map(([c, t]) => [c, unnamed(t)])) } satisfies Paused);
  return true;
}
export function unnamed(t: Target): Target { const { peer: _, ...rest } = t; return rest; }

/** left: still to be looked for. met: the ID of before and the one here. all: everybody that something is noted about. */
type Moving = { left: (Colleague & { tries?: number })[]; met: [string, string][]; all: number };
const TRIES = 5, MOST = 500;
type Found = { open_id?: unknown; p2p_chat_id?: unknown; localized_name?: unknown };
const usersOf = (data: { users?: unknown } | null | undefined): Found[] => (Array.isArray(data?.users) ? (data.users as Found[]) : []);
const isPerson = (x: unknown): x is string => typeof x === "string" && /^ou_\w{1,64}$/.test(x), isChat = (x: unknown): x is string => typeof x === "string" && /^oc_\w{1,64}$/.test(x);
export const idsIn = (text: string): string[] => text.match(/(?<![A-Za-z0-9_])ou_\w+/g) ?? [];

/** For the file: the direct chat with each of them, which is the same for every app. Those without one cannot be told later. */
export async function colleagues(desk: Desk, ids: readonly string[]): Promise<Colleague[]> {
  const all = ids.slice(0, MOST), parts = Array.from({ length: Math.ceil(all.length / 20) }, (_, i) => all.slice(i * 20, i * 20 + 20)), out: Colleague[] = [];
  for (const part of parts) for (const u of usersOf(await desk.api.get("contact", "+search-user", "--user-ids", part.join(","), "--page-size", "30")))
    if (isPerson(u.open_id) && part.includes(u.open_id) && isChat(u.p2p_chat_id) && typeof u.localized_name === "string" && u.localized_name) out.push({ id: u.open_id, chat: u.p2p_chat_id, name: u.localized_name.slice(0, 50) });
  return out;
}
/** A file may say anything. */
export const asColleagues = (x: unknown): Colleague[] => (Array.isArray(x) ? x : []).slice(0, MOST).flatMap((p: Partial<Colleague> | null) => (isPerson(p?.id) && isChat(p.chat) && typeof p.name === "string" && p.name ? [{ id: p.id, chat: p.chat, name: p.name.slice(0, 50) }] : []));

/** The name only finds them. Who it is, the direct chat alone says: without the very same one it is nobody, whatever the name. */
async function here(desk: Desk, c: Colleague): Promise<string | undefined> {
  const hits = usersOf(await desk.api.get("contact", "+search-user", "--query", c.name, "--page-size", "30")).filter((u) => u.p2p_chat_id === c.chat);
  return hits.length === 1 && isPerson(hits[0]!.open_id) ? hits[0]!.open_id : undefined;
}

/** In every text of a database one ID takes the place of another. Where something is noted under the new one already, that stays. */
export function renameIn(db: Database, pairs: readonly (readonly [string, string])[]): void {
  const tables = (db.query("select name, sql from sqlite_master where type='table'").all() as { name: string; sql: string | null }[]), virtual = tables.filter((t) => /^create virtual/i.test(t.sql ?? "")).map((t) => t.name);
  db.transaction(() => {
    for (const { name } of tables) {
      if (name.startsWith("sqlite_") || virtual.some((v) => name.startsWith(v + "_"))) continue; // what the search keeps for itself
      for (const c of db.query("select name from pragma_table_info(?)").all(name) as { name: string }[]) for (const [was, is] of pairs) {
        const col = '"' + c.name + '"', own = '"' + name + '"', whole = new RegExp(was + "(?!\\w)", "g");
        for (const [v] of db.query("select distinct " + col + " from " + own + " where instr(" + col + ",?)>0").values(was) as [unknown][]) {
          const next = typeof v === "string" ? v.replace(whole, () => is) : v;
          if (next === v) continue;
          db.query("update or ignore " + own + " set " + col + "=?1 where " + col + "=?2").run(next as string, v as string);
          db.query("delete from " + own + " where " + col + "=?").run(v as string);
        }
      }
    }
  }).immediate();
}
function rename(main: Desk, pairs: readonly (readonly [string, string])[], env: NodeJS.ProcessEnv): void {
  if (pairs.length === 0) return;
  for (const path of [dailyPath(env), memoryPath(env)]) if (existsSync(path)) {
    const db = new Database(path, { readwrite: true, create: false });
    try { db.exec("pragma busy_timeout=5000"); renameIn(db, pairs); } finally { db.close(); }
  }
  for (const d of [main, ...main.others]) renameIn(d.db, pairs);
}

/** Looks for one of them. False: nobody is left, or it is not the time. */
export async function meetNext(main: Desk, env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  const c = main.get<Moving | null>(PEOPLE)?.left[0];
  if (!c || main.api.identity() !== main.plan()?.owner) return false;
  let is: string | undefined, again = false;
  try { is = await here(main, c); } catch (e) { again = (c.tries ?? 0) + 1 < TRIES; console.error("colleagues: " + String(e).slice(0, 120)); }
  // The user may have gone back to a copy meanwhile.
  const m = main.get<Moving | null>(PEOPLE);
  if (!m || m.left[0]?.id !== c.id) return true;
  if (is === main.plan().owner || m.met.some((x) => x[1] === is)) is = undefined;
  if (is !== undefined && is !== c.id) rename(main, [[c.id, is]], env);
  // Kept by its own hand: the ID of before is in it and must stay there.
  main.set(PEOPLE, { ...m, left: [...m.left.slice(1), ...(again ? [{ ...c, tries: (c.tries ?? 0) + 1 }] : [])], met: is === undefined ? m.met : [...m.met, [c.id, is]] } satisfies Moving);
  return true;
}
/** After going back to a copy from before they were found. */
export function meetAgain(main: Desk, env: NodeJS.ProcessEnv): void {
  const m = main.get<Moving | null>(PEOPLE);
  if (!m || m.met.length === 0) return;
  rename(main, m.met, env);
  main.set(PEOPLE, m);
}
export const forgetMoved = (main: Desk): void => { main.set(KEY, null); main.set(PEOPLE, null); };
export function movedView(main: Desk): { met: number; all: number; busy: boolean } | undefined { const m = main.get<Moving | null>(PEOPLE); return m ? { met: m.met.length, all: m.all, busy: m.left.length > 0 } : undefined; }

/** Beside the service. */
export async function followMoved(main: Desk, env: NodeJS.ProcessEnv = process.env): Promise<void> {
  while (!main.stopping) {
    let more = false;
    try { more = await meetNext(main, env); } catch (e) { console.error("colleagues: " + String(e).slice(0, 120)); }
    for (let i = 0; i < (more ? 1 : 30) && !main.stopping; i++) await Bun.sleep(1_000);
  }
}
