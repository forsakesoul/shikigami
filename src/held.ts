// A session can keep a message out: Claude Code holds what comes from another program until the user approves it, and drops
// it after five minutes (#645). ocs stores the message all the same and writes what became of it beside it, as a receipt.
// Held is not a wake. Let in, it is one. Dropped or refused, nobody has seen the message, as if the session were closed.
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { readRecordTail } from "./seen-wakes.ts";
import { ocsHome } from "./store.ts";
import type { ChatPlatform } from "./platforms/types.ts";
import { answered } from "./unsettled.ts";
import { noteOrphan, readState, updateState, type WakeState } from "./wake.ts";

/** held: waits for the user. in: it went in. out: it did not and will not. */
export type Fate = "held" | "in" | "out";
const FATE: Record<string, Fate> = { held: "held", accepted: "in", delivered: "in", refused: "out", dropped: "out", denied: "out", expired: "out" };
/** ocs watches a held message for six minutes. Without a word after this long, nobody has let it in. */
export const HOLD_MS = 7 * 60_000;
const DAY_MS = 86_400_000;

/** A message that its session keeps out so far. */
export interface Kept { at: number; owner: string; chat: string; watch: string; p2p: boolean; name?: string; from?: string; position?: number; sent?: number }
/** A session that holds what is sent to it. */
export interface Holds { since: number; last: number; count: number }

export function lastReceipt(lines: readonly string[], seq: number): Fate | undefined {
  for (const line of [...lines].reverse()) {
    if (!line.includes('"receipt"')) continue;
    try { const r = JSON.parse(line) as { type?: unknown; seq?: unknown; status?: unknown }; if (r.type === "receipt" && r.seq === seq) return FATE[String(r.status)]; } catch { /* cut */ }
  }
  return undefined;
}
/** What became of the message that `ocs dm --json` has just stored. */
export function fateNow(env: NodeJS.ProcessEnv, output: string): Fate | undefined {
  for (const line of output.split("\n").reverse()) try {
    const { channel, seq } = JSON.parse(line.slice(line.indexOf("{"))) as { channel?: unknown; seq?: unknown };
    if (typeof channel === "string" && /^[\w.-]+$/.test(channel) && typeof seq === "number") return lastReceipt(readRecordTail(join(ocsHome(env), "channels", channel + ".jsonl")), seq);
  } catch { /* not the JSON line */ }
  return undefined;
}
/** The same for a wake that carries this message id, some time later. */
export function fateOf(env: NodeJS.ProcessEnv, sender: string, id: string, since: number): Fate | undefined {
  const dir = join(ocsHome(env), "channels");
  let files: string[];
  try { files = readdirSync(dir).filter((f) => f.endsWith(".jsonl")).map((f) => join(dir, f)).filter((f) => { try { return statSync(f).mtimeMs >= since - 2000; } catch { return false; } }); } catch { return undefined; }
  for (const path of files) {
    const lines = readRecordTail(path);
    for (const line of [...lines].reverse()) {
      if (!line.includes(id)) continue;
      try {
        const r = JSON.parse(line) as { from?: unknown; body?: unknown; ts?: unknown; seq?: unknown };
        if (r.from === sender && typeof r.seq === "number" && typeof r.body === "string" && r.body.includes(id) && !(Date.parse(String(r.ts)) < since - 2000)) return lastReceipt(lines, r.seq);
      } catch { /* cut */ }
    }
  }
  return undefined;
}

/** What became of the messages that were kept out. Returns how many went in after all. */
export function settleHeld(env: NodeJS.ProcessEnv, log: (line: string) => void, platform: ChatPlatform, now: number): number {
  const before = readState(env, platform), open = Object.entries(before.kept ?? {}), old = Object.entries(before.holds ?? {}).filter(([, x]) => now - x.last > DAY_MS).map(([o]) => o);
  const over = open.flatMap(([id, x]) => { const f = fateOf(env, platform.id, id, x.at); return f === "in" || f === "out" ? [{ id, f }] : now - x.at > HOLD_MS ? [{ id, f: "out" as const }] : []; });
  if (over.length + old.length === 0) return 0;
  const said: string[] = [];
  const went = updateState(env, platform, (state) => {
    let n = 0;
    for (const o of old) delete state.holds?.[o];
    for (const { id, f } of over) {
      const x = state.kept?.[id];
      if (x === undefined) continue;
      delete state.kept![id];
      if (f === "in") { n++; answered(state, x.watch, now); said.push(x.owner + " let in " + id + ": the user approved it"); continue; }
      // On-call may see to it now, else the user hears that nobody has seen it.
      if (state.given?.[x.chat]?.id === id) delete state.given[x.chat];
      lost(state, id, x, now);
      said.push(x.owner + " did not let in " + id + ": nobody has seen it");
    }
    return n;
  });
  for (const line of said) log(line);
  return went;
}
function lost(state: WakeState, id: string, x: Kept, now: number): void {
  noteOrphan(state, { message_id: id, message_position: x.position, sender: { id: x.from, name: x.name } }, x.owner, x.chat, x.p2p, now);
  const o = state.orphans?.[x.chat], item = o?.items.find((i) => i.id === id);
  if (o !== undefined) o.kept = true;
  if (item !== undefined && x.sent !== undefined) item.at = x.sent;
}
