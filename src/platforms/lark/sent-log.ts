// Which of the owner's messages an agent sent, in Lark, and by a session in the other apps (docs/lark.md, "Learning how you write").
//
// Agents send under the owner's account, so Lark itself cannot tell them from typed ones. Every send through
// larkCliRunner lands here, whatever command made it. No text is kept: the id when Lark gave one, and a hash of
// the text for sends whose answer has no usable id (lark-use) or was lost.
import { createHash } from "node:crypto";
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ocsHome } from "../../store.ts";
import { lately } from "../../lately.ts";
import { unmark } from "../../mark.ts";
import { sessionAddress } from "../../sessions/address.ts";

const HASH_WINDOW_MS = 10 * 60_000;
const logPath = (env: NodeJS.ProcessEnv) => join(ocsHome(env), "lark", "agent-sent.jsonl");

/** Same text in the send and in the listing: mention tags read back as @name, and the mark of an AI does not count. */
export function textHash(text: string): string {
  const plain = unmark(text).replace(/<at\b[^>]*>(.*?)<\/at>/g, "@$1").replace(/@+/g, "@").replace(/\s+/g, " ").trim();
  return createHash("sha256").update(plain).digest("hex").slice(0, 20);
}

/** The session that sends, by its address; none for on-call itself. */
function sessionIn(env: NodeJS.ProcessEnv): string {
  const claude = env.CLAUDE_CODE_SESSION_ID, codex = env.CODEX_THREAD_ID, id = claude || codex || "";
  return /^[0-9a-f]{8}-/.test(id) ? sessionAddress(claude ? "claude" : "codex", id) : "";
}

/** Never throws: losing a record must not turn a sent message into a failed send. */
export function recordSent(env: NodeJS.ProcessEnv, sent: { ids?: readonly string[]; text?: string; /** The direct chat, as "slack:D…", in an app that cannot be searched for what was sent. */ to?: string }, now = Date.now()): void {
  try {
    const ids = (sent.ids ?? []).filter((id) => /^[A-Za-z0-9+/=_.:-]{4,200}$/.test(id));
    if (ids.length === 0 && !sent.text) return;
    lately("sent", env);
    if (process.env.NODE_ENV === "test" && !env.OCS_HOME) return; // bun test never writes to the real home
    mkdirSync(join(ocsHome(env), "lark"), { recursive: true, mode: 0o700 });
    appendFileSync(logPath(env), JSON.stringify({ at: now, ...(sessionIn(env) ? { by: sessionIn(env) } : {}), ...(ids.length > 0 ? { ids } : {}), ...(sent.text ? { h: textHash(sent.text) } : {}), ...(sent.to ? { to: sent.to } : {}) }) + "\n", { mode: 0o600 });
  } catch { /* the message is out either way */ }
}

/** The text a lark-cli / lark-use call sends; undefined when the call sends nothing. */
export function sendingText(args: readonly string[]): string | undefined {
  const im = args[0] === "im" && (args[1] === "+messages-send" || args[1] === "+messages-reply");
  if ((!im && args[0] !== "send-chat" && args[0] !== "send-person") || args.includes("--dry-run")) return undefined;
  return inlineText(args);
}

export function inlineText(args: readonly string[]): string {
  const flag = (name: string) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : args.find((a) => a.startsWith(name + "="))?.slice(name.length + 1);
  };
  const content = flag("--content");
  if (content !== undefined) {
    try { const text = (JSON.parse(content) as { text?: unknown }).text; if (typeof text === "string") return text; } catch { /* not a text message */ }
  }
  return flag("--text") ?? flag("--markdown") ?? "";
}

/** Record a finished call. Only an explicit "ok": false means nothing went out. */
export function recordCall(env: NodeJS.ProcessEnv, args: readonly string[], output: string): void {
  const text = sendingText(args);
  if (text === undefined || /"ok"\s*:\s*false/.test(output)) return;
  recordSent(env, { ids: /"message_id"\s*:\s*"(om_[A-Za-z0-9]{1,128})"/.exec(output)?.slice(1, 2) ?? [], text });
}

export interface SentLog { since: number | null; has: (id: string, text: string, at: number | null) => boolean; /** An agent sent it, and it now says what no agent wrote: the user changed it. */ changed: (id: string, text: string) => boolean; /** When it was sent, for one whose id is on record. */ sentAt: (id: string) => number | undefined }

/** Which session sent a message, for those sent since it is on record; else "". */
export function sentBy(env: NodeJS.ProcessEnv): (id: string, text: string, at: number) => string {
  const ids = new Map<string, string>(), hashes = new Map<string, { at: number; by: string }[]>();
  let raw = "";
  try { raw = readFileSync(logPath(env), "utf8"); } catch { /* nothing recorded yet */ }
  for (const line of raw.split("\n")) {
    try {
      const r = JSON.parse(line) as { at: number; ids?: string[]; h?: string; by?: string };
      if (!r.by) continue;
      for (const id of r.ids ?? []) ids.set(id, r.by);
      if (r.h !== undefined) hashes.set(r.h, [...(hashes.get(r.h) ?? []), { at: r.at, by: r.by }]);
    } catch { /* blank or torn line */ }
  }
  return (id, text, at) => ids.get(id) ?? hashes.get(textHash(text))?.find((x) => Math.abs(x.at - at) < HASH_WINDOW_MS)?.by ?? "";
}

/** Direct chats of an app in which a session sent something in that time. */
export function sentTo(env: NodeJS.ProcessEnv, app: string, from: number, to: number): string[] {
  let raw = "";
  try { raw = readFileSync(logPath(env), "utf8"); } catch { /* nothing recorded yet */ }
  return [...new Set(raw.split("\n").flatMap((line) => {
    try { const r = JSON.parse(line) as { at: number; to?: string }; return r.at >= from && r.at < to && r.to?.startsWith(app + ":") ? [r.to.slice(app.length + 1)] : []; } catch { return []; }
  }))];
}

export function readSent(env: NodeJS.ProcessEnv): SentLog {
  const ids = new Map<string, number>();
  const hashes = new Map<string, number[]>();
  let since: number | null = null;
  let raw = "";
  try { raw = readFileSync(logPath(env), "utf8"); } catch { /* nothing recorded yet */ }
  for (const line of raw.split("\n")) {
    try {
      const r = JSON.parse(line) as { at: number; ids?: string[]; h?: string };
      since = Math.min(since ?? r.at, r.at);
      for (const id of r.ids ?? []) if (!ids.has(id)) ids.set(id, r.at);
      if (r.h !== undefined) hashes.set(r.h, [...(hashes.get(r.h) ?? []), r.at]);
    } catch { /* blank or torn line */ }
  }
  return { since, has: (id, text, at) => ids.has(id) || (at !== null && (hashes.get(textHash(text)) ?? []).some((t) => Math.abs(t - at) < HASH_WINDOW_MS)), changed: (id, text) => ids.has(id) && !hashes.has(textHash(text)), sentAt: (id) => ids.get(id) };
}
