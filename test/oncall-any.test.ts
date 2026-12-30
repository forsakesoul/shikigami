// `shikigami oncall …` for somebody without Lark: it goes to the app that is connected, pauses and goes on everywhere, and
// a request is answered in the user's own terminal and nowhere else.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { ask, openAsks } from "../src/platforms/lark/oncall-ask.ts";
import { intent } from "../src/platforms/lark/oncall-policy.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { answer, connectHelp, elsewhere, switchCommand, switchOf, typedAnswer } from "../src/platforms/oncall-any.ts";
import { CHAT_APPS, type ChatApp } from "../src/i18n.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const before = process.env.OCS_HOME, NOW = Date.now();
let main: Desk, slack: Desk, ding: Desk, ran: [string, string[]][];
const deskOf = (app: ChatApp, owner: string, knows: string[] = []) => {
  const api = new OncallApi(owner);
  api.identity = () => { if (owner === "") throw Error("not signed in"); return owner; };
  api.get = async () => { throw Error("offline"); };
  api.resolve = async (scope, name) => { if (!knows.includes(name)) throw Error("nobody"); return { scope, name, chat: "c-" + name, peer: "p-" + name, since: 1 }; };
  const d = new Desk(api, tempDir("any-"));
  d.app = app;
  d.exec = async () => "";
  return d;
};
const plan = (d: Desk, owner: string, covers = true) => d.set("plan", { owner, epoch: "e", allSince: 0, targets: covers ? { c1: { scope: "person", name: "Owen", chat: "c1", peer: "p1", since: 1 } } : {}, excluded: [] });
const run = async (app: string, args: string[]) => { ran.push([app, args]); };
beforeEach(() => {
  process.env.OCS_HOME = tempDir("any-ocs-");
  ran = [];
  main = deskOf("lark", ""); slack = deskOf("slack", "T01:U01", ["Owen", "Ann"]); ding = deskOf("dingtalk", "ding1:u1", ["Bob", "Ann"]);
  main.others.push(slack, ding);
  main.prepare();
});
afterEach(() => { for (const d of [main, slack, ding]) d.db.close(); if (before === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before; });

test("with one app connected, a command goes there", async () => {
  main.others.splice(1); plan(slack, "T01:U01");
  await elsewhere(main, ["followup", "list"], "en", undefined, undefined, run);
  expect(ran).toEqual([["slack", ["followup", "list"]]]);
});
test("with several, a name decides, and otherwise the commands to choose from are shown", async () => {
  plan(slack, "T01:U01"); plan(ding, "ding1:u1");
  await elsewhere(main, ["cover", "Bob"], "en", undefined, intent("cover Bob"), run);
  expect(ran).toEqual([["dingtalk", ["cover", "Bob"]]]);
  await expect(elsewhere(main, ["cover", "Ann"], "en", undefined, intent("cover Ann"), run)).rejects.toThrow(/More than one[^]*slack oncall cover Ann[^]*dingtalk oncall cover Ann/);
  await expect(elsewhere(main, ["away"], "en", undefined, undefined, run)).rejects.toThrow("shikigami slack oncall away");
  expect(ran).toHaveLength(1);
});
test("one of two accounts in the same app is named", async () => {
  const home = deskOf("wechat", "wxid_a", ["Owen"]), work = deskOf("wechat", "wxid_b", ["Bob"]);
  home.label = "home"; work.label = "work"; work.acct = "wxid_b";
  main.others.splice(0, 2, home, work); plan(home, "wxid_a"); plan(work, "wxid_b");
  await elsewhere(main, ["cover", "Bob"], "en", undefined, intent("cover Bob"), run);
  expect(ran).toEqual([["wechat", ["cover", "Bob", "--account", "work"]]]);
  await expect(elsewhere(main, ["away"], "en", undefined, undefined, run)).rejects.toThrow("wechat oncall away --account home");
  expect((await switchCommand(main, "pause", "en", {}, NOW)).text).toBe("Paused: WeChat (home), WeChat (work)");
  home.db.close(); work.db.close();
});
test("with none, every app's way is named, not Lark's alone", async () => {
  main.others.length = 0;
  await expect(elsewhere(main, ["away"], "en", undefined, undefined, run)).rejects.toThrow("shikigami slack connect");
  for (const l of ["en", "zh", "ja", "es"] as const) expect(connectHelp(l, "linux").split("\n")).toHaveLength(CHAT_APPS.length); // WeChat does not run there
  expect(connectHelp("en", "darwin").split("\n")).toHaveLength(CHAT_APPS.length + 1);
});

test("pause and resume are understood in four languages and nothing else is taken for them", () => {
  expect(["pause", "暂停", "全部暂停", "一時停止", "pausar"].map(switchOf)).toEqual(Array(5).fill("pause"));
  expect(["resume", "恢复", "继续值班", "再開", "reanudar"].map(switchOf)).toEqual(Array(5).fill("resume"));
  expect(["暂停接管 小林", "pause Owen", "status", ""].map(switchOf)).toEqual(Array(4).fill(undefined));
});
test("pausing stops every app that answers, twice does no harm, and going on needs the user's word", async () => {
  plan(slack, "T01:U01"); plan(ding, "ding1:u1", false);
  expect(await switchCommand(main, "pause", "en", { session: "claude-aaaa0001" }, NOW)).toEqual({ text: "Paused: Slack", ok: true });
  expect([!!slack.get("paused"), !!ding.get("paused")]).toEqual([true, false]);
  expect((await switchCommand(main, "pause", "en", {}, NOW)).text).toBe("Everything is paused already");
  for (const typed of [undefined, NOW - 31 * 60_000, NOW + 60_000]) await expect(switchCommand(main, "resume", "en", { session: "claude-aaaa0001", typed }, NOW)).rejects.toThrow("only the user");
  expect(!!slack.get("paused")).toBeTrue();
  expect((await switchCommand(main, "resume", "en", { session: "claude-aaaa0001", typed: NOW - 60_000 }, NOW)).ok).toBeTrue();
  expect(slack.status().coverage.mode).not.toBe("standby");
});

const terminal = (typed: (string | null)[], person = true) => { const said: string[] = []; return { said, io: { person, running: true, ask: () => typed.shift() ?? null, say: (x: string) => { said.push(x); } } }; };
test("requests are shown whole and answered one after the other", async () => {
  const a = await ask(main, "claude-aaaa0001", "Restart the test server\u{1b}[2J", NOW), b = await ask(main, "claude-bbbb0002", "Change the port", NOW + 1), c = await ask(main, "claude-cccc0003", "Pick a name", NOW + 2);
  const t = terminal(["y", "", "call it otter"]);
  answer(main, [], "en", t.io, () => NOW + 5);
  expect(openAsks(main).map((x) => x.id)).toEqual([b.id]);
  expect(main.get<{ state: string }>("ask:" + a.id)!.state).toBe("yes");
  expect(main.get<{ words: string }>("ask:" + c.id)!.words).toBe("call it otter");
  expect(t.said.join("\n")).toContain("Restart the test server[2J"); // it cannot clear the screen
  expect(t.said.at(-1)).toBe("1 still open");
  expect(() => answer(main, [a.id], "en", terminal(["y"]).io)).toThrow("Already answered");
});
test("a session cannot answer for the user, and a phone is not let in here", async () => {
  const a = await ask(main, "claude-aaaa0001", "Restart the test server", NOW);
  expect(() => answer(main, [a.id], "en", terminal(["y"], false).io)).toThrow("own terminal");
  expect(openAsks(main)).toHaveLength(1);
  main.set("ask:" + a.id, null);
  main.set("ask:ph000001", { id: "ph000001", owner: "phone", text: "x", at: NOW, state: "open", phone: { name: "Phone", code: "123456" } });
  const t = terminal(["y"]);
  answer(main, [], "en", t.io);
  expect(t.said).toEqual(["Nothing waits for your answer."]);
});
test("what counts as yes and no", () => {
  expect([typedAnswer("Y"), typedAnswer("n"), typedAnswer(" ")]).toEqual([{ state: "yes" }, { state: "no" }, undefined]);
  expect(typedAnswer("yes, but only after six")).toEqual({ state: "words", said: "yes, but only after six" });
});
