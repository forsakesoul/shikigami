// For the wake about a message in an app beside Lark: whether the writer decides for the user (side-deputy.ts). Apart from
// side-deputy.ts, as the poller reads it too and needs nothing else of on-call.
import { Database } from "bun:sqlite";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Locale } from "../i18n.ts";
import { hereWords, KEY, type Saved } from "./lark/oncall-delegate.ts";
import { splitChat } from "./wechat/accounts.ts";

/** Only their direct chat counts there, and high-risk matters stay with the user. */
export function decidesBeside(env: NodeJS.ProcessEnv, app: string, at: string, told: readonly string[], lang: Locale): { lines: string[]; tells: string[] } {
  const none = { lines: [], tells: [] }, root = join(env.SHIKIGAMI_HOME || join(env.HOME || homedir(), ".shikigami"), "oncall"), { account, chat } = app === "wechat" ? splitChat(at) : { account: "", chat: at }, path = join(root, account ? app + "~" + account : app, "desk.sqlite");
  if (!existsSync(path)) return none;
  try {
    const db = new Database(path, { readonly: true });
    try {
      db.exec("pragma busy_timeout=2000");
      const read = <T>(k: string) => { const r = db.query("select v from local where k=?").get(k) as { v: string } | null; return r && (JSON.parse(r.v) as T | null); }, s = read<Saved>(KEY);
      if (!s || s.owner !== read<{ owner: string }>("plan")?.owner || read("paused")) return none;
      const mine = Object.values(s.list).filter((x) => x.scope.kind !== "group" && x.people.some((p) => p.chat === chat)), every = mine.find((x) => x.scope.kind === "all"), of = every ?? mine[0];
      if (of === undefined) return none;
      const line = hereWords[lang](of.people.find((p) => p.chat === chat)!.name, every ? [] : mine.slice(0, 3).map((x) => (x.scope as { project: string }).project), false), key = "who:decides-" + at + ":" + Bun.hash(line).toString(36);
      return told.includes(key) ? none : { lines: [line], tells: [key] };
    } finally { db.close(); }
  } catch { return none; }
}
