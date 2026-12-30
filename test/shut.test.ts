// A chat that the user switched off is shut for every AI, whatever the command says, until the user opens it. Made-up people; no real account.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CHAT_APPS, LOCALES, type ChatApp } from "../src/i18n.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { perform } from "../src/platforms/lark/oncall-controls.ts";
import type { Plan, Target } from "../src/platforms/lark/oncall-policy.ts";
import { screen } from "../src/platforms/lark/oncall-screen.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { joinParty } from "../src/platforms/lark/party/party.ts";
import { WechatApi, WechatDesk } from "../src/platforms/oncall-wechat.ts";
import { shutIn, shutWhy } from "../src/platforms/shut.ts";
import { CHATS, closedSessions } from "../src/platforms/side-faults.ts";
import { take, type TakeDeps } from "../src/platforms/take.ts";
import { readState, registerWatch } from "../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const ME = "ou_me000001", KIM = "ou_kim00001", CHAT = "oc_direct001", GROUP = "oc_group0001", S = "claude-aaaa0001", TWO = "claude-bbbb0002";
const kim: Target = { chat: CHAT, scope: "person", peer: KIM, name: "Kim", since: 0 }, team: Target = { chat: GROUP, scope: "group", name: "Login QA", since: 0 };
const plan: Plan = { owner: ME, epoch: "one", allSince: 0, targets: { [CHAT]: kim }, excluded: [] };
const kept = { SHIKIGAMI_HOME: process.env.SHIKIGAMI_HOME, OCS_HOME: process.env.OCS_HOME };
const open: Desk[] = [];
let home: string, told: string[][];
/** The desk of an app, where its commands look for it. */
function desk(app: ChatApp, account = ""): Desk {
  const api = new OncallApi(ME);
  api.identity = () => ME;
  api.resolve = async (scope, name) => { const t = [kim, team].find((x) => x.scope === scope && x.name === name); if (!t) throw Error("Need one exact contact or group name"); return t; };
  const d = new Desk(api, join(home, "oncall", app === "lark" ? "" : account ? app + "~" + account : app));
  d.app = app; d.activeService = true;
  d.set("locale", "en"); d.set("plan", plan);
  d.exec = async (...c) => { told.push(c); return ""; };
  open.push(d);
  return d;
}
beforeEach(() => { home = process.env.SHIKIGAMI_HOME = tempDir("shut-"); process.env.OCS_HOME = tempDir("shut-ocs-"); told = []; });
afterEach(() => { for (const d of open.splice(0)) d.db.close(); for (const [k, v] of Object.entries(kept)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
const why = (app: ChatApp, chat = CHAT) => shutIn(process.env, app, { chat }, "en");

test("every Lark command of a session is refused, whatever it says, and Lark is not written to; opened again, they go on", async () => {
  const bin = tempDir("shut-bin-"), log = join(bin, "log");
  for (const name of ["lark-cli", "ocs"]) { writeFileSync(join(bin, name), "#!/bin/sh\necho " + name + ' "$@" >> ' + log + "\nexit 1\n"); chmodSync(join(bin, name), 0o755); }
  const env = { ...process.env, PATH: bin + ":/usr/bin:/bin", OCS_LARK_CLI: join(bin, "lark-cli"), SHIKIGAMI_NO_UPDATE_CHECK: "1" };
  const cli = async (args: string[]) => { const p = Bun.spawn([process.execPath, join(import.meta.dir, "../src/cli.ts"), "lark", ...args], { env, stdin: "ignore", stdout: "pipe", stderr: "pipe" }); const err = await new Response(p.stderr).text(); return { err, code: await p.exited }; };
  const d = desk("lark");
  joinParty({ chat: GROUP, owner: S, cursor: 0, tenant: null, keep: true, title: "Login QA" }, process.env);
  await perform(d, { do: "hold", target: kim }, undefined);
  await perform(d, { do: "hold", target: team }, undefined);
  const all = [["send", "--to", S, "--", "--chat-id", CHAT, "--text", "x"], ["send", "--to", S, "--anyway", "--", "--chat-id", CHAT, "--text", "x"], ["send", "--to", S, "--", "--user-id", KIM, "--text", "x"],
    ["handoff", CHAT, "--to", TWO], ["cover", KIM],
    ["party", "send", GROUP, "--", "x"], ["party", "join", GROUP, "--takeover"], ["party", "resume", GROUP], ["desk", "open", GROUP]];
  const results = await Promise.all(all.map(cli));
  expect(results.map((r, i) => [all[i]!.join(" "), r.code === 0, /switched off “(Kim|Login QA)”/.test(r.err)])).toEqual(all.map((a) => [a.join(" "), false, true]));
  expect(existsSync(log) ? readFileSync(log, "utf8").split("\n").filter((l) => /lark-cli .*(send|reply|create)/.test(l)) : []).toEqual([]);
  await perform(d, { do: "admit", chat: CHAT }, undefined);
  expect((await cli(all[0]!)).err).not.toContain("switched off");
}, 60_000);

test("a session cannot open it, nor pass its own stop off as the user's; the user's own word does both", async () => {
  const d = desk("lark");
  await d.command("take back Kim", "session"); // not covered any more, and not shut
  expect([d.plan().targets, why("lark")]).toEqual([{}, undefined]);
  await d.command("cover Kim", "session");
  await d.command("take back Kim");
  expect(why("lark")).toContain("switched off “Kim”");
  await expect(d.command("cover Kim", "session")).rejects.toThrow("switched off");
  await d.command("take back Kim", "session"); // changes nothing about whose it is
  expect(why("lark")).toBeDefined();
  await d.command("cover Kim");
  expect(why("lark")).toBeUndefined();
});

test("one that nobody touched yet can be shut, and letting AI in again does not cover it", async () => {
  const d = desk("lark");
  d.set("plan", { ...plan, targets: {} });
  await perform(d, { do: "hold", target: kim }, undefined);
  expect(why("lark")).toBeDefined();
  await perform(d, { do: "admit", chat: CHAT }, undefined);
  expect([why("lark"), d.plan().targets, d.plan().excluded]).toEqual([undefined, {}, []]);
});

test("from before: only what a button of the user left behind is shut, the rest stays as it was", () => {
  const d = desk("lark"), t = (chat: string) => ({ chat, name: chat, scope: "group", since: 1 }), asked = (chat: string) => ({ scope: "group", name: chat, chat, since: 1 });
  d.set("plan", { ...plan, targets: {}, excluded: ["oc_button", "oc_asked", "oc_paused", "oc_all", CHAT], exceptions: { oc_button: t("oc_button"), oc_asked: asked("oc_asked"), oc_paused: asked("oc_paused"), oc_all: t("oc_all"), [CHAT]: { scope: "person", name: "Kim", chat: CHAT, peer: KIM, since: 1 } } });
  d.set("held-chats", ["oc_paused"]); d.set("hold:oc_paused", { since: 1, count: 2 });
  d.set("paused", { all: false, targets: {}, groups: [{ chat: "oc_all", name: "oc_all" }] });
  d.set("shut-known", null);
  open.push(new Desk(d.api, join(home, "oncall"))); // as the new version finds it
  expect(d.plan().excluded).toHaveLength(5);
  expect(d.status().shut).toEqual(["oc_button", "oc_paused"]);
  expect(screen(d.status(), "zh", { icon: () => undefined, pane: () => undefined, names: new Map() }).text).toMatch(/你关的，AI 进不来\n  oc_button.*\n(.*\n)*⚪ 没在接管\n/);
  expect([d.get("held-chats"), d.get("hold:oc_paused")]).toEqual([d.get("nothing"), d.get("nothing")]);
});

test("the sessions that were in the chat hear it once, and nobody waits there any more", async () => {
  const d = desk("lark");
  for (const [id, owner] of [["om_1", S], ["om_2", S], ["om_3", TWO]] as const) registerWatch({ id, chat: CHAT, as: "user", owner, ttlMs: 3_600_000, chatWide: false, position: 1 }, process.env);
  await perform(d, { do: "hold", target: kim }, undefined);
  expect(told.map((c) => c.at(-2)).sort()).toEqual([S, TWO]);
  expect(told[0]!.at(-1)).toContain("Send nothing there any more");
  expect(readState(process.env).watches).toEqual([]);
});

test("\"pause everything\" shuts nothing, and ending it opens nothing that is shut", async () => {
  const d = desk("lark");
  joinParty({ chat: GROUP, owner: S, cursor: 0, tenant: null, keep: true, title: "Login QA" }, process.env);
  await perform(d, { do: "pause" }, undefined);
  expect([why("lark"), why("lark", GROUP)]).toEqual([undefined, undefined]);
  await perform(d, { do: "hold", target: kim }, undefined);
  await perform(d, { do: "hold", target: team }, undefined);
  await perform(d, { do: "resume" }, undefined);
  expect([why("lark"), why("lark", GROUP)].every((x) => x !== undefined)).toBeTrue();
  expect(d.plan().targets).toEqual({});
});

for (const app of CHAT_APPS.filter((x) => x !== "lark")) test(app + ": waiting for an answer there and taking the chat are refused, with no Lark set up", async () => {
  const d = desk(app), P = CHATS[app as keyof typeof CHATS];
  const deps = { env: process.env, P, lang: "en", run: async () => { throw Error("The app was called"); }, self: async () => [ME], me: [S], live: async () => new Map([[S, S]]), deliver: async () => 0, find: async () => ({ chat: CHAT, name: "Kim" }), say: () => {} } as unknown as TakeDeps;
  const may = () => closedSessions(app as never, "en", (async () => ({})) as never).shut!(CHAT, process.env);
  expect(may()).toBeUndefined();
  await perform(d, { do: "hold", target: kim }, undefined);
  expect(may()).toContain("switched off “Kim”");
  await expect(take(deps, "Kim")).rejects.toThrow("switched off “Kim”");
});

test("two WeChat accounts: the switch of either holds, and signing in to the other one and back keeps it", async () => {
  desk("wechat");
  const second = desk("wechat", "wxid_two");
  await perform(second, { do: "hold", target: { ...kim, chat: "wxid_two~wxid_kim" } }, undefined);
  expect([why("wechat", "wxid_two~wxid_kim") !== undefined, why("wechat", "wxid_kim")]).toEqual([true, undefined]);
  let me = "wxid_me1";
  const dir = tempDir("shut-wechat-"), api = new WechatApi("wechat-use", (async () => { throw Error("The app was called"); }) as never, (() => { throw Error("The app was called"); }) as never, 1);
  api.identity = () => me;
  const d = new WechatDesk(api, dir);
  open.push(d);
  d.ready();
  d.shut({ chat: "wxid_kim", scope: "person", peer: "wxid_kim", name: "Kim", since: 0 });
  for (me of ["wxid_me2", "wxid_me1"]) { d.ready(); expect([d.plan().owner, d.isShut("wxid_kim")]).toEqual([me, true]); }
});

test("unread is not open, an unclear chat is refused only while something is off, and every language says not to go around it", async () => {
  const d = desk("lark");
  const nowhere = () => shutWhy(process.env, "lark", () => ({}), "en");
  expect(await nowhere()).toBeUndefined();
  d.shut(kim);
  expect(await nowhere()).toContain("not clear which chat");
  expect(shutIn(process.env, "lark", { person: "ou_other0001" }, "en")).toBeUndefined();
  const said = LOCALES.map((l) => shutIn(process.env, "lark", { chat: CHAT }, l)!);
  expect(new Set(said).size).toBe(LOCALES.length);
  for (const x of said) expect(x).toContain("Kim");
  mkdirSync(join(home, "oncall", "slack"), { recursive: true });
  writeFileSync(join(home, "oncall", "slack", "desk.sqlite"), "this is no database, only some text that is long enough");
  expect(why("slack")).toContain("cannot be read");
});
