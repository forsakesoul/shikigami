// Pictures in DingTalk messages, downloaded so that they go into the prompt of an on-call session as images (pictures.ts).
// dws names a picture in the message's own text, "[图片消息](mediaId=…)", and
// `dws chat message download-media` trades that id for a temporary URL. The file stays for a week;
// the path is kept in the message's own field, never in its text, so that nobody's words can name a file.
import { chmodSync, existsSync, mkdirSync, openSync, readSync, closeSync, readdirSync, renameSync, rmSync, statSync, unlinkSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseDws } from "./dws.ts";
import type { CliRun } from "../types.ts";

/** The id in "[图片消息](mediaId=…) 注意：如需下载…" as the message list prints it. */
export const mediaIdOf = (content: string | undefined): string | undefined =>
  /^\s*\[图片消息\]\(mediaId=([^)\s]+)\)/.exec(content ?? "")?.[1];

const mediaDir = (env: NodeJS.ProcessEnv): string => join(env.SHIKIGAMI_HOME || join(homedir(), ".shikigami"), "dingtalk-media");

/** A name without separators, made distinct by the id it came from. */
const nameOf = (messageId: string, mediaId: string): string => {
  let hash = 5381;
  for (const c of mediaId) hash = ((hash << 5) + hash + c.charCodeAt(0)) >>> 0;
  return messageId.replace(/\W/g, "_").slice(0, 60) + "-" + hash.toString(36);
};

/** The extension from the bytes, for the download URL names nothing. */
const sniff = (path: string): string => {
  const head = Buffer.alloc(4);
  try {
    const fd = openSync(path, "r");
    try { readSync(fd, head, 0, 4, 0); } finally { closeSync(fd); }
  } catch { return ".png"; }
  if (head[0] === 0x89 && head[1] === 0x50) return ".png";
  if (head[0] === 0xff && head[1] === 0xd8) return ".jpg";
  if (head[0] === 0x47 && head[1] === 0x49) return ".gif";
  if (head.slice(0, 4).toString("latin1") === "RIFF") return ".webp";
  return ".png";
};

/** Where the picture of this message lives, downloading it once if it is not there yet. Null when it does not come. */
export async function downloadMedia(run: CliRun, owner: string, chat: string, messageId: string, mediaId: string, env: NodeJS.ProcessEnv = process.env): Promise<string | null> {
  const d = mediaDir(env), base = join(d, nameOf(messageId, mediaId));
  try {
    for (const ext of [".png", ".jpg", ".gif", ".webp"]) {
      const f = base + ext;
      if (existsSync(f) && statSync(f).size > 0) return f;
    }
    if (owner === "" || !messageId || !mediaId) return null;
    mkdirSync(d, { recursive: true, mode: 0o700 });
    const part = base + ".part";
    const r = parseDws(await run(["chat", "message", "download-media", "--type", "mediaId", "--resource-id", mediaId, "--message-id", messageId,
      "--open-conversation-id", chat, "--output", part, "--profile", owner, "--format", "json"]));
    if (!r.ok || !existsSync(part) || statSync(part).size === 0) { rmSync(part, { force: true }); return null; }
    const done = base + sniff(part);
    renameSync(part, done);
    chmodSync(done, 0o600);
    // On-call runs for days: the cap holds only when it is looked at now and then, not once at the start.
    sweepMedia(env);
    return done;
  } catch { rmSync(base + ".part", { force: true }); return null; }
}

/** Old pictures go, and so does bulk beyond 200 MB, oldest first. At the start, and after each download. */
export function sweepMedia(env: NodeJS.ProcessEnv = process.env, maxAgeMs = 7 * 24 * 60 * 60_000, capBytes = 200 * 1024 * 1024, now = Date.now()): void {
  const d = mediaDir(env);
  let files: string[];
  try { files = readdirSync(d); } catch { return; }
  // What a download left half-written goes once it is a day old: dws may still be writing a fresh one.
  for (const f of files.filter((f) => f.endsWith(".part"))) { const p = join(d, f); try { if (now - statSync(p).mtimeMs > maxAgeMs) unlinkSync(p); } catch { /* next sweep */ } }
  const named = files.filter((f) => !f.endsWith(".part")).map((f) => {
    const p = join(d, f);
    try { const s = statSync(p); return { p, at: s.mtimeMs, size: s.size }; } catch { return null; }
  }).filter((x): x is { p: string; at: number; size: number } => x !== null).sort((a, b) => a.at - b.at);
  let total = named.reduce((sum, x) => sum + x.size, 0);
  for (const x of named) {
    if (now - x.at > maxAgeMs || total > capBytes) {
      try { unlinkSync(x.p); total -= x.size; } catch { /* next sweep */ }
    }
  }
}
