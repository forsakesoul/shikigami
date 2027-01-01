// Colleagues are asked again only in their working hours. All invented.
import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { join } from "node:path";
import { items, put } from "../src/platforms/lark/board.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { wait } from "../src/platforms/lark/wait.ts";
import { atWork, nudge, worked, WORKDAY } from "../src/platforms/lark/wait-nudge.ts";
import { setLeave } from "../src/platforms/lark/away.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const S = "claude-aaaa0001", HOUR = 3_600_000, DAY = 24 * HOUR;
/** Monday, 4 January 2027, 10:00 on this computer. */
const MON = new Date(2027, 0, 4, 10).getTime();
const before = { ocs: process.env.OCS_HOME, home: process.env.SHIKIGAMI_HOME, lang: process.env.SHIKIGAMI_LANG };
let desk: Desk, woken: string[][], wake: string | null, out: string[], said: { mockRestore(): void };
const note = (what: string, who: string, at = MON) => wait(desk, [what, "--for", who, "--then", "接着做"], () => S, { at, dir: "/work/shop", live: async () => new Set([S]) });
beforeEach(() => {
  process.env.OCS_HOME = tempDir("nudge-ocs-"); process.env.SHIKIGAMI_HOME = tempDir("nudge-home-"); process.env.SHIKIGAMI_LANG = "zh";
  woken = []; out = []; wake = '{"stored":true,"wake":"delivered","exit":0}';
  said = spyOn(console, "log").mockImplementation((...x: unknown[]) => { out.push(x.join(" ")); });
  const api = new OncallApi("ou_me"); api.identity = () => "ou_me";
  desk = new Desk(api, join(tempDir("nudge-"), "oncall"));
  desk.set("locale", "zh");
  desk.exec = async (...c) => { if (c[0] === "ocs") { woken.push(c); return wake; } return ""; };
});
afterEach(() => {
  said.mockRestore(); desk.db.close();
  for (const [k, v] of [["OCS_HOME", before.ocs], ["SHIKIGAMI_HOME", before.home], ["SHIKIGAMI_LANG", before.lang]] as const) if (v === undefined) delete process.env[k]; else process.env[k] = v;
});

test("working hours are those of their zone; a weekend is no time at work", () => {
  const at = Date.UTC(2027, 0, 4, 2); // Monday: 10:00 in Shanghai, 02:00 in London
  expect([atWork(at, "Asia/Shanghai"), atWork(at, "Europe/London")]).toEqual([true, false]);
  expect(atWork(Date.UTC(2027, 0, 3, 2), "Asia/Shanghai")).toBe(false);
  expect(worked(at, at + DAY, "Asia/Shanghai")).toBe(WORKDAY);
  expect(worked(Date.UTC(2027, 0, 8, 10), Date.UTC(2027, 0, 11, 1), "Asia/Shanghai")).toBe(0); // Friday evening to Monday morning
});
test("after a day at work the session is told, in the morning and not at night; then after two; the third is for the user", async () => {
  await note("对字段", "林知夏");
  await nudge(desk, MON + 3 * HOUR);
  await nudge(desk, MON + 12 * HOUR); // 22:00
  expect(woken).toEqual([]);
  await nudge(desk, MON + DAY);
  await nudge(desk, MON + 2 * DAY);
  expect(woken).toHaveLength(1);
  expect(woken[0]!.at(-1)).toContain("对字段");
  await nudge(desk, MON + 3 * DAY);
  await nudge(desk, MON + 8 * DAY);
  await nudge(desk, MON + 15 * DAY);
  expect(woken).toHaveLength(3);
  expect(woken[2]!.at(-1)).toContain("让用户定");
});
test("nobody is asked while on leave", async () => {
  await note("对字段", "林知夏");
  setLeave(desk, "ou_lin", "林知夏", { from: "2027-01-05", to: "2027-01-06" }, "", MON);
  await nudge(desk, MON + DAY);
  expect(woken).toEqual([]);
  await nudge(desk, MON + 3 * DAY);
  expect(woken).toHaveLength(1);
});
test("several for one session are one message, and it counts only when it arrived", async () => {
  await note("对字段", "林知夏"); await note("问排期", "陈安");
  wake = null;
  await nudge(desk, MON + DAY);
  expect(items(desk).map((x) => x.nudged)).toEqual([undefined, undefined]);
  woken = []; wake = '{"stored":true,"wake":"delivered","exit":0}';
  await nudge(desk, MON + DAY + HOUR);
  expect(woken).toHaveLength(1);
  expect(items(desk).map((x) => x.nudged?.n)).toEqual([1, 1]);
  const { id } = items(desk)[0]!;
  put(desk, id, { waits: "周屿" }, MON + DAY); // somebody else now
  expect(items(desk).find((x) => x.id === id)!.nudged).toBeUndefined();
});
test("what stood on the board before is left alone", async () => {
  put(desk, undefined, { what: "旧的一件", owner: S, waits: "林知夏" }, MON - 7 * DAY);
  await nudge(desk, MON + DAY);
  expect(woken).toEqual([]);
});
test("with nothing but waiting the session hears that it may stop, and end its own timers", async () => {
  await note("对字段", "林知夏");
  expect(out.at(-1)).toContain("定时提醒也关掉");
  put(desk, undefined, { what: "改脚本", owner: S }, MON);
  await wait(desk, [], () => S, { at: MON, dir: "/x", live: async () => null });
  expect(out.at(-1)).not.toContain("定时提醒也关掉");
});
