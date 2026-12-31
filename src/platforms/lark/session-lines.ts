// What sessions sent under the user's name in an app that does not tell who wrote a message. WeChat keeps no trace of it, but the
// transcripts of the sessions on this Mac have the commands. There can be tens of GB of them, so each is read once, slowly, and
// after that only what was added. How far that is and the commands that send are kept in the desk's database for 180 days.
import type { Database } from "bun:sqlite";
import { statSync } from "node:fs";
import { open } from "node:fs/promises";
import { availableParallelism, loadavg } from "node:os";
import { join } from "node:path";
import { roots } from "../../sessions/history.ts";

const DAY = 86_400_000, HOUR = 3_600_000, KEEP = 180 * DAY, PIECE = 8 * 1024 * 1024, LONGEST = 4_000, SHORT = 4;
/** It rests so many times as long as it works, so that it takes a quarter of a core at most. While the computer has other things to
 *  do it goes slower, but goes on: some computers always have. */
const REST = 3, LONGER = 15;
/** Without what quoting on a command line, in JSON and WeChat itself may change. */
const bare = (s: string): string => s.replace(/\\+[nrt"]/g, "").replace(/[\s"'\\]+/g, "");
const CALL = ["tool_use", "function_call", "custom_tool_call"].map((x) => Buffer.from(x));
/** wechat-use and this program themselves, or a script around them. Files that are written or changed send nothing. */
const SENDS = /wechat[^\n]{0,200}?(?:send|reply)|send[\w.-]*\.(?:sh|py|ts|js)/i, FILES = /"name":"(?:Write|Edit|MultiEdit|NotebookEdit|Read|Grep|Glob)"/;
/** The computer has other things to do. */
export const busy = (): boolean => loadavg()[0]! > 1.5 * availableParallelism();

/** done: up to there, always the beginning of a line. The row without a path has the oldest transcript there ever was. */
function tables(db: Database): void {
  db.run("create table if not exists sent_files(path text primary key, ino integer, size integer, done integer)");
  db.run("create table if not exists sent_lines(path text, at integer, text text)");
  db.run("create index if not exists sent_at on sent_lines(at)");
}
export function forgetLines(db: Database): void { tables(db); db.run("delete from sent_files"); db.run("delete from sent_lines"); }

export interface Pace { /** How long one call may take. */ ms: number; busy: () => boolean; rest: (ms: number) => Promise<unknown> }
const PACE_MS = 60_000, slow = (ms: number): Pace => ({ ms, busy, rest: Bun.sleep });
/** Reads on in the transcripts that were written to since then. True: all of it is read. */
export async function catchUp(db: Database, since: number, at = roots(), how: Pace | number = PACE_MS): Promise<boolean> {
  tables(db);
  const pace = typeof how === "number" ? slow(how) : how;
  const had = new Map((db.query("select * from sent_files where path!=''").all() as { path: string; ino: number; size: number; done: number }[]).map((r) => [r.path, r])), begun = Date.now(), due: { path: string; ino: number; size: number; done: number }[] = [], here = new Set<string>();
  let begin = begun, whole = true;
  for (const dir of [join(at.claude, "projects"), join(at.codex, "sessions")]) {
    let files: string[];
    try { files = await Array.fromAsync(new Bun.Glob("**/*.jsonl").scan({ cwd: dir, absolute: true })); } catch (e) { if ((e as { code?: string }).code !== "ENOENT") whole = false; continue; } // that agent is not used here
    for (const path of files) {
      const f = statSync(path, { throwIfNoEntry: false }), old = had.get(path);
      if (!f) continue;
      here.add(path); begin = Math.min(begin, f.mtimeMs);
      if (f.mtimeMs < since || (old && old.ino === f.ino && old.size === f.size)) continue;
      due.push({ path, ino: f.ino, size: f.size, done: old && old.ino === f.ino && old.size <= f.size ? old.done : 0 });
    }
  }
  // What a transcript said still holds when it is gone.
  if (whole) for (const path of had.keys()) if (!here.has(path)) db.run("delete from sent_files where path=?", [path]);
  db.run("insert into sent_files values('',0,0,?1) on conflict(path) do update set done=min(done,?1)", [Math.trunc(begin)]);
  db.run("delete from sent_lines where at<?", [begun - KEEP]);
  for (const f of due) {
    if (f.done === 0) db.run("delete from sent_lines where path=?", [f.path]);
    await using file = await open(f.path);
    let rest: Buffer = Buffer.alloc(0), from = f.done;
    while (from < f.size) {
      const start = performance.now(), piece = Buffer.allocUnsafe(Math.min(PIECE, f.size - from)), { bytesRead } = await file.read(piece, 0, piece.length, from);
      if (bytesRead === 0) break;
      from += bytesRead;
      const all = Buffer.concat([rest, piece.subarray(0, bytesRead)]), found: [number, string][] = [];
      let line = 0;
      for (let end = all.indexOf(10); end >= 0; end = all.indexOf(10, line)) { const x = sending(all.subarray(line, end), begun - KEEP); if (x) found.push(x); line = end + 1; }
      rest = all.subarray(line); f.done += line;
      db.transaction(() => {
        for (const [when, text] of found) db.run("insert into sent_lines values(?,?,?)", [f.path, when, text]);
        // Its size counts once it is read to the end.
        db.run("insert or replace into sent_files values(?,?,?,?)", [f.path, f.ino, from >= f.size ? f.size : f.done, f.done]);
      })();
      await pace.rest((pace.busy() ? LONGER : REST) * (performance.now() - start));
      if (line > 0 && Date.now() - begun > pace.ms) return false;
    }
  }
  return whole;
}
function sending(b: Buffer, since: number): [number, string] | undefined {
  if (!CALL.some((c) => b.includes(c))) return;
  const line = b.toString("utf8"), from = SENDS.exec(line)?.index, at = from === undefined || FILES.test(line) ? NaN : Date.parse(/"timestamp":"([^"]+)"/.exec(line)?.[1] ?? "");
  return at >= since ? [at, bare(line.slice(Math.max(0, from! - 200), from! + LONGEST))] : undefined;
}

/** From when on sessions wrote in a chat: nothing under the user's name counts as theirs after it. 0: they did, and nobody can tell
 *  since when. Undefined: no session did. id: the chat, as a command names it. held: since when a session has the chat. */
export function sessionsSince(db: Database, id: string, own: readonly { at: number; text: string }[], held?: number): number | undefined {
  let first = held ?? Infinity;
  for (const x of db.query("select at,text from sent_lines where instr(text,?)>0 order by at").all(id) as { at: number; text: string }[]) if (/wechat[^;|&]{0,60}(?:send|reply)/i.test(x.text)) { first = Math.min(first, x.at); break; }
  // The command comes first. It may have waited for the user's yes, and the clocks may differ a little.
  const near = db.query("select 1 from sent_lines where at between ? and ? and instr(text,?)>0 limit 1");
  for (const m of [...own].sort((a, b) => a.at - b.at)) {
    if (m.at >= first) break;
    const text = bare(m.text);
    if (text.length >= SHORT && near.get(m.at - 2 * HOUR, m.at + 5 * 60_000, text)) { first = m.at; break; }
  }
  const begin = (db.query("select done from sent_files where path=''").get() as { done: number } | null)?.done ?? Date.now();
  return first === Infinity ? undefined : first - begin < 3 * DAY ? 0 : first;
}
