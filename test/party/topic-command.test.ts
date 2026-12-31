// #583: the whole `shikigami lark topic` command, with stand-ins for lark-cli, ocs and stop-slop. Made-up names.
import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { cmdLark } from "../../src/platforms/lark/cli.ts";
import { joinParty } from "../../src/platforms/lark/party/party.ts";
import { publish } from "../../src/platforms/lark/routing.ts";
import { wechatWake } from "../../src/platforms/wechat/cli.ts";
import { isMarked, setChatMark } from "../../src/platforms/lark/mark.ts";
import { topicsOn } from "../../src/things.ts";
import { codeStamp, wakeCommand } from "../../src/wake-cli.ts";
import { pollerPath, readState } from "../../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "../tmp";
autoCleanupTempDirs();

const ME = "ou_me000001", OWEN = "ou_owen00001", CHAT = "oc_group00001", BOSS = "claude-aaaa0001", LAMP = "claude-bbbb0002", BUS = "claude-cccc0003";
const KEYS = ["OCS_HOME", "SHIKIGAMI_HOME", "PATH", "OCS_LARK_SERVICE"], old = { ...process.env };
let dir = "", env: NodeJS.ProcessEnv = {};
const script = (name: string, lines: string[]) => { const path = join(dir, name); writeFileSync(path, "#!/bin/sh\n" + lines.join("\n") + "\n"); chmodSync(path, 0o755); return path; };
const read = (name: string) => { try { return readFileSync(join(dir, name), "utf8"); } catch { return ""; } };
/** Who runs the commands from here on; empty: the user. */
const as = (me: string) => script("ocs", ['case "$1" in', "  whoami) " + (me ? "echo '" + JSON.stringify({ id: me, name: me }) + "'" : "exit 1") + " ;;", "  who) echo '" + JSON.stringify({ entries: [BOSS, LAMP, BUS].map((id) => ({ kind: "claude", id, target: id, status: "idle" })) }) + "' ;;",
  "  dm) echo \"$@\" >> '" + dir + "/told'; echo '{\"v\":1,\"wake\":\"accepted\"}' ;;", "esac"]);
beforeEach(() => {
  dir = tempDir("topic-command-");
  const ok = (data: object) => JSON.stringify({ ok: true, data }), m = (id: string, more: object) => ({ message_id: id, chat_id: CHAT, sender: { id: OWEN, sender_type: "user" }, content: "x", msg_type: "text", ...more });
  const cli = script("lark-cli", ["echo \"$*\" >> '" + dir + "/args'", 'case "$1 $2" in',
    "  'auth status') echo '" + JSON.stringify({ appId: "cli_app0001", identities: { user: { openId: ME } } }) + "' ;;",
    "  'im chats') echo '" + ok({ chat_mode: "group", name: "Shop" }) + "' ;;",
    "  'im +messages-mget') echo '" + ok({ messages: [m("om_inlamp01", { thread_id: "omt_1", thread_message_position: "1" }), m("om_sent0001", { thread_id: "omt_1", sender: { id: ME, sender_type: "user" } }), m("om_else0001", {})] }) + "' ;;",
    "  'im chat.members') echo '" + ok({ items: [{ member_id: ME, name: "me" }, { member_id: OWEN, name: "Owen" }] }) + "' ;;",
    "  'im +messages-send'|'im +messages-reply') echo '" + ok({ message_id: "om_sent0001" }) + "' ;;", "  *) echo '" + ok({ messages: [] }) + "' ;;", "esac"]);
  const slop = script("slop", ["cat >/dev/null", "echo '" + JSON.stringify({ meta: { mode: "chat" }, items: [{ id: "IM3", level: "B", name: "n", advice: "a", flagged: false }] }) + "'"]);
  env = { HOME: dir, SHIKIGAMI_HOME: join(dir, "shikigami"), OCS_HOME: join(dir, "home"), OCS_LARK_CLI: cli, OCS_STOP_SLOP: slop, PATH: dir + ":/usr/bin:/bin", OCS_LARK_SERVICE: "off" };
  for (const k of KEYS) process.env[k] = env[k];
  // A poller that seems to run, so that none is started. The switch above keeps the login service of this computer out of it.
  mkdirSync(dirname(pollerPath(env)), { recursive: true });
  writeFileSync(pollerPath(env), JSON.stringify({ pid: process.pid, interval: 5, started: Date.now(), lastPoll: Date.now(), code: codeStamp() }));
  joinParty({ chat: CHAT, owner: BOSS, cursor: 0, tenant: null, title: "Shop" }, env);
  as(BOSS);
});
afterEach(() => { process.exitCode = 0; for (const k of KEYS) if (old[k] === undefined) delete process.env[k]; else process.env[k] = old[k]; });
async function lark(positional: string[], flags: Record<string, string | true> = {}): Promise<{ out: string; code: number }> {
  const out: string[] = [], keep = (...x: unknown[]) => { out.push(x.join(" ")); }, spies = [spyOn(console, "log").mockImplementation(keep), spyOn(console, "error").mockImplementation(keep)];
  process.exitCode = 0;
  try { await cmdLark({ positional, flags: new Map(Object.entries(flags)) }, "en", env); } catch (e) { out.push("ERROR " + (e as Error).message); process.exitCode = 1; } finally { for (const s of spies) s.mockRestore(); }
  const code = Number(process.exitCode); process.exitCode = 0;
  return { out: out.join("\n"), code };
}
const posts = () => read("args").split("\n").filter((x) => /\+messages-(send|reply)/.test(x));

test("open posts the first message, gives the topic to the session, and only that one writes in it", async () => {
  const got = await lark(["topic", "open", CHAT, "The lamp page is slow"], { to: LAMP, title: "Lamp page" });
  expect(got.out).toContain('"Lamp page" (om_sent0001) is with ' + LAMP);
  expect(posts()).toHaveLength(1);
  expect(topicsOn(readState(env)).map((t) => [t.owner, t.title, t.topic.root, t.topic.by])).toEqual([[LAMP, "Lamp page", "om_sent0001", BOSS]]);
  expect(read("told")).toContain("yours now");
  // Another session, by the group's command and by the plain one, and also one that wants to listen there.
  as(BUS);
  for (const call of [["party", "send", CHAT, "me too"], ["reply", "--message-id", "om_inlamp01", "--text", "me too"], ["watch", "om_inlamp01"]]) {
    const no = await lark(call, call[0] === "party" ? { "reply-to": "om_inlamp01" } : {});
    expect([call[0], no.code]).toEqual([call[0], 4]);
    expect(no.out).toContain("is with " + LAMP);
  }
  expect(posts()).toHaveLength(1);
  expect((await lark(["party", "send", CHAT, "about something else"], { "reply-to": "om_else0001" })).code).toBe(0);
  as(LAMP);
  expect((await lark(["party", "send", CHAT, "I am on it"], { "reply-to": "om_inlamp01" })).code).toBe(0);
  expect(posts().at(-1)).toContain("--reply-in-thread");
  expect((await lark(["topic", "stuck", "om_inlamp01", "no access"])).out).toContain(BOSS + " knows");
  expect(read("told")).toContain("> no access");
  expect((await lark(["topic", "done", "om_sent0001"])).code).toBe(0);
  expect(topicsOn(readState(env))).toEqual([]);
});

test("the first message is a real one: paused, or for the user to see first, nothing goes out and no topic begins; the mark is on it", async () => {
  publish(env, { owner: ME, epoch: "a", allSince: 1, targets: {}, excluded: [CHAT] } as never);
  expect((await lark(["topic", "open", CHAT, "hello there"], { to: LAMP })).out).toContain("paused");
  expect(posts()).toEqual([]);
  expect(topicsOn(readState(env))).toEqual([]);
  publish(env, { owner: ME, epoch: "b", allSince: 1, targets: {}, excluded: [] } as never);
  setChatMark(CHAT, true, env);
  expect(isMarked({ chat: CHAT }, env)).toBe(true);
  const plain = "hello there";
  await lark(["topic", "open", CHAT, plain], { to: LAMP });
  expect(posts()[0]).toContain(plain);
  expect(posts()[0]).not.toContain('{"text":"' + plain + '"}'); // something says that an AI wrote it
});

test("a session that does not run is refused before anything is posted; the wrong form shows how it is written", async () => {
  expect((await lark(["topic", "open", CHAT, "hi"], { to: "claude-eeee0005" })).out).toContain("not a session running");
  expect(posts()).toEqual([]);
  for (const [call, flags] of [[["topic"], {}], [["topic", "open", CHAT], { to: LAMP }], [["topic", "open", CHAT, "hi"], {}], [["topic", "stuck", "om_inlamp01"], {}]] as [string[], Record<string, string>][]) expect((await lark(call, flags)).out).toContain("topic open <oc_chat>");
});

test("an app whose topics cannot be given away says so", async () => {
  await expect(wakeCommand(wechatWake("en"), { positional: ["topic", "open", "x"], flags: new Map() }, env)).rejects.toThrow("not supported here");
});
