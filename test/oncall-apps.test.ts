import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { CHAT_APPS, chatApp } from "../src/i18n.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { followApps, standings, withApps, type SideDesk } from "../src/platforms/oncall-apps.ts";
import { everythingPaused } from "../src/platforms/paused.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

let main: Desk, side: Side, dir: string;
class Side extends Desk {
  override app = "wechat" as const;
  main?: Desk;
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
  expect([chatApp("wechat"), chatApp("lark"), chatApp("telegram"), chatApp(undefined)]).toEqual(["wechat", "lark", "lark", "lark"]);
  expect(CHAT_APPS).toEqual(["lark", "wechat"]);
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
