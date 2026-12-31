// Names that must not get into a public report: people, groups, teams and projects that this computer knows. The list is
// made when a report is written, is kept nowhere and is never part of the report.
import { Database } from "bun:sqlite";
import { existsSync, readdirSync } from "node:fs";
import { homedir, hostname, userInfo } from "node:os";
import { basename, join } from "node:path";
import { roots } from "./sessions/history.ts";

type Env = Record<string, string | undefined>;
const FROM = ["fact", "trusted", "delegates", "trait", "person", "apart", "met", "talk", "left", "name", "names", "friends", "plan", "room", "past", "projects", "session", "chats"];
const FIELDS = new Set(["name", "title", "alias", "names", "project", "team"]);
/** Words that a report needs, and folders that everybody has. */
const PLAIN = new Set(("shikigami lark feishu wechat wecom dingtalk slack telegram whatsapp douyin mail gmail github claude codex opencode antigravity agy ollama magpie homebrew rex ocs chrome-use wechat-use mail-use memory-use reminders-use lark-use lark-cli wacli " +
  "app apps api web docs test tests src main dev code work home desktop documents downloads projects project server client backend frontend tools scripts repo user users group chat team admin system unknown general random support " +
  "飞书 微信 企业微信 钉钉 抖音 式神 群聊 私聊 前端 后端 测试 产品 设计 运营 项目 用户 同事 朋友 家人").split(" "));

function* walk(x: unknown, field = "", depth = 0): Generator<string> {
  if (typeof x === "string") { if (FIELDS.has(field)) yield x; return; }
  if (depth > 6 || x === null || typeof x !== "object") return;
  for (const [k, v] of Object.entries(x)) yield* walk(v, Array.isArray(x) ? field : k, depth + 1);
}
function rows(file: string, sql: string): Record<string, string>[] {
  if (!existsSync(file)) return [];
  try { const db = new Database(file, { readonly: true }); try { return db.query(sql).all() as Record<string, string>[]; } finally { db.close(); } } catch { return []; }
}
const WANTED = "select k,v from local where " + FROM.map((k) => "k='" + k + "' or k glob '" + k + ":*'").join(" or ");
export function knownNames(env: Env = process.env): string[] {
  const home = env.SHIKIGAMI_HOME || join(env.HOME || homedir(), ".shikigami"), desks = join(home, "oncall"), out = new Set<string>();
  let dirs = [""];
  try { dirs = ["", ...readdirSync(desks, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)]; } catch { /* no on-call */ }
  for (const d of dirs) for (const r of rows(join(desks, d, "desk.sqlite"), WANTED)) {
    try { const v = JSON.parse(r.v!); for (const n of walk(v)) out.add(n); if (/^names?:/.test(r.k!) && typeof v === "string") out.add(v); if (r.k === "projects") for (const p of Object.keys(v?.also ?? {})) out.add(p); } catch { /* not ours */ }
  }
  for (const r of rows(roots(env as NodeJS.ProcessEnv, env.HOME || homedir()).db, "select distinct dir from sessions")) if (r.dir) out.add(basename(r.dir));
  try { out.add(userInfo().username); } catch { /* none */ }
  out.add(hostname().replace(/\.local$/, ""));
  return [...out];
}

const sign = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Each name goes, and each part of a name that is written with a capital. A few plain words go with them: better than one name too many. */
export function withoutNames(text: string, names: readonly string[]): { text: string; count: number } {
  const exact = new Set<string>(), any = new Set<string>();
  const put = (n: string) => {
    if (PLAIN.has(n.toLowerCase()) || /^[\d\s\p{P}]*$/u.test(n)) return;
    if (/^[\x20-\x7e]+$/.test(n)) { if (n.length >= 6) any.add(n); else if (n.length >= 3) exact.add(n); } else if ([...n].length >= 2) any.add(n);
  };
  for (const raw of names) { const n = raw.normalize("NFC").trim(); if (n.length > 80) continue; put(n); const parts = n.split(/[\s()（）/·・,，]+/); if (parts.length > 1) for (const p of parts) if (!/^[\x20-\x7e]+$/.test(p) || /^[A-Z][a-z]{2,}$/.test(p)) put(p); }
  let count = 0, out = text.normalize("NFC");
  for (const [set, flags] of [[any, "giu"], [exact, "gu"]] as const) {
    if (set.size === 0) continue;
    const by = [...set].sort((a, b) => b.length - a.length).map((n) => (/^\w/.test(n) ? "(?<![A-Za-z0-9_])" : "") + sign(n) + (/\w$/.test(n) ? "(?![A-Za-z0-9_])" : ""));
    out = out.replace(new RegExp(by.join("|"), flags), () => { count++; return "[name]"; });
  }
  return { text: out, count };
}
