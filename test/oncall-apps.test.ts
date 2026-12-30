import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { CHAT_APPS, chatApp } from "../src/i18n.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { noticeOf } from "../src/platforms/lark/notify.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { fitsWechat, followApps, standings, withApps, type SideDesk } from "../src/platforms/oncall-apps.ts";
import { everythingPaused } from "../src/platforms/paused.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

let main: Desk, side: Side, dir: string;
class Side extends Desk {
  override app = "wechat" as const;
  main?: Desk;
  readonly hears = false;
  async own() { return null; }
  followed: Desk[] = [];
  async follow(m: Desk) { this.followed.push(m); throw Error("not reached"); }
}
beforeEach(() => {
  dir = join(tempDir("apps-"), "oncall");
  mkdirSync(join(dir, "wechat"), { recursive: true });
  main = new Desk(new OncallApi(), dir);
  side = new Side(new OncallApi(), join(dir, "wechat"));
});
afterEach(() => { main.db.close(); side.db.close(); });

test("an app whose program is missing is left out; the others stand beside the main desk", () => {
  expect(withApps(main, { a: { make: () => null }, b: { make: () => side as SideDesk } })).toBe(main);
  expect(main.others).toEqual([side]);
  expect(side.main).toBe(main);
});

test("the service follows every app beside it", async () => {
  side.follow = async (m) => { side.followed.push(m); };
  withApps(main, { b: { make: () => side as SideDesk } });
  followApps(main);
  expect(side.followed).toEqual([main]);
});

test("one app that fails leaves the others and Lark alone: when it is opened, while it runs, on take back and at the end", async () => {
  const error = console.error, said: string[] = [];
  console.error = (...x: unknown[]) => { said.push(x.join(" ")); };
  const ding = new Side(new OncallApi(), join(dir, "dingtalk"));
  (ding as { app: string }).app = "dingtalk";
  main.api.identity = () => "ou_me";
  try {
    withApps(main, { broken: { make: () => { throw Error("no database"); } }, dingtalk: { make: () => ding as SideDesk }, wechat: { make: () => side as SideDesk } });
    expect(main.others.map((d) => d.app as string)).toEqual(["dingtalk", "wechat"]);
    let falls = 0, rounds = 0;
    ding.follow = async () => { falls++; throw Error("dws broke"); };
    side.follow = async (m) => { while (!m.stopping) { rounds++; await Bun.sleep(1); } };
    followApps(main, 5);
    await Bun.sleep(60);
    expect(falls).toBeGreaterThan(1); // it is tried again
    expect(rounds).toBeGreaterThan(5);
    expect(said.join("\n")).toContain("dingtalk on-call: dws broke");

    const target = (chat: string) => ({ owner: "ou_me", epoch: "one", allSince: 0, targets: { [chat]: { chat, scope: "person" as const, name: chat, since: 1 } }, excluded: [] });
    main.set("plan", target("oc_a")); side.set("plan", target("wxid_a")); ding.set("plan", target("cidAbCd1234"));
    ding.applySelection = () => { throw Error("broken"); };
    // All the others stop first; then the one that did not is said.
    const after = await main.command("take back") as { stillAnswering?: object[] };
    expect([main.plan().targets, side.plan().targets]).toEqual([{}, {}]);
    expect(after.stillAnswering).toEqual([{ app: "dingtalk", why: "broken" }]);
    expect(noticeOf(main, "still-on")!.text).toContain("DingTalk");

    let gone = 0;
    ding.stop = async () => { throw Error("stuck"); };
    await main.shutDown(() => { gone++; }, 1000);
    expect(gone).toBe(1);
  } finally { console.error = error; main.stopping = true; ding.db.close(); }
});

test("with nothing to end the service exits at once", () => {
  main.others.push(side);
  let gone = 0;
  void main.shutDown(() => { gone++; });
  expect(gone).toBe(1);
  expect(main.stopping).toBeFalse();
});

test("the service waits for an app to end what it started, once, and not for ever", async () => {
  main.others.push(side);
  let ended = () => {}, stops = 0, gone = 0;
  side.stop = () => { stops++; return new Promise((r) => { ended = r; }); };
  const leaving = main.shutDown(() => { gone++; }, 10_000);
  await main.shutDown(() => { gone++; });
  expect([stops, gone, main.stopping]).toEqual([1, 0, true]);
  ended();
  await leaving;
  expect(gone).toBe(1);

  const other = new Desk(new OncallApi(), join(dir, "other"));
  side.stop = () => new Promise(() => {});
  other.others.push(side);
  await other.shutDown(() => { gone++; }, 10);
  expect(gone).toBe(2);
  other.db.close();
});

test("an app that fails to end does not keep the service", async () => {
  main.others.push(side);
  side.stop = () => { throw Error("no"); };
  let gone = 0;
  await main.shutDown(() => { gone++; }, 10_000);
  expect(gone).toBe(1);
});

test("paused in one app is paused for those without on-call; an unknown app counts as Lark", () => {
  const env = { SHIKIGAMI_HOME: join(dir, "..") };
  expect(everythingPaused(env)).toBeFalse();
  side.set("paused", { all: true });
  expect(everythingPaused(env)).toBeTrue();
  expect([chatApp("wechat"), chatApp("lark"), chatApp("nothing"), chatApp(undefined)]).toEqual(["wechat", "lark", "lark", "lark"]);
  expect(CHAT_APPS).toEqual(["lark", "wechat", "dingtalk", "slack", "telegram", "whatsapp"]);
});

test("where each app stands: waiting for an approval is told apart, and what is unclear keeps the last answer", async () => {
  main.others.push(side);
  let lark = async (): Promise<{ state: "signin" }> => ({ state: "signin" });
  const ask = { lark: () => lark(), wechat: async () => ({ state: "approval" as const, how: "An administrator has to allow it" }) };
  expect(await standings(main, ask)).toEqual([{ app: "lark", connected: false, state: "signin" }, { app: "wechat", connected: false, state: "approval", how: "An administrator has to allow it" }]);
  lark = async () => { throw Error("timeout"); };
  expect((await standings(main, ask))[0]).toEqual({ app: "lark", connected: false, state: "signin", unclear: true } as never);
  expect(await standings(main, { other: async () => { throw Error("timeout"); } })).toEqual([{ app: "other", connected: false, state: "unclear" }]);
});

test("one whose setting up began is not taken for missing any more", async () => {
  let wechat = async (): Promise<{ state: "missing" }> => ({ state: "missing" });
  const ask = { wechat: () => wechat() };
  expect(await standings(main, ask)).toEqual([{ app: "wechat", connected: false, state: "missing" }]);
  wechat = async () => { throw Error("no activation code yet"); };
  expect(await standings(main, ask)).toEqual([{ app: "wechat", connected: false, state: "unclear" }]);
});

test("WeChat needs Apple silicon, also where shikigami itself runs under Rosetta", () => {
  const no = () => { throw Error("not asked"); };
  expect(fitsWechat("darwin", "arm64", no)).toBeTrue();
  expect(fitsWechat("darwin", "x64", () => "1")).toBeTrue();
  expect(["0", "", undefined].map((x) => fitsWechat("darwin", "x64", () => x))).toEqual([false, false, false]);
  expect([fitsWechat("linux", "arm64", no), fitsWechat("win32", "x64", no)]).toEqual([false, false]);
});
