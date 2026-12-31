// The last thing said in a chat, for the list of chats in the app on this Mac. It is read only for the rows in sight, kept in
// memory and never written down.
import { unmark } from "../mark.ts";
import { messageTime } from "../wake.ts";
import type { LarkMessage } from "./lark/chat.ts";
import type { Target } from "./lark/oncall-policy.ts";
import type { Desk } from "./lark/oncall.ts";

/** from: who wrote it, in a group. text is empty for a picture and the like: type tells what it is. */
export interface Said { from: string; mine: boolean; text: string; type: string; at: number }
/** news: when something was last heard from that chat, as far as is known without asking. */
export interface Wanted { desk: Desk; target: Omit<Target, "since">; news: number }

const LONG = 80, KEEP = 500, BACK_MS = 30 * 86_400_000;
/** Read anew after this long even if nothing was heard. */
export const AGAIN_MS = 5 * 60_000;
/** An app that failed twice in a row is left alone: what it still allows is for the answers. */
export const REST_MS = 10 * 60_000;

/** What a message says, on one line and cut. */
export function wordsOf(m: LarkMessage): { text: string; type: string } {
  const type = m.msg_type ?? "text", words = type === "text" || type === "post" ? [...unmark(m.content ?? "").replace(/\s+/g, " ").trim()] : [];
  return { text: words.length > LONG ? words.slice(0, LONG - 1).join("") + "…" : words.join(""), type };
}

/** The newest of these that somebody wrote. They come newest first. */
export function lastOf(messages: readonly LarkMessage[], owner: string, scope: Target["scope"]): Said | null {
  for (const m of messages) {
    const at = messageTime(m), type = m.msg_type ?? "text";
    if (at === null || m.deleted || type === "system" || !m.sender?.id) continue;
    const mine = m.sender.id === owner;
    return { from: scope === "group" && !mine ? m.sender.name ?? "" : "", mine, ...wordsOf(m), at };
  }
  return null;
}

interface Had { looked: number; news: number; said: Said | null }
interface Line { queue: Wanted[]; work?: Promise<void>; failed: number; until: number }

export class LastSaid {
  private had = new Map<string, Had>();
  private lines = new Map<Desk, Line>();
  constructor(private now: () => number = Date.now) {}

  private key(x: Wanted): string { return x.desk.ref + " " + x.target.chat; }
  private due(x: Wanted): boolean {
    const had = this.had.get(this.key(x));
    return !had || x.news > had.news || this.now() - had.looked >= AGAIN_MS;
  }
  /** What is known after at most that long, one for each. Undefined: not read yet, ask again. Null: it cannot be read, or nothing is there. */
  async look(all: readonly Wanted[], ms: number): Promise<(Said | null | undefined)[]> {
    // Rows that are out of sight by now are not read any more.
    for (const line of this.lines.values()) line.queue = [];
    for (const x of all) if (this.due(x) && !x.desk.isShut(x.target.chat)) this.line(x.desk).queue.push(x);
    const work = [...this.lines].filter(([, line]) => line.queue.length > 0 || line.work).map(([desk, line]) => (line.work ??= this.run(desk, line).finally(() => { line.work = undefined; })));
    if (work.length > 0) await Promise.race([Promise.all(work), Bun.sleep(ms)]);
    return all.map((x) => {
      if (x.desk.isShut(x.target.chat)) { this.had.delete(this.key(x)); return null; }
      const had = this.had.get(this.key(x));
      return had ? had.said : this.now() < this.line(x.desk).until ? null : undefined;
    });
  }
  private line(desk: Desk): Line {
    let line = this.lines.get(desk);
    if (!line) this.lines.set(desk, (line = { queue: [], failed: 0, until: 0 }));
    return line;
  }
  /** One chat of an app after the other. */
  private async run(desk: Desk, line: Line): Promise<void> {
    for (let x = line.queue.shift(); x; x = line.queue.shift()) {
      if (this.now() < line.until) { line.queue = []; return; }
      const key = this.key(x), looked = this.now();
      let said = this.had.get(key)?.said ?? null;
      try { said = lastOf(await readRows(desk, x.target, looked, 5), desk.plan().owner, x.target.scope); line.failed = 0; }
      catch { if (++line.failed >= 2) { line.failed = 0; line.until = this.now() + REST_MS; } }
      if (desk.isShut(x.target.chat)) continue; // switched off meanwhile
      this.had.delete(key);
      this.had.set(key, { looked, news: x.news, said });
      if (this.had.size > KEEP) this.had.delete(this.had.keys().next().value!);
    }
  }
}

/** The last messages of a chat, read beside the answers. */
export async function readRows(desk: Desk, t: Wanted["target"], now: number, n: number): Promise<LarkMessage[]> {
  const owner = desk.plan().owner, api = desk.api;
  if (!api.owner) { if (desk.app === "lark") api.owner = owner; else desk.ready(); }
  if (api.owner !== owner) throw Error("Another account");
  const rows = api.past ? await api.past(t.chat, n) : (await api.read({ ...t, since: now - BACK_MS })).messages;
  if (api.owner !== owner) throw Error("Another account");
  return rows;
}
