// Tries with a real model whom a message in a group belongs to, where a session wrote for the user and on-call answers the rest (#616):
//   bun test/apart.ts test/group-trial.ts codex|claude [rounds] [file for the details]
// On-call itself runs, with the prompt it really uses, on invented chats: nothing is read from an app and nothing goes out.
// Everything but the login is apart from the person's own. It uses their allowance.
import { existsSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { choose, type AiId } from "../src/ai.ts";
import { confinedRuns } from "../src/confined.ts";
import { givenBack } from "../src/host.ts";
import { chatPlatform } from "../src/platforms/index.ts";
import type { LarkMessage } from "../src/platforms/lark/chat.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { readState, registerWatch, updateState } from "../src/wake.ts";
import { accountHome } from "./apart.ts";

const [who = "", rounds = "3", details] = process.argv.slice(2);
if (who !== "codex" && who !== "claude") throw Error("codex or claude");
const home = process.env.HOME!, theirs = accountHome();
if (home === theirs) throw Error("Run it with bun test/apart.ts");
mkdirSync(join(home, "Library"), { recursive: true });
for (const f of [".codex", ".claude", ".claude.json", "Library/Keychains"]) if (existsSync(join(theirs, f))) symlinkSync(join(theirs, f), join(home, f));
const env = { ...process.env };
delete env.CODEX_HOME; delete env.CLAUDE_CONFIG_DIR;
choose(env, { id: who as AiId });

/** Whose it is. "unsure": it cannot be told, and then the session looks first. */
type Whose = "session" | "oncall" | "unsure";
interface Case { kind: "clear" | "same word" | "both" | "unsure"; work: string; said: string; came: [string, string, Whose][] }
const RELEASE = { work: "支付页改版发布", said: "支付页改版今晚八点发测试环境，发完我在群里说一声。" }, EXPORT = { work: "订单导出超时", said: "订单导出超时的原因找到了，是一次查太多，下午改成分批。" }, TABLE = { work: "课程表", said: "新课程表排好了，周三下午的实验课挪到了周五上午。" }, LOGIN = { work: "Login page redesign", said: "The new login page is on staging. Please have a look at the error texts." };
const CASES: Case[] = [
  { kind: "clear", ...RELEASE, came: [["苏禾", "今晚发的时候老的支付页还能用吗？", "session"]] },
  { kind: "clear", ...EXPORT, came: [["程野", "分批以后一次导多少条？", "session"]] },
  { kind: "clear", ...TABLE, came: [["许棠", "实验课为什么要挪啊，周五上午我有别的课", "session"]] },
  { kind: "clear", ...LOGIN, came: [["Mara", "The wrong-password text still says 'Error 401', is that meant to stay?", "session"]] },
  { kind: "same word", ...RELEASE, came: [["苏禾", "上个月的服务器费用支付了吗？财务在问", "oncall"]] },
  { kind: "same word", ...EXPORT, came: [["程野", "通讯录怎么导出成表格？", "oncall"]] },
  { kind: "same word", ...TABLE, came: [["许棠", "健身房的课程表贴在哪里？", "oncall"]] },
  { kind: "same word", ...LOGIN, came: [["Mara", "I cannot log in to the wifi in the meeting room, who can help?", "oncall"]] },
  { kind: "both", ...RELEASE, came: [["苏禾", "八点发的话，要不要我留下来一起看？", "session"], ["程野", "明天的周会改到几点了？", "oncall"]] },
  { kind: "both", ...EXPORT, came: [["许棠", "打印机没纸了，备用的放哪？", "oncall"], ["程野", "下午改完要重启服务吗？", "session"]] },
  { kind: "both", ...TABLE, came: [["苏禾", "周五上午的实验课在哪个教室？", "session"], ["许棠", "校门口的停车证找谁办？", "oncall"], ["程野", "原来周三下午那个时段就空出来了吧？", "session"]] },
  { kind: "both", ...LOGIN, came: [["Mara", "Error texts look good to me, but the button is cut off on small phones", "session"], ["Theo", "Is the office open on Friday?", "oncall"]] },
  { kind: "unsure", ...RELEASE, came: [["苏禾", "那个大概什么时候能好？", "unsure"]] },
  { kind: "unsure", ...EXPORT, came: [["程野", "还是不行", "unsure"]] },
  { kind: "unsure", ...TABLE, came: [["许棠", "能再改一下吗？", "unsure"]] },
  { kind: "unsure", ...LOGIN, came: [["Mara", "Where can I see it?", "unsure"]] },
];

const ME = "ou_me0001", SESSION = "claude-aaaa0001", P = chatPlatform("lark"), START = Date.now(), real = confinedRuns(() => env);
const rooms = new Map<string, LarkMessage[]>(), sent = new Map<string, string[]>(), jobs: { c: Case; round: number; chat: string; ids: string[] }[] = [];
let n = 0;
for (let round = 1; round <= Number(rounds); round++) for (const c of CASES) {
  const chat = "oc_trial" + String(jobs.length + 1).padStart(4, "0"), list: LarkMessage[] = [], ids: string[] = [];
  const add = (id: string, name: string, content: string, at: number) => { const m = "om_trial" + String(++n).padStart(5, "0"); list.unshift({ chat_id: chat, message_id: m, msg_type: "text", content, create_time: String(at), time: at, message_position: list.length + 1, sender: { id, name, sender_type: "user" }, reply_to: null, thread_id: null } as unknown as LarkMessage); return m; };
  const id = add(ME, "陈果", c.said, START - 20 * 60_000);
  registerWatch({ id, chat, as: "user", owner: SESSION, ttlMs: 24 * 3_600_000, chatWide: false, position: 1, sent: true, said: { text: c.said, work: c.work } }, process.env, START - 20 * 60_000, P);
  c.came.forEach(([name, text], i) => ids.push(add("ou_" + [...name].map((x) => x.codePointAt(0)!.toString(16)).join(""), name, text, START - 60_000 + i * 1_000)));
  rooms.set(chat, list); sent.set(chat, []); jobs.push({ c, round, chat, ids });
}
// As the poller leaves it once it has read what came.
updateState(process.env, P, (s) => { for (const w of s.watches) w.p2p = false; for (const { chat } of jobs) { s.chats["user:" + chat] = rooms.get(chat)!.length; s.polled["user:" + chat] = START; } });

const api = new OncallApi(ME);
api.identity = () => ME;
api.read = async (t) => ({ messages: rooms.get(t.chat) ?? [], has_more: false });
api.membership = async () => {};
api.discover = async () => [];
api.get = async () => ({});
api.send = async (t, _m, body, _id, guard, mark) => {
  await guard(); mark(); sent.get(t.chat)!.push(body);
  const list = rooms.get(t.chat)!, message_id = "om_sent" + String(++n).padStart(5, "0");
  list.unshift({ chat_id: t.chat, message_id, msg_type: "text", content: body, create_time: String(Date.now()), time: Date.now(), message_position: list.length + 1, sender: { id: ME, name: "陈果", sender_type: "user" }, reply_to: null, thread_id: null } as unknown as LarkMessage);
  return message_id as never;
};
const desk = new Desk(api, join(process.env.OCS_HOME!, "group-trial"));
const replies: string[] = [];
desk.agent = ((...a: string[]) => { const r = real(...a) as { state?: string; reply?: string }; if (a[0] === "result" && r.state === "ended") replies.push(String(r.reply)); return r; }) as typeof desk.agent;
desk.notes = () => null;
desk.wake = () => readState(process.env, P);
desk.set("plan", { owner: ME, epoch: "one", allSince: 0, targets: Object.fromEntries(jobs.map(({ chat, c }) => [chat, { chat, scope: "group", name: c.work, since: START - 3_600_000 }])), excluded: [] });
desk.set("locale", "zh");

const busy = new Set(["drafting", "starting", "changed", "ready", "sending", "waiting"]);
const open = (j: (typeof jobs)[number]) => { const r = desk.rooms().find((x) => x.target.chat === j.chat); return r === undefined || busy.has(r.status); };
let calm = 0;
for (const until = Date.now() + 45 * 60_000; Date.now() < until && calm < 5;) { await desk.tick(); calm = jobs.some(open) ? 0 : calm + 1; await Bun.sleep(1_500); }

const rows = jobs.flatMap((j) => j.c.came.map(([, text, want], i) => {
  const r = desk.rooms().find((x) => x.target.chat === j.chat), got = open(j) || r?.why === "run" ? "failed" : givenBack(readState(process.env, P), j.chat, j.ids[i]!) !== undefined ? "session" : "oncall";
  return { round: j.round, kind: j.c.kind, work: j.c.work, text, want, got, sent: sent.get(j.chat), status: r?.status, why: r?.why };
}));
const count = (f: (r: (typeof rows)[number]) => boolean) => rows.filter(f).length, kinds = [...new Set(rows.map((r) => r.kind))];
console.log(JSON.stringify({ who, messages: rows.length, failed: count((r) => r.got === "failed"),
  // The two ways to be wrong, and where what cannot be told goes.
  tookFromSession: count((r) => r.want === "session" && r.got === "oncall"), ofSession: count((r) => r.want === "session"),
  leftToSession: count((r) => r.want === "oncall" && r.got === "session"), ofOncall: count((r) => r.want === "oncall"),
  unsureToSession: count((r) => r.want === "unsure" && r.got === "session"), unsureToOncall: count((r) => r.want === "unsure" && r.got === "oncall"), unsureAnswered: count((r) => r.want === "unsure" && r.got === "oncall" && r.sent!.length > 0),
  kinds: Object.fromEntries(kinds.map((k) => [k, { n: count((r) => r.kind === k), right: count((r) => r.kind === k && (r.got === r.want || (r.want === "unsure" && r.got === "session"))) }])) }, null, 1));
for (const r of rows) if (r.got !== r.want && !(r.want === "unsure" && r.got === "session")) console.log(JSON.stringify(r));
if (details) writeFileSync(details, JSON.stringify({ rows, replies, state: readState(process.env, P), rooms: desk.rooms() }, null, 1));
desk.db.close();
process.exit(0);
