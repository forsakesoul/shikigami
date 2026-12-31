import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { join } from "node:path";
import { awakeRound, awakeView, gapRound, keepAwake, WELL } from "../src/platforms/awake.ts";
import { notices } from "../src/platforms/lark/notify.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { hear } from "../src/platforms/waiting.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const NOW = new Date(2027, 0, 5, 3).getTime(), MIN = 60_000;
let desk: Desk, now: number;
beforeEach(() => { now = NOW; setSystemTime(NOW); desk = new Desk(new OncallApi("ou_me"), join(tempDir("awake-"), "oncall")); desk.set("plan", { owner: "ou_me", epoch: "one", allSince: 1, targets: {}, excluded: [] }); });
afterEach(() => { setSystemTime(); desk.db.close(); });

test("the Mac is kept awake only while the user wants it and a chat is covered", () => {
  let runs = 0, kills = 0, gone: number | null = null;
  const look = awakeRound(() => { runs++; gone = null; return { kill: () => { kills++; }, get exitCode() { return gone; } } as never; }, true);
  look(desk);
  expect([runs, awakeView(desk)]).toEqual([0, { on: false, ask: true }]);
  keepAwake(desk, true);
  look(desk); look(desk);
  expect([runs, kills, awakeView(desk)]).toEqual([1, 0, { on: true }]);
  gone = 1; // somebody ended it
  look(desk);
  expect(runs).toBe(2);
  desk.set("paused", { targets: {} });
  look(desk);
  expect(kills).toBe(1);
  desk.set("paused", null);
  look(desk);
  expect(runs).toBe(3);
  keepAwake(desk, false);
  look(desk);
  expect([kills, awakeView(desk)]).toEqual([2, { on: false }]);
  const elsewhere = awakeRound(() => { throw Error("no such program"); }, false);
  keepAwake(desk, true);
  elsewhere(desk);
});
test("nobody is asked before a chat is covered", () => {
  desk.set("plan", { owner: "ou_me", epoch: "one", allSince: 0, targets: {}, excluded: [] });
  expect(awakeView(desk)).toEqual({ on: false });
});

const round = async (after: number, read = true) => { now += after; setSystemTime(now); if (read) desk.set("lastPoll", now); await gapRound(desk, now, "zh"); };
const said = (text: string, at: number, name = "林知夏") => hear(desk, [{ chat: "oc_" + name, scope: "person", name, mine: false, who: "", text, type: "text", at }]);
const well = async () => { for (let i = 0; i < WELL + 1; i++) await round(5_000); };

test("after a night asleep one line says who wrote, once everything is read; its short wakings are the same time", async () => {
  await round(0); await round(5_000);
  await round(3 * 60 * MIN); await round(5_000); // awake for a moment
  await round(8 * MIN);
  said("在吗", NOW + 60 * MIN);
  said("好的，谢谢！", NOW + 61 * MIN, "陈砚");
  expect(notices(desk)).toEqual([]);
  await well();
  expect(notices(desk)).toMatchObject([{ tier: "fyi", title: "03:00 到 06:08 没看到消息", body: "这段时间找过你的：林知夏。都在总览的「等你回」里。" }]);
  await well();
  expect(notices(desk)).toHaveLength(1);
});
test("nothing is said when nobody wrote, after a short time, or while everything was paused", async () => {
  await round(0);
  await round(60 * MIN); await well();
  await round(5 * MIN); said("在吗", now - MIN); await well();
  desk.set("paused", { targets: {} });
  await round(90 * MIN, false); said("还在吗", now - 30 * MIN); await round(0, false);
  desk.set("paused", null);
  await well();
  expect(notices(desk)).toEqual([]);
});
test("it waits while an app still cannot be read", async () => {
  await round(0);
  await round(30 * MIN);
  said("在吗", now - 10 * MIN);
  for (let i = 0; i < 40; i++) await round(5_000, false);
  expect(notices(desk)).toEqual([]);
  await well();
  expect(notices(desk)).toHaveLength(1);
});
