// Codex names a conversation itself and has no option for it, so one that was started with a prompt is found afterwards by
// that prompt (docs/oncall.md, "A session for each chat you hand over"). Its files are only read.
import { createHash } from "node:crypto";
import { closeSync, openSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { lines, roots } from "./history.ts";

const DAY = 86_400_000, HEAD = 8 << 20;
const FILE = /^rollout-.*-([0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl$/;
/** Its IDs begin with the time. */
const bornAt = (id: string): number => parseInt(id.slice(0, 8) + id.slice(9, 13), 16);
/** The conversations of the days around a moment, oldest first. */
function around(at: number, root: string): { id: string; path: string }[] {
  return [at - DAY, at, at + DAY].flatMap((t) => {
    const d = new Date(t), dir = join(root, "sessions", String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0"));
    try { return readdirSync(dir).flatMap((f) => { const id = FILE.exec(f)?.[1]; return id ? [{ id, path: join(dir, f) }] : []; }); } catch { return []; }
  }).sort((a, b) => (a.id < b.id ? -1 : 1));
}

/** What is kept of a prompt to know it again. */
export const promptMark = (prompt: string): string => createHash("sha256").update(prompt.trim()).digest("hex");
/** What the user said first; what Codex adds about the machine and the project also comes as the user's. */
function firstSaid(path: string): string | undefined {
  const fd = openSync(path, "r");
  try {
    for (const { line } of lines(fd, 0, Math.min(statSync(path).size, HEAD))) {
      if (!line.toString("latin1", 0, 300).includes('"type":"message"')) continue;
      const m = (JSON.parse(line.toString("utf8")) as { payload?: { role?: string; content?: { text?: string }[] } }).payload;
      const said = m?.role === "user" ? (m.content ?? []).map((p) => p.text ?? "").join("\n").trim() : "";
      if (said !== "" && !/^(<|# AGENTS\.md)/.test(said)) return said;
    }
  } catch { /* being written */ } finally { closeSync(fd); }
  return undefined;
}
/** The conversation that began with this prompt, not before `since`. Undefined while Codex has not written it down. A copy
 * made of it later begins the same way, so the oldest counts. */
export function codexBegun(mark: string, since: number, root = roots().codex): string | undefined {
  return around(since, root).find((f) => { if (bornAt(f.id) < since) return false; try { const said = firstSaid(f.path); return said !== undefined && promptMark(said) === mark; } catch { return false; } })?.id;
}
/** The file of a Codex conversation. */
export const codexTranscript = (id: string, root = roots().codex): string | null => around(bornAt(id), root).find((f) => f.id === id)?.path ?? null;
