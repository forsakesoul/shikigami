// One sentence of the user's as an entry: the time is worked out here, by rules. Every sentence is made up.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { choose, look, undo, waiting } from "../src/dates.ts";
import { draft, keep, ringing } from "../src/draft.ts";

const at = (d: number, h: number, m = 0, month = 12, year = 2026) => new Date(year, month - 1, d, h, m).toISOString();
const NOW = Date.parse(at(23, 14)); // a Wednesday
let dir: string, env: NodeJS.ProcessEnv;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "draft-")); env = { OCS_HOME: dir }; });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

test("the time and what it is about are told apart, in four languages", () => {
  const cases: [string, object][] = [
    ["明天下午三点和小满过方案", { title: "和小满过方案", at: at(24, 15) }],
    ["和小满过方案，明天下午三点", { title: "和小满过方案", at: at(24, 15) }],
    ["周五和小满吃饭，晚上七点", { title: "和小满吃饭", at: at(25, 19) }],
    ["12月30日 15:00 交房租", { title: "交房租", at: at(30, 15) }],
    ["周五交周报", { title: "交周报", day: "2026-12-25" }],
    ["明天下午三点提醒我给小满打电话", { title: "给小满打电话", at: at(24, 15), remind: true }],
    ["Go over the plan with Kit tomorrow at 3pm", { title: "Go over the plan with Kit", at: at(24, 15) }],
    ["Remind me to call Kit tomorrow at 3pm", { title: "call Kit", at: at(24, 15), remind: true }],
    ["明日15時にミナさんと案を確認", { title: "ミナさんと案を確認", at: at(24, 15) }],
    ["Repasar el plan con Kit mañana a las 15:00", { title: "Repasar el plan con Kit", at: at(24, 15) }],
  ];
  for (const [said, want] of cases) expect([said, draft(said, NOW)]).toEqual([said, want as never]);
});

test("a day that is not understood is never taken for today, and nothing that was written is lost", () => {
  for (const s of ["next week 3pm sync", "周末下午三点爬山", "30 December 3pm dentist"]) expect([s, draft(s, NOW)]).toMatchObject([s, { doubt: "day" }]);
  expect(draft("12 月 30 号下午两点半看牙", NOW)).toEqual({ title: "看牙", at: at(30, 14, 30) });
  expect(draft("明天下午三点到四点过方案", NOW)).toEqual({ title: "过方案 (到四点)", at: at(24, 15) });
  expect(draft("tomorrow 10:00-11:00 sync", NOW)).toEqual({ title: "sync (–11:00)", at: at(24, 10) });
  expect(draft("明天下午三点到3楼开会", NOW)).toEqual({ title: "到3楼开会", at: at(24, 15) });
  expect(draft("明天晚上和小满吃饭", NOW)).toEqual({ title: "晚上和小满吃饭", day: "2026-12-24" });
  expect(draft("review 3 PRs tomorrow", NOW)).toEqual({ title: "review 3 PRs", day: "2026-12-24" });
});

test("a bare hour gets the likelier half of the day, and the other one is offered", () => {
  expect(draft("明天三点过方案", NOW)).toEqual({ title: "过方案", at: at(24, 15), other: at(24, 3) });
  expect(draft("明天八点过方案", NOW)).toEqual({ title: "过方案", at: at(24, 8), other: at(24, 20) });
  // Said clearly, there is no other.
  for (const s of ["明天上午八点过方案", "明天 08:00 过方案", "明天 20:00 过方案", "tomorrow at 8am the plan"]) expect([s, draft(s, NOW).other]).toEqual([s, undefined]);
  // At two in the afternoon, three o'clock today can only be one.
  expect(draft("今天三点过方案", NOW)).toEqual({ title: "过方案", at: at(23, 15) });
});

test("what is not certain is said, and nothing is moved to another day", () => {
  const cases: [string, string][] = [["和小满过方案", "time"], ["今天上午九点过方案", "past"], ["一点过方案", "past"], ["每周一上午十点周会", "again"], ["明天下午三点", "title"], ["next friday at 3pm the plan", "day"]];
  for (const [said, why] of cases) expect([said, draft(said, NOW).doubt]).toEqual([said, why as never]);
  expect(draft("今天上午九点过方案", NOW).at).toBeUndefined();
});

test("a time that was pointed at counts for a sentence without one", () => {
  const here = Date.parse(at(25, 10));
  expect(draft("过方案", NOW, here)).toEqual({ title: "过方案", at: at(25, 10) });
  expect(draft("下午四点过方案", NOW, here)).toEqual({ title: "过方案", at: at(25, 16) });
  expect(draft("明天下午四点过方案", NOW, here)).toEqual({ title: "过方案", at: at(24, 16) });
  expect(draft("过方案", NOW, NOW - 1).doubt).toBe("past");
});

test("a long sentence is read quickly", () => {
  const began = performance.now();
  draft("和小满还有设计那边的几位同事一起把新版首页的方案从头到尾再过一遍看看还有哪些地方要改".repeat(5), NOW);
  expect(performance.now() - began).toBeLessThan(1_500);
});

test("kept once, as the user saw it, and it can be undone", () => {
  const words = JSON.stringify({ title: "过方案", at: at(24, 15), remind: true });
  expect(keep(env, words, NOW)).toBe(true);
  expect(keep(env, words, NOW)).toBe(true);
  const s = look(env, NOW);
  expect(s.plans).toMatchObject([{ title: "过方案", state: "on", own: true, due: true, remind: true, time: { at: Date.parse(at(24, 15)) } }]);
  // Dates need not be looked for in messages.
  expect(waiting(s, NOW)).toHaveLength(1);
  expect(undo(env, s.plans[0]!.id, NOW)).toBe(true);
  for (const bad of ["", "null", "{}", JSON.stringify({ title: "过方案", at: at(22, 15) }), JSON.stringify({ title: " ", at: at(24, 15) }), JSON.stringify({ title: "过方案", day: "soon" })]) expect([bad, keep(env, bad, NOW)]).toEqual([bad, false]);
});

test("told once when it is time, not when it was undone or is long over", () => {
  const put = (title: string, when: string, remind = true) => keep(env, JSON.stringify({ title, at: when, remind }), NOW);
  put("过方案", at(24, 15)); put("不用提醒", at(24, 15), false); put("撤销了", at(24, 15)); put("睡过了", at(24, 9));
  undo(env, look(env, NOW).plans.find((p) => p.title === "撤销了")!.id, NOW);
  expect(ringing(env, NOW)).toEqual([]);
  expect(ringing(env, Date.parse(at(24, 15))).map((p) => p.title)).toEqual(["过方案"]);
  expect(ringing(env, Date.parse(at(24, 15, 1)))).toEqual([]);
});
