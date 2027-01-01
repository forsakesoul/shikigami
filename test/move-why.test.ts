// Why a chat could not go to another session, from the command that says so to the words in the app. All invented.
import { afterEach, expect, spyOn, test } from "bun:test";
import { moveHost, stopped, type MoveDeps, type Stopped } from "../src/platforms/move.ts";
import { holder, readState } from "../src/wake.ts";
import { TELEGRAM_CHAT } from "../src/platforms/telegram/chat.ts";
import type { CliRun } from "../src/platforms/types.ts";
import { MARK, takeCommand, TELLS, type TakeDeps } from "../src/platforms/take.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();
const before = process.env.SHIKIGAMI_HOME, A = "claude-aaaa0001";
afterEach(() => { if (before === undefined) delete process.env.SHIKIGAMI_HOME; else process.env.SHIKIGAMI_HOME = before; });

/** What the command writes where it fails, as the app's service hears it. */
async function fails(o: { rows?: object[]; broken?: boolean; live?: Map<string, string> | null; code?: number | null; told?: boolean }): Promise<{ thrown: string; heard: Stopped }> {
  const env = { ...process.env, SHIKIGAMI_HOME: tempDir("why-"), ...(o.told === false ? {} : { [TELLS]: "1" }) }, err: string[] = [], spy = spyOn(console, "error").mockImplementation((x) => { err.push(String(x)); });
  process.env.SHIKIGAMI_HOME = env.SHIKIGAMI_HOME;
  const run: CliRun = async (a) => a[0] === "info" ? { code: 0, stderr: "", stdout: JSON.stringify({ kind: "user" }) } : o.broken ? { code: 1, stderr: "connection lost", stdout: "" } : { code: 0, stderr: "", stdout: JSON.stringify({ messages: o.rows ?? [], more: false }) };
  const d: TakeDeps = { env, P: TELEGRAM_CHAT, lang: "en", run, deliver: async () => o.code ?? null, me: [], self: async () => ["700000009"], live: async () => (o.live === undefined ? new Map([[A, A]]) : o.live), find: async () => undefined, say: () => {} };
  let thrown = "";
  try { await takeCommand(d, "handoff", ["700000001"], { all: false, to: A }); } catch (e) { thrown = (e as Error).message; } finally { spy.mockRestore(); }
  return { thrown, heard: stopped(err.join("\n") + "\nshikigami telegram: " + thrown + "\n") };
}
const hi = [{ id: 42, date: Math.floor(Date.now() / 1000) - 30, text: "hi", out: false, sender: { id: "700000001", name: "Kim" }, reply_to: null, service: false }];

test("each reason comes through by its name", async () => {
  expect((await fails({})).heard.why).toBe("empty");
  expect((await fails({ rows: hi, live: null })).heard.why).toBe("roster");
  expect((await fails({ rows: hi, live: new Map() })).heard.why).toBe("gone");
  expect((await fails({ rows: hi })).heard.why).toBe("undone");
  const lost = await fails({ broken: true });
  expect(lost.heard.why).toBe("unread"); expect(lost.heard.detail).not.toBe("");
});
test("a session that runs it itself reads only the sentence", async () => {
  const x = await fails({ told: false });
  expect(x.thrown).toContain("no message in that chat from the last seven days");
  expect(x.heard.why).toBeUndefined();
});
test("without a mark its last words count, not where in the program it was", () => {
  expect(stopped("shikigami wechat: the WeChat part is not installed.\n    at run (/x/y.ts:1:2)\n")).toEqual({ detail: "the WeChat part is not installed" });
  // The line for sessions that stands below every failure.
  expect(stopped("Error: cannot find wechat-use\nAn error or a detour? shikigami report '<what happened>'. Only what you met yourself.\n")).toEqual({ detail: "cannot find wechat-use" });
  expect(stopped("")).toEqual({});
  expect(stopped(MARK + "{oops")).toEqual({});
});
test("the user reads the reason and what to do next, in each language", async () => {
  const say = async (lang: MoveDeps["lang"], got: Stopped, live: Map<string, string> | null = new Map([[A, A]])) => {
    const env = { ...process.env, SHIKIGAMI_HOME: tempDir("why-") };
    return moveHost("wechat", "wxid_kim", A, { env, lang, live: async () => live, deliver: async () => 0, self: async () => got }).then(() => "", (e: Error) => e.message);
  };
  for (const [lang, action] of [["zh", "再试一次交接"], ["en", "retry the handoff"], ["ja", "もう一度引き継ぎ"], ["es", "vuelve a intentar el traspaso"]] as const) {
    expect(await say(lang, { why: "empty" })).toContain(action);
  }
  expect(await say("zh", { why: "unread", detail: "not signed in" })).toMatch(/读不到这个聊天：not signed in。到「设置 > 连接」看看微信/);
  expect(await say("zh", {}, null)).toContain("ocs");
  expect(await say("zh", { detail: "disk full" })).toBe("没换成：disk full。没有改动。");
  for (const l of ["en", "zh", "ja", "es"] as const) {
    const all = await Promise.all([{ why: "empty" }, { why: "unread" }, { why: "roster" }, { why: "gone" }, { why: "undone" }, {}].map((x) => say(l, x as Stopped)));
    expect(new Set(all).size).toBe(6); expect(all).not.toContain("");
  }
});

import { WECHAT_CHAT } from "../src/platforms/wechat/chat.ts";
test("WeChat handoff waits for visible history, then a retry delivers exactly once", async () => {
  const env = { ...process.env, SHIKIGAMI_HOME: tempDir("wechat-empty-"), OCS_HOME: tempDir("wechat-ocs-"), [TELLS]: "1" };
  process.env.SHIKIGAMI_HOME = env.SHIKIGAMI_HOME;
  const live = async () => new Map([[A, A]]), chat = "wxid_example";
  const since: number[] = [], deliveries: string[] = [];
  let history: object = { rows: [] };
  const run: CliRun = async args => {
    if (args[0] === "history") since.push(Number(args[args.indexOf("--since") + 1]));
    return { code: 0, stderr: "", stdout: JSON.stringify(args[0] === "accounts" ? { accounts: [] } : history) };
  };
  const d: TakeDeps = { env, P: WECHAT_CHAT, lang: "zh", run, live, deliver: async owner => { deliveries.push(owner); return 0; },
    me: [], self: async () => ["wxid_owner"], find: async () => undefined, say: () => {} };
  const move = () => moveHost("wechat", chat, A, { env, lang: "zh", live, deliver: d.deliver, self: async args => {
    expect(args).toEqual(["wechat", "handoff", chat, "--to", A]);
    const log: string[] = [], spy = spyOn(console, "error").mockImplementation(x => { log.push(String(x)); });
    try { await takeCommand(d, args[1]!, [args[2]!], { all: false, to: args[4]! }); return true; }
    catch { return stopped(log.join("\n")); }
    finally { spy.mockRestore(); }
  } });
  await expect(move()).rejects.toThrow(/最近七天没有消息.*没同步.*新消息.*再试一次交接/);
  expect(since).toHaveLength(2);
  expect(Math.abs(since[1]! - (Date.now() / 1000 - 7 * 86400))).toBeLessThan(5);
  for (const bad of [
    {}, { rows: [{ server_id: "invalid" }] },
    { rows: [], meta: { status: "possibly_stale_unavailable_shards" } },
    { rows: [], meta: { unavailable_shards: [1] } },
  ]) {
    history = bad;
    await expect(move()).rejects.toThrow("读不到这个聊天");
  }
  expect(deliveries).toEqual([]);
  expect(holder(readState(env, WECHAT_CHAT), chat)).toBeUndefined();
  history = { rows: [{ server_id_str: "12345", create_time: Math.floor(Date.now() / 1000), sender_wxid: chat, display_text: "hello" }] };
  await move();
  expect(deliveries).toEqual([A]);
  expect(holder(readState(env, WECHAT_CHAT), chat)?.owner).toBe(A);
});

test("a successful empty history can have a partial-data warning on stderr", async () => {
  const { history } = await import("../src/platforms/wechat/chat.ts");
  const read = (stderr: string) => history(async () => ({code:0,stdout:"[]",stderr}), "wxid_example", 0);
  expect((await read('[history] meta: {"unavailable_shards":[1]}')).ok).toBe(false);
  expect((await read('[history] meta: {"status":"possibly_stale"}')).ok).toBe(false);
  expect((await read('[history] meta: {"unavailable_shards":[]}')).ok).toBe(true);
});
