// What sessions sent under the user's name in an app that does not tell who wrote a message. WeChat keeps no trace of it, but the
// transcripts of the sessions on this Mac have the commands. Only those commands are looked at, and nothing of them is kept on disk.
import { statSync } from "node:fs";
import { open } from "node:fs/promises";
import { join } from "node:path";
import { roots } from "../../sessions/history.ts";

export interface Command { at: number; text: string }
/** begin: the oldest transcript there still is. What was sent before that nobody can tell. */
export interface Commands { begin: number; list: Command[] }
const DAY = 86_400_000, HOUR = 3_600_000, PIECE = 8 * 1024 * 1024, LONGEST = 4_000, SHORT = 4;
/** Without what quoting on a command line, in JSON and WeChat itself may change. */
const bare = (s: string): string => s.replace(/\\+[nrt"]/g, "").replace(/[\s"'\\]+/g, "");
const CALL = ["tool_use", "function_call", "custom_tool_call"].map((x) => Buffer.from(x));
/** wechat-use and this program themselves, or a script around them. */
const SENDS = /wechat[^\n]{0,200}?(?:send|reply)|--text|send[\w.-]*\.(?:sh|py|ts|js)/i;

/** Reads every transcript that was written to since then, in pieces, so that the answers go on meanwhile. */
export async function commands(since: number, at = roots()): Promise<Commands> {
  const list: Command[] = [];
  let begin = Date.now();
  for (const dir of [join(at.claude, "projects"), join(at.codex, "sessions")]) {
    let files: string[];
    try { files = await Array.fromAsync(new Bun.Glob("**/*.jsonl").scan({ cwd: dir, absolute: true })); } catch { continue; } // that agent is not used here
    for (const path of files) {
      const f = statSync(path, { throwIfNoEntry: false });
      if (!f) continue;
      begin = Math.min(begin, f.mtimeMs);
      if (f.mtimeMs < since) continue;
      const take = (b: Buffer) => {
        if (!CALL.some((c) => b.includes(c))) return;
        const line = b.toString("utf8"), when = Date.parse(/"timestamp":"([^"]+)"/.exec(line)?.[1] ?? "");
        const from = SENDS.exec(line)?.index;
        if (from !== undefined && when >= since) list.push({ at: when, text: bare(line.slice(Math.max(0, from - 200), from + LONGEST)) });
      };
      let rest: Buffer = Buffer.alloc(0);
      try {
        await using file = await open(path);
        const piece = Buffer.allocUnsafe(Math.min(PIECE, f.size + 1));
        for (;;) {
          const { bytesRead } = await file.read(piece, 0, piece.length);
          if (bytesRead === 0) break;
          const all = Buffer.concat([rest, piece.subarray(0, bytesRead)]);
          let start = 0;
          for (let end = all.indexOf(10); end >= 0; end = all.indexOf(10, start)) { take(all.subarray(start, end)); start = end + 1; }
          rest = all.subarray(start);
        }
        if (rest.length > 0) take(rest);
      } catch { throw Error("A transcript cannot be read"); } // then nobody can tell, and the chat is tried again later
    }
  }
  return { begin, list: list.sort((a, b) => a.at - b.at) };
}

/** From when on sessions wrote in a chat: nothing under the user's name counts as theirs after it. 0: they did, and nobody can tell
 *  since when. Undefined: no session did. id: the chat, as a command names it. held: since when a session has the chat. */
export function sessionsSince(c: Commands, id: string, own: readonly { at: number; text: string }[], held?: number): number | undefined {
  let first = held ?? Infinity;
  const named = c.list.find((x) => x.text.includes(id) && /wechat[^;|&]{0,60}(?:send|reply)/i.test(x.text));
  if (named) first = Math.min(first, named.at);
  for (const m of [...own].sort((a, b) => a.at - b.at)) {
    if (m.at >= first) break;
    const text = bare(m.text);
    if (text.length < SHORT) continue;
    // The command comes first. It may have waited for the user's yes, and the clocks may differ a little.
    let i = c.list.findIndex((x) => x.at >= m.at - 2 * HOUR);
    for (; i >= 0 && i < c.list.length && c.list[i]!.at <= m.at + 5 * 60_000; i++) if (c.list[i]!.text.includes(text)) { first = m.at; break; }
  }
  return first === Infinity ? undefined : first - c.begin < 3 * DAY ? 0 : first;
}
