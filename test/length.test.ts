// Without the AI mark a session keeps to the length that is usual in the chat (#481). All names and texts are made up.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setMark } from "../src/mark.ts";
import { tooLong, usualTexts } from "../src/platforms/length.ts";
import { overLong } from "../src/platforms/lark/cli.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { say } from "../src/platforms/lark/oncall-session.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { recordSent } from "../src/platforms/lark/sent-log.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const kept = { OCS_HOME: process.env.OCS_HOME, HOME: process.env.HOME }, NOW = Date.UTC(2026, 11, 31), LONG = "导出按钮挪到了文件菜单里".repeat(8), SHORT = ["在", "好的", "看到了", "哪个版本", "谢谢"];
beforeEach(() => {
  process.env.OCS_HOME = tempDir("length-ocs-"); process.env.HOME = tempDir("length-home-");
  mkdirSync(join(process.env.HOME, ".config", "stop-slop-zh"), { recursive: true });
  writeFileSync(join(process.env.HOME, ".config", "stop-slop-zh", "chat-style.md"), "少打字。句尾不加句号。");
  setMark("all", [], false);
});
afterEach(() => { for (const [k, v] of Object.entries(kept)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
const check = (text: string, more: { own?: string[]; others?: string[]; chat?: string; at?: number } = {}) => tooLong({ env: process.env, app: "slack", chat: more.chat ?? "C1", text, lang: "zh", own: more.own ?? [], others: more.others ?? SHORT }, more.at ?? NOW);

test("it comes back with the user's way of writing beside it, once for each message", () => {
  const no = check(LONG)!;
  expect(no).toContain("这条 96 字");
  expect(no).toContain("少打字。句尾不加句号。"); // the session may have lost it in a compaction
  expect(check(LONG + "了", { at: NOW + 60_000 })).toBeUndefined(); // written anew, still long
  expect(check(LONG + "吗", { at: NOW + 120_000 })).toContain("没发出去"); // the next one
  expect(check(LONG, { chat: "C2" })).toContain("没发出去"); // each chat by itself
  expect(check(LONG, { chat: "C2", at: NOW + 11 * 60_000 })).toContain("没发出去"); // too late to be the same matter
});

test("what the user types here counts before what the others write; what sessions sent is not theirs", () => {
  expect(check(LONG, { own: SHORT.map(() => "字".repeat(80)) })).toBeUndefined();
  expect(check(LONG, { own: SHORT, others: SHORT.map(() => "字".repeat(80)) })).toContain("没发出去");
  recordSent(process.env, { ids: ["msg-0001"] }, NOW);
  const m = (id: string, who: string, content: string, more = {}) => ({ message_id: id, content, msg_type: "text", sender: { id: who }, time: NOW, ...more });
  expect(usualTexts([m("msg-0001", "me", "from a session"), m("msg-0002", "me", "[AI 代发] 在"), m("msg-0003", "me", "typed"), m("msg-0004", "me", "on-call"), m("msg-0005", "lin", "hi"), m("msg-0006", "lin", "gone", { deleted: true }), m("msg-0007", "lin", "{}", { msg_type: "image" })], ["me"], process.env, (id) => id === "msg-0004"))
    .toEqual({ own: ["typed"], others: ["hi"] });
});

test("oncall say: the session shortens it, unless the user agreed to exactly this", async () => {
  const api = new OncallApi("ou_me"), sent: string[] = [];
  api.identity = () => "ou_me";
  api.get = async (...a) => { sent.push(a[a.indexOf("--text") + 1]!); return {}; };
  api.read = async () => ({ messages: SHORT.map((content, i) => ({ chat_id: "oc_lin", message_id: "om_" + i, content, msg_type: "text", sender: { id: "ou_lin", sender_type: "user" } })), has_more: false }) as never;
  const desk = new Desk(api, tempDir("length-desk-"));
  desk.set("plan", { owner: "ou_me", epoch: "one", allSince: 0, targets: { oc_lin: { chat: "oc_lin", scope: "person", peer: "ou_lin", name: "小林", since: 1 } }, excluded: [] });
  desk.set("locale", "zh"); desk.set("session:oc_lin", "block:1");
  await expect(say(desk, "oc_lin", LONG)).rejects.toThrow("没发出去：这条 96 字");
  await say(desk, "oc_lin", "在文件菜单里");
  await say(desk, "oc_lin", LONG + "。", true);
  setMark("people", ["ou_lin"], true);
  await say(desk, "oc_lin", LONG + "！");
  expect(sent.map((x) => x.replace(/^\[AI 代发\] /, ""))).toEqual(["在文件菜单里", LONG + "。", LONG + "！"]);
  desk.db.close();
});

test("lark send: a chat and a person are looked up, and nothing is sent by the check", async () => {
  const calls: string[] = [], run = async (a: readonly string[]) => {
    calls.push(a.join(" "));
    const data = a.includes("+chat-messages-list") ? { messages: SHORT.map((content, i) => ({ chat_id: "oc_lin", message_id: "om_" + i, content, msg_type: "text", sender: { id: "ou_lin", sender_type: "user" } })) } : { user: { open_id: "ou_me" } };
    return { code: 0, stdout: JSON.stringify({ ok: true, identity: "user", identities: { user: { openId: "ou_me" } }, data }), stderr: "" };
  };
  const go = (...args: string[]) => overLong(LONG, args, undefined, run as never, process.env, "zh");
  expect(await go("--user-id", "ou_lin")).toContain("没发出去：这条 96 字");
  expect(await go("--chat-id", "oc_lin")).toBeUndefined(); // the same chat, written anew
  expect(await overLong(LONG + "吗", ["--chat-id", "oc_lin"], undefined, run as never, process.env, "zh")).toContain("没发出去");
  setMark("people", ["ou_lin"], true);
  expect(await go("--user-id", "ou_lin")).toBeUndefined();
  expect(calls.some((c) => c.includes("--user-id ou_lin"))).toBeTrue();
  expect(calls.some((c) => c.includes("messages-send"))).toBeFalse();
});
