// Who a Claude session is working for right now: the user, who typed the last thing it was given, or somebody else whose
// message woke it. What is private is shown for the user's own request only.
import { claudeRecord } from "./claude-context.ts";

type Rec = { type?: unknown; isSidechain?: unknown; isMeta?: unknown; isCompactSummary?: unknown; promptSource?: unknown; origin?: { kind?: unknown }; message?: { content?: unknown }; attachment?: { type?: unknown; origin?: { kind?: unknown } } };

/** From the lines of a transcript. False also when that cannot be told. */
export function lastTyped(lines: readonly string[]): boolean {
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i]!.includes('"user"') && !lines[i]!.includes('"queued_command"')) continue;
    let r: Rec;
    try { r = JSON.parse(lines[i]!) as Rec; } catch { continue; }
    if (r.isSidechain === true || r.isCompactSummary === true) continue;
    const queued = r.type === "attachment" && r.attachment?.type === "queued_command", said = r.message?.content;
    if (!queued && (r.type !== "user" || (Array.isArray(said) && said.some((x) => (x as { type?: unknown } | null)?.type === "tool_result")))) continue;
    const kind = (queued ? r.attachment!.origin : r.origin)?.kind;
    if (kind === "human") return true;
    // Its own work in the background came to an end, or the program told it something.
    if (kind === "task-notification" || (kind === undefined && r.isMeta === true && !lines[i]!.includes("[ocs wake]"))) continue;
    return false;
  }
  return false;
}

/** `me`: the addresses of the session that runs this; none: the user's own terminal, if it is one. */
export function typedHere(me: readonly string[], env: NodeJS.ProcessEnv = process.env): boolean {
  if (me.length === 0) return process.stdin.isTTY === true && process.stdout.isTTY === true && env.CLAUDECODE === undefined;
  const id = me.find((x) => /^claude-[0-9a-f]{8}$/.test(x));
  return id !== undefined && lastTyped(claudeRecord(id, env));
}
