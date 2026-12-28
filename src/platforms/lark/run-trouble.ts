// Why a run of Codex came to nothing. OCS only says that it failed; Codex notes the reason in its own file of the session.
// Only the kind of reason leaves this file, never what was written.
import { closeSync, fstatSync, openSync, readdirSync, readSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** quota: the user's allowance is used up. model: this account may not use the model. signin: not signed in. start: Codex did not start at all. failed: something else. */
export type RunTrouble = "quota" | "model" | "signin" | "start" | "failed";
const TAIL = 256 * 1024, DAY = 864e5;

export function kindOf(error: string): RunTrouble {
  if (/usage.?limit|quota|insufficient_|rate.?limit|too many requests|"?status"?:\s*429/i.test(error)) return "quota";
  if (/model_not_found|model.{0,80}(?:not supported|does not exist|not available|no access)/i.test(error)) return "model";
  if (/unauthori[sz]ed|"?status"?:\s*401|not logged in|log ?in again|refresh.?token|invalid.{0,20}(?:token|api.?key)/i.test(error)) return "signin";
  return "failed";
}
export function troubleOf(session: unknown, now = Date.now(), codex = process.env.CODEX_HOME || join(homedir(), ".codex")): RunTrouble {
  if (typeof session !== "string" || !/^[\w-]{8,64}$/.test(session)) return "failed";
  for (const t of [now, now - DAY]) {
    const d = new Date(t), two = (n: number) => String(n).padStart(2, "0"), dir = join(codex, "sessions", String(d.getFullYear()), two(d.getMonth() + 1), two(d.getDate()));
    try {
      const name = readdirSync(dir).find((f) => f.endsWith(session + ".jsonl"));
      if (name === undefined) continue;
      const fd = openSync(join(dir, name), "r");
      try {
        const size = fstatSync(fd).size, b = Buffer.alloc(Math.min(size, TAIL));
        readSync(fd, b, 0, b.length, size - b.length);
        for (const line of b.toString("utf8").split("\n").reverse()) {
          if (!line.includes('"event_msg"')) continue;
          try {
            const { type, payload: p } = JSON.parse(line);
            const error = type !== "event_msg" ? undefined : p?.type === "error" ? p : p?.type === "task_complete" ? p.error : undefined;
            if (error) return kindOf(JSON.stringify(error).replaceAll("\\", ""));
          } catch { /* cut off */ }
        }
      } finally { closeSync(fd); }
    } catch { /* no such day */ }
  }
  return "failed";
}
