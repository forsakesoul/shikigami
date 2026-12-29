// The App for somebody who has never connected Lark: it shows and does what works, and says what needs Lark.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { AppSession, PROTOCOL } from "../src/platforms/lark/oncall-app.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { bar } from "../src/platforms/lark/oncall-bar.ts";
import { ask, openAsks } from "../src/platforms/lark/oncall-ask.ts";
import { isFree } from "../src/platforms/lark/oncall-mandate.ts";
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
  expect(await act("connect", { app: "lark" })).toMatchObject({ error: "gone" });
  standing = [{ app: "lark", state: "signin", how: "Sign in" }];
  const own = process.env.SHIKIGAMI_HOME;
  process.env.SHIKIGAMI_HOME = tempDir("no-lark-app-home-");
  mkdirSync(join(process.env.SHIKIGAMI_HOME, "oncall"));
  try { expect(await act("connect", { app: "lark" })).toEqual({ id: 1, ok: {} }); } finally { process.env.SHIKIGAMI_HOME = own; }
  expect(ran.some((c) => c.startsWith("open -a Terminal"))).toBeTrue();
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
