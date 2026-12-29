// Which sessions are put away: closed to free their memory, with a line in their tab that opens them again
// (docs/sessions.md, "Put away"). For everything that asks who is there they still are. put-away.ts does the work.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { larkDir } from "../platforms/lark/chat.ts";
import { acquireLock } from "../store.ts";
import { dmWake } from "../wake.ts";

export interface Put {
  id: string; dir: string; title: string;
  /** Every address it answered to, lower case, and what `ocs who` said about it. */
  names: string[]; entry: Record<string, unknown>;
  block: string;
  /** The process that waits in its tab for Return. It becomes the session. 0: none yet. */
  holder: number;
  /** The run of the Rex server: after a restart of Rex the tab is gone without the user having closed it. */
  server?: string;
  /** When it began to close, when its process was told to end, and when that was gone. Once told it ends sooner or later,
   * so from then on this record stays until the session is seen in use again. */
  began?: number; leaving?: number; closed?: number;
  /** Its process, and the shell it was started from, if any. */
  pid?: number; shell?: number;
  /** Asked to open, and seen open. */
  opening?: number; back?: number;
  /** When its messages were handed over last, and how often. */
  sent?: number; tries: number; told?: true;
}
export interface PutState { on: boolean; /** Put away after so long without work, in ms. */ after: number; puts: Put[]; /** When messages opened a session again. */ opened: Record<string, number[]> }

/** Claude's prompt cache lasts an hour: after that a session that stayed open has to read everything again as well. */
export const AFTER_MS = 60 * 60_000;
const path = (env: NodeJS.ProcessEnv) => join(larkDir(env), "put-away.json");
export function readPuts(env: NodeJS.ProcessEnv): PutState {
  let s: Partial<PutState> = {};
  try { s = JSON.parse(readFileSync(path(env), "utf8")) as Partial<PutState>; } catch { /* never used */ }
  return { on: s.on === true, after: s.after ?? AFTER_MS, puts: s.puts ?? [], opened: s.opened ?? {} };
}
export function changePuts<T>(env: NodeJS.ProcessEnv, change: (s: PutState) => T): T {
  mkdirSync(larkDir(env), { recursive: true, mode: 0o700 });
  const unlock = acquireLock(path(env) + ".lock", env);
  try {
    const s = readPuts(env), out = change(s);
    writeFileSync(path(env) + ".tmp", JSON.stringify(s), { mode: 0o600 });
    renameSync(path(env) + ".tmp", path(env));
    return out;
  } finally { unlock(); }
}
export const forgetPut = (env: NodeJS.ProcessEnv, id: string): void => changePuts(env, (s) => { s.puts = s.puts.filter((p) => p.id !== id); });

/** The sessions put away, for a look at who is there. */
export const listening = (env: NodeJS.ProcessEnv): Put[] => readPuts(env).puts.filter((p) => p.closed !== undefined && p.back === undefined);
export function putOf(env: NodeJS.ProcessEnv, owner: string): Put | undefined {
  const o = owner.toLowerCase();
  return listening(env).find((p) => p.id === o || p.names.includes(o));
}

/** Whether a message that ocs kept without waking anybody still arrives: its session is put away, or was opened just now. */
export const willHear = (env: NodeJS.ProcessEnv, owner: string): boolean => { const o = owner.toLowerCase(); return readPuts(env).puts.some((p) => p.closed !== undefined && (p.id === o || p.names.includes(o))); };

/** Whether what `ocs dm --json` was given gets to the session, now or when it opens again. If not, it is to be sent once more. */
export const reaches = (out: string | null, owner: string, env: NodeJS.ProcessEnv = process.env): boolean => out !== null && (dmWake(out) !== "parked" || willHear(env, owner));

/** Presses Return in its tab, as the user would: there is one way in, so it cannot be opened twice. False when nothing waits there. */
export async function enter(put: Put, env: NodeJS.ProcessEnv, run: (...command: string[]) => Promise<string | null>, now = Date.now()): Promise<boolean> {
  if (put.holder === 0) return false;
  const out = await run("rex", "block", "call", "-s", put.block, "-b", put.block, "process");
  let at: { pid?: number; name?: string } | undefined;
  try { at = (JSON.parse(out ?? "null") as { foreground?: { pid?: number; name?: string } } | null)?.foreground; } catch { /* no Rex */ }
  if (at?.pid !== put.holder) return false;
  if (/^(?:ba|da)?sh$/.test(at.name ?? "") && (await run("rex", "send-key", "-s", put.block, "-b", put.block, "enter")) === null) return false;
  changePuts(env, (s) => { const p = s.puts.find((x) => x.id === put.id); if (p) p.opening ??= now; });
  return true;
}
