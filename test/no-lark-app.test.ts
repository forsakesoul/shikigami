// The App for somebody who has never connected Lark: it shows and does what works, and says what needs Lark.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { AppSession, PROTOCOL } from "../src/platforms/lark/oncall-app.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { bar } from "../src/platforms/lark/oncall-bar.ts";
import { ask, openAsks } from "../src/platforms/lark/oncall-ask.ts";
import { isFree } from "../src/platforms/lark/oncall-mandate.ts";
import { noticeOf } from "../src/platforms/lark/notify.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const before = process.env.OCS_HOME, ZHOU = "wxid_zhou1";
let desk: Desk, wechat: Desk, s: AppSession, asked: string[], ran: string[], standing: { app: string; state: string; how?: string }[];
const deskOf = (owner: string) => {
  const api = new OncallApi(owner);
  api.identity = () => { asked.push(owner); return owner; };
  api.get = async () => { asked.push("get"); throw Error("offline"); };
  return new Desk(api, tempDir("no-lark-app-"));
};
beforeEach(() => {
  process.env.OCS_HOME = tempDir("no-lark-app-ocs-");
  asked = []; ran = []; standing = [{ app: "lark", state: "missing" }, { app: "wechat", state: "ready" }];
  desk = deskOf("ou_me");
  wechat = deskOf("wxid_me");
  wechat.app = "wechat";
  desk.others.push(wechat);
  s = new AppSession(desk, { now: Date.now, mayAct: async () => true, run: async (...c) => { ran.push(c.join(" ")); return ""; }, running: () => true, touched: () => {}, tabs: () => ({}), hasRex: () => false, sessions: () => { throw Error("none"); }, apps: async () => standing });
});
afterEach(() => { desk.db.close(); wechat.db.close(); if (before === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before; });
const beat = () => { desk.set("heartbeat", Date.now()); desk.set("lastPoll", Date.now()); };
const cover = () => wechat.set("plan", { owner: "wxid_me", epoch: "e", allSince: 0, targets: { [ZHOU]: { scope: "person", name: "小周", chat: ZHOU, peer: ZHOU, since: 1 } }, excluded: [] });
const send = (m: object) => s.handle(JSON.stringify(m)) as Promise<any>;
const act = (what: string, more: object = {}) => send({ id: 1, do: "act", act: { do: what, ...more } });
const state = () => s.state() as any;

test("not set up is still said as that", () => {
  expect(state()).toEqual({ version: expect.any(String), fault: "setup" });
  expect(bar(desk, true)).toBeNull();
});

test("everything shows without Lark, which is never asked, and is no fault", async () => {
  desk.prepare(); beat(); cover();
  await send({ id: 1, do: "hello", protocol: PROTOCOL, people: true });
  await s.lookAtApps();
  await s.lookAtNames();
  expect(state()).toMatchObject({ fault: "", paused: false, all: false, weChatReady: true, apps: [{ app: "lark", connected: false, state: "missing" }, { app: "wechat", connected: true, state: "ready" }, { app: "dingtalk", connected: false }], chats: [{ id: ZHOU, app: "wechat", state: "covered" }], delegates: [], learning: { on: false } });
  expect(bar(desk, true)).toMatchObject({ state: "on", people: 1 });
  desk.set("heartbeat", 0);
  expect(state().fault).toBe("stopped");
  desk.set("heartbeat", Date.now()); desk.set("lastPoll", 1);
  expect(state().fault).toBe("stopped"); // never the sign-in to Lark
  expect(asked).toEqual([]);
});

test("pausing, going on and the trial are about the app that is connected", async () => {
  desk.prepare(); beat(); cover();
  expect(await act("pause")).toEqual({ id: 1, ok: {} });
  expect(state()).toMatchObject({ paused: true });
  expect(bar(desk, true)).toMatchObject({ state: "paused" });
  expect(await act("resume")).toEqual({ id: 1, ok: {} });
  expect(state()).toMatchObject({ paused: false, chats: [{ state: "covered" }] });
  expect(await act("trial")).toEqual({ id: 1, ok: {} });
  expect(state().trial).toBeTrue();
  expect(desk.trial()).toBeFalse();
  expect(asked).not.toContain("ou_me");
});

test("take back ends the answering in every app, and says so when one goes on", async () => {
  desk.prepare(); beat(); cover();
  await desk.command("take back");
  expect(wechat.plan()).toMatchObject({ allSince: 0, targets: {} });
  cover();
  wechat.applySelection = () => { throw Error("locked"); };
  expect(await desk.command("我来接手")).toMatchObject({ stillAnswering: [{ app: "wechat", why: "locked" }] });
  expect(noticeOf(desk, "still-on")).toMatchObject({ tier: "fault" });
  await expect(desk.command("cover Karl")).rejects.toThrow();
  expect(asked).toEqual([]);
});

test("requests are answered and the free hand is given; what is about Lark is refused", async () => {
  desk.prepare(); beat();
  const a = await ask(desk, "claude-aaaa0001", "Restart the test server");
  const q = await act("agree", { id: a.id });
  expect(await send({ id: 2, do: "confirm", question: q.ask.question })).toEqual({ id: 2, ok: {} });
  expect(openAsks(desk)).toHaveLength(0);
  const f = await act("free");
  await send({ id: 2, do: "confirm", question: f.ask.question });
  expect(isFree(desk)).toBeTrue();
  for (const verb of ["learn", "readnow", "trustall", "all", "pause", "trial"]) expect(await act(verb)).toMatchObject({ error: "gone" });
  expect(asked).toEqual([]);
});

test("Lark is connected with a click: first the sign-in, then the set-up", async () => {
  desk.prepare(); beat(); cover();
  const own = process.env.SHIKIGAMI_HOME; // the preload's: without it the next test would find the user's
  process.env.SHIKIGAMI_HOME = tempDir("no-lark-app-home-");
  mkdirSync(join(process.env.SHIKIGAMI_HOME, "oncall"));
  try {
    for (const now of ["missing", "signin"]) {
      standing = [{ app: "lark", state: now, how: "Sign in" }]; ran = [];
      expect(await act("connect", { app: "lark" })).toEqual({ id: 1, ok: {} });
      expect(ran.some((c) => c.startsWith("open -a Terminal"))).toBeTrue();
    }
    const script = readFileSync(join(process.env.SHIKIGAMI_HOME, "oncall", "lark-setup.command"), "utf8");
    // Nothing is installed before the signature is Lark's own.
    expect(script.indexOf("codesign --verify")).toBeGreaterThan(0);
    expect(script.indexOf("codesign --verify")).toBeLessThan(script.indexOf("install -m 755"));
    expect(spawnSync("sh", ["-n"], { input: script }).status).toBe(0);
  } finally { process.env.SHIKIGAMI_HOME = own; }
  expect(desk.plan()).toBeFalsy();
  standing = [{ app: "lark", state: "ready" }];
  desk.configure = async () => { throw Error("Write yourself a message first"); };
  expect(await act("connect", { app: "lark" })).toMatchObject({ error: "failed" });
  expect(state().apps[0]).toMatchObject({ connected: false, how: "Write yourself a message first" });
  desk.configure = async () => { desk.set("plan", { owner: "ou_me", epoch: "n", allSince: 0, targets: {}, excluded: [] }); };
  expect(await act("connect", { app: "lark" })).toEqual({ id: 1, ok: {} });
  expect(state().apps[0]).toEqual({ app: "lark", connected: true, state: "ready" });
  expect(Object.keys(wechat.plan().targets)).toEqual([ZHOU]);
});

test("the first use starts in the app, and every app that is connected then writes drafts first", async () => {
  await send({ id: 1, do: "hello", protocol: PROTOCOL, people: true });
  s = new AppSession(desk, { ...(s as any).deps, prepare: async () => desk.prepare() });
  await send({ id: 1, do: "hello", protocol: PROTOCOL, people: true });
  expect(await act("first", { text: "ai" })).toMatchObject({ error: "gone" });
  expect(await act("begin")).toEqual({ id: 1, ok: {} });
  expect(state().first).toBe("app");
  expect(await act("first", { text: "elsewhere" })).toMatchObject({ error: "gone" });
  expect(wechat.trial()).toBeFalse();
  wechat.set("plan", { owner: "wxid_me", epoch: "e", allSince: 0, targets: {}, excluded: [] });
  await s.lookAtApps();
  expect(wechat.trial()).toBeTrue();
  wechat.setTrial(false); // the user's own choice stays
  await s.lookAtApps();
  expect(wechat.trial()).toBeFalse();
  desk.configure = async () => { desk.set("plan", { owner: "ou_me", epoch: "n", allSince: 0, targets: {}, excluded: [] }); };
  standing = [{ app: "lark", state: "ready" }];
  expect(await act("connect", { app: "lark" })).toEqual({ id: 1, ok: {} });
  expect(desk.trial()).toBeTrue();
  for (const to of ["ai", "chats", "done"]) { await act("first", { text: to }); expect(state().first).toBe(to); }
  await act("first", { text: "" });
  expect(state().first).toBeUndefined();
});

test("the first use begins with what is recommended, and with the chat apps where nothing is missing", async () => {
  await send({ id: 1, do: "hello", protocol: PROTOCOL, people: true });
  const got: string[][] = []; let items: object[] = [];
  const again = async (people: boolean) => { s = new AppSession(desk, { ...(s as any).deps, prepare: async () => desk.prepare(), extras: { look: () => {}, view: () => ({ looked: true, busy: false, items }), install: (ids: readonly string[]) => { got.push([...ids]); return ids[0] === "rex"; } } }); await send({ id: 1, do: "hello", protocol: PROTOCOL, people }); };
  await again(true);
  items = [{ id: "rex" }];
  expect(await act("begin")).toEqual({ id: 1, ok: {} });
  expect([state().first, state().extras.items.length]).toEqual(["extras", 1]);
  expect(await act("rc-install", { text: "rex ocs" })).toEqual({ id: 1, ok: {} });
  expect(got).toEqual([["rex", "ocs"]]);
  expect(await act("rc-install", { text: "nonsense" })).toMatchObject({ error: "gone" });
  await act("first", { text: "app" });
  expect(state().first).toBe("app");
  await again(false); // a phone installs nothing on the Mac
  expect(state().extras).toBeUndefined();
  expect(await act("rc-install", { text: "rex" })).toMatchObject({ error: "unknown" });
});

test("whoever is set up already never sees the first use, and no trial starts for them", async () => {
  desk.prepare(); beat(); cover();
  await send({ id: 1, do: "hello", protocol: PROTOCOL, people: true });
  expect(await act("begin")).toEqual({ id: 1, ok: {} });
  await s.lookAtApps();
  expect(state().first).toBeUndefined();
  expect(wechat.trial()).toBeFalse();
  expect(desk.get("begun") ?? null).toBeNull();
});
