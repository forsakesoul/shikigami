// What a poller that was ended in the middle of a round left on its way to a session.
//
// A message is noted as in flight when the round takes it up, and again ("out") right before ocs is called with it. After a
// restart the first kind was never handed over and goes out again. For the second the channel file that ocs keeps on this
// computer tells: a wake that is stored there arrived. Where that cannot be told, the message goes out once more and says
// that it may be a repetition. Waking twice costs less than losing what a colleague wrote (#206).
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { readRecordTail } from "./seen-wakes.ts";
import { ocsHome } from "./store.ts";
import { chatPlatform } from "./platforms/index.ts";
import type { ChatPlatform } from "./platforms/types.ts";
import { readState, updateState, type WakeState } from "./wake.ts";

/** `ocs dm` may outlive the poller that started it, and is given up on after 90 seconds. */
export const DM_MS = 100_000;
/** Longer than any delivery takes, also behind others for the same session: whoever had it in hand has failed. */
const LOST_MS = 10 * 60_000;
const SLOW_MS = 60_000, RECENT_MS = 2 * 86_400_000, FILES = 60;

/** Right before ocs is called. `by`: the message id that the note carries. */
export function markOut(env: NodeJS.ProcessEnv, platform: ChatPlatform, keys: readonly string[], owner: string, note: string, id: string, now: number): void {
  updateState(env, platform, (state) => { state.out = { ...state.out, ...Object.fromEntries(keys.map((k) => [k, { at: now, owner, ...(note.includes(id) ? { by: id } : {}) }])) }; });
}
/** Not on its way any more, whatever became of it. */
export function landed(state: WakeState, keys: readonly string[]): void {
  state.inflight = state.inflight.filter((x) => !keys.includes(x));
  for (const k of keys) delete state.out?.[k];
}
/** It is over: the next one does not say that it may be a repetition. */
export function told(state: WakeState, keys: readonly string[]): void {
  if (state.twice !== undefined) state.twice = state.twice.filter((x) => !keys.includes(x));
}
/** Runs a delivery of messages that are in flight. When it fails before ocs was called, they are free for the next round. */
export async function handing<T>(env: NodeJS.ProcessEnv, platform: ChatPlatform, keys: readonly string[], log: (line: string) => void, work: () => Promise<T>): Promise<T> {
  const out = () => keys.some((k) => readState(env, platform).out?.[k] !== undefined);
  const slow = setTimeout(() => log("still on its way after a minute, " + (out() ? "ocs was called" : "not handed to ocs yet") + ": " + keys.join(", ")), SLOW_MS);
  try { return await work(); } catch (error) {
    if (!out()) updateState(env, platform, (state) => landed(state, keys));
    throw error;
  } finally { clearTimeout(slow); }
}

/** Is a wake with this message in one of the channels? null: they cannot be read. */
export function stored(env: NodeJS.ProcessEnv, sender: string, id: string, since: number): boolean | null {
  const dir = join(ocsHome(env), "channels");
  let files: { path: string; at: number }[];
  try { files = readdirSync(dir).filter((f) => f.endsWith(".jsonl")).flatMap((f) => { const path = join(dir, f); try { return [{ path, at: statSync(path).mtimeMs }]; } catch { return []; } }); } catch { return null; }
  // Files are written in whole seconds on some disks.
  for (const { path } of files.filter((f) => f.at >= since - 2000).sort((a, b) => b.at - a.at).slice(0, FILES))
    for (const line of readRecordTail(path)) {
      if (!line.includes(id)) continue;
      try {
        const r = JSON.parse(line) as { from?: unknown; body?: unknown; ts?: unknown };
        if (r.from === sender && typeof r.body === "string" && r.body.includes(id) && !(Date.parse(String(r.ts)) < since - 2000)) return true;
      } catch { /* cut */ }
    }
  return false;
}

const idOf = (key: string): string => (/^[pa]:/.test(key) ? key.slice(2).split("@")[0]! : key);
/** What was in flight when this poller started, and what has been for far too long. Returns what cannot be told yet. */
export function settleInflight(env: NodeJS.ProcessEnv, log: (line: string) => void, platform: ChatPlatform = chatPlatform("lark"), left: readonly string[] = readState(env, platform).inflight, now = Date.now()): string[] {
  const before = readState(env, platform), waits: string[] = [], arrived: string[] = [], again: string[] = [], unsure: string[] = [], kept: string[] = [];
  const old = Object.entries(before.out ?? {}).flatMap(([k, x]) => (now - x.at > LOST_MS ? [k] : []));
  for (const key of new Set([...left, ...old])) {
    if (!before.inflight.includes(key)) continue;
    // A reply that a session was sending: to send it twice is worse than to lose it.
    if (key.startsWith("answered:")) { kept.push(key); continue; }
    const out = before.out?.[key];
    if (out === undefined) {
      // Never handed to ocs. A version before this note existed did not say so: then the channels do.
      (!key.startsWith("a:") && stored(env, platform.id, idOf(key), now - RECENT_MS) === true ? arrived : again).push(key);
      continue;
    }
    const there = out.by === undefined ? null : stored(env, platform.id, out.by, out.at);
    if (there === true) arrived.push(key);
    else if (now - out.at < DM_MS) waits.push(key);
    else (there === false && !out.owner.includes("@") ? again : unsure).push(key);
  }
  if (arrived.length + again.length + unsure.length + kept.length === 0) return waits;
  updateState(env, platform, (state) => {
    landed(state, [...arrived, ...again, ...unsure, ...kept]);
    told(state, arrived);
    state.handled.push(...kept, ...arrived.flatMap((k) => (k.startsWith("p:") ? [k, idOf(k)] : [k])).filter((k) => !state.handled.includes(k)));
    if (unsure.length > 0) state.twice = [...new Set([...(state.twice ?? []), ...unsure])].slice(-200);
  });
  for (const k of kept) log("in-flight " + k + " from a previous run: outcome unknown, not resent");
  for (const k of arrived) log("in-flight " + k + " from a previous run: it had arrived");
  for (const k of again) log("in-flight " + k + " from a previous run: it had not arrived and goes out again");
  for (const k of unsure) log("in-flight " + k + " from a previous run: outcome unknown, it goes out again and says so");
  return waits;
}
