// What other sessions sent through ocs to one that is put away (docs/sessions.md, "Put away"). ocs keeps such a message in
// its channel and wakes nobody, also not later: a session opened again would never hear of it. Read only.
import { closeSync, fstatSync, openSync, readFileSync, readSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/** `level`: how much it hurries, if the sender said so. */
export interface Parked { channel: string; seq: number; from: string; at: number; body: string; level?: "decision" | "result" | "fyi" }
/** The session: its whole id, and every other address it answered to, lower case. `leaving`: when it was told to end. */
export interface Whom { id: string; names: readonly string[]; leaving?: number }

/** A message that was accepted this long before the session closed may not have been read any more. */
const BEFORE_MS = 2 * 60_000;
/** How a message is named in a wake, by ocs and by us: that it was handed over is seen by this in the conversation. */
export const markOf = (m: { channel: string; seq: number }): string => "#" + m.channel + " (seq " + m.seq + ")";

type Row = { seq?: number; ts?: string; from?: string; body?: string; mentions?: string[]; type?: string; to?: string; status?: string; from_identity?: string; to_identity?: string; level?: string };

/** The messages of one channel that were for the session and came while it was closed. `back`: when it was open again,
 * and ocs woke it itself. */
export function parkedIn(channel: string, text: string, whom: Whom, closed: number, back = Infinity): Parked[] {
  const names = new Set([...whom.names.map((n) => n.toLowerCase()), "claude-" + whom.id.slice(0, 8).toLowerCase()]);
  const mine = new Set(["claude:" + whom.id.toLowerCase(), ...[...names].map((n) => "name:" + n)]);
  const is = (identity?: string) => identity !== undefined && mine.has(identity.toLowerCase());
  const rows: Row[] = text.split("\n").flatMap((l) => { try { return l === "" ? [] : [JSON.parse(l) as Row]; } catch { return []; /* being written: whole at the next look */ } });
  const routes = rows.filter((r) => r.type === "route"), shared = channel.startsWith("dm-") && routes.some((r) => is(r.from_identity) || is(r.to_identity));
  const taken = new Set(rows.filter((r) => r.type === "receipt" && r.status === "accepted" && names.has(String(r.to).toLowerCase())).map((r) => r.seq));
  return rows.flatMap((r) => {
    const at = Date.parse(r.ts ?? "");
    if (r.type !== undefined || typeof r.seq !== "number" || typeof r.body !== "string" || typeof r.from !== "string" || !(at >= Math.min(closed, whom.leaving ?? closed) - BEFORE_MS)) return [];
    // What ocs handed over just before it closed may have been lost with it. After that it can only have reached it open.
    // On its way out it may have taken a message or not, and read it or not: only the conversation tells.
    if (at < closed ? !taken.has(r.seq) && !(at >= (whom.leaving ?? closed)) : taken.has(r.seq) || at >= back) return [];
    const route = routes.find((x) => x.seq === r.seq);
    if (is(route?.from_identity) || names.has(r.from.toLowerCase())) return [];
    const level = rows.find((x) => x.type === "level" && x.seq === r.seq)?.level;
    const forIt = route !== undefined ? is(route.to_identity) : shared;
    return forIt || (r.mentions ?? []).some((m) => names.has(m.toLowerCase())) ? [{ channel, seq: r.seq, from: r.from, at, body: r.body, ...(level === "decision" || level === "result" || level === "fyi" ? { level } : {}) }] : [];
  });
}

/** The end of a conversation's file, where a wake of the last minutes is. */
export function tail(file: string, bytes = 4 << 20): string {
  const fd = openSync(file, "r");
  try {
    const size = fstatSync(fd).size, buf = new Uint8Array(Math.min(size, bytes));
    readSync(fd, buf, 0, buf.length, size - buf.length);
    return new TextDecoder().decode(buf);
  } finally { closeSync(fd); }
}

export interface Channel { name: string; path: string; changed: number }
/** The channels of ocs, looked at once for all sessions. */
export function channels(home: string): Channel[] {
  const dir = join(home, "channels");
  let files: string[] = [];
  try { files = readdirSync(dir); } catch { /* ocs was never used */ }
  return files.flatMap((f) => { if (!f.endsWith(".jsonl")) return []; try { return [{ name: f.slice(0, -6), path: join(dir, f), changed: statSync(join(dir, f)).mtimeMs }]; } catch { return []; } });
}
/** Everything that waits for the session, oldest first. `heard`: the end of its conversation; what is named there it has. */
export function parked(all: readonly Channel[], whom: Whom, closed: number, heard: () => string, back = Infinity): Parked[] {
  const found = all.filter((c) => c.changed >= Math.min(closed, whom.leaving ?? closed) - BEFORE_MS).flatMap((c) => { try { return parkedIn(c.name, readFileSync(c.path, "utf8"), whom, closed, back); } catch { return []; /* gone */ } });
  if (found.length === 0) return found;
  const said = heard();
  return found.filter((m) => !said.includes(markOf(m))).sort((a, b) => a.at - b.at || a.seq - b.seq);
}
