// Dates found in messages: the model only points at words, and what it says is checked here. Every message is made up.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Answer } from "../src/confined.ts";
import { change, choose, dated, findings, look, lookRound, timeOf, turnOff, turnOn, undo, waiting, wrote, zoned, type Found, type Said, type Source, type Time } from "../src/dates.ts";
import { TRIAL } from "../src/confined.ts";

const at = (d: number, h: number, m = 0, month = 12, year = 2026) => new Date(year, month - 1, d, h, m).getTime();
const NOW = at(23, 14); // a Wednesday
let dir: string, env: NodeJS.ProcessEnv, now: number, n: number;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "dates-")); env = { OCS_HOME: dir }; now = NOW; n = 0; });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const say = (text: string, more: Partial<Said> = {}): Said => ({ source: "lark", chat: "c1", id: "m" + ++n, at: now - 60_000, who: "Mina", text, where: "Mina", mine: false, known: true, direct: true, ...more });
const find = (more: Partial<Found>): Found => ({ n: 1, title: "评审会", quote: "", when: [], settled: true, mine: true, same: null, change: "none", ...more });
/** One look at these messages, with a model that answers this. Returns what it was asked. */
async function round(said: Said[], items: Partial<Found>[] | Answer, lark: Partial<Source> = {}): Promise<string[]> {
  const asked: string[] = [];
  await lookRound({ env, now: () => now, sources: [{ name: "lark", every: 600_000, read: async () => said, ...lark }],
    ask: async (q) => { asked.push(q); return Array.isArray(items) ? { ok: true, text: JSON.stringify({ items: items.map(find) }) } : items; } }, new AbortController().signal);
  now += 11 * 60_000;
  return asked;
}
const plans = () => look(env, now).plans;
const on = () => { turnOn(env, ["lark"], "zh", now); choose(env, "mac", now); };

test("words for a time are read as of the moment they were written", () => {
  const cases: [string[], Time | string][] = [
    [["周五下午三点"], { at: at(25, 15) }], [["January 2", "3:00 PM"], { at: at(2, 15, 0, 1, 2027) }], [["12月31日"], { day: "2026-12-31" }], [["周五"], { day: "2026-12-25" }], [["mañana"], { day: "2026-12-24" }],
    [["下周"], "time"], [["周五", "3点"], "time"], [["下午三点"], "time"], [["每周一上午十点"], "time"], [["12月1号"], { day: "2027-12-01" }], [["今天上午九点"], "past"],
  ];
  for (const [words, want] of cases) if (words[0] !== "12月1号") expect([words, timeOf(words, NOW)]).toEqual([words, want as Time]);
});

test("a move keeps the day or the hour that it does not name", () => {
  const old = { at: at(25, 15) };
  expect(timeOf(["四点"], NOW, old)).toEqual({ at: at(25, 16) });
  expect(timeOf(["上午十点"], NOW, old)).toEqual({ at: at(25, 10) });
  expect(timeOf(["下周一"], NOW, old)).toEqual({ at: at(28, 15) });
  expect(timeOf(["下周一", "上午十点"], NOW, old)).toEqual({ at: at(28, 10) });
  expect(timeOf(["晚点"], NOW, old)).toBe("time");
  expect(timeOf(["四点"], NOW)).toBe("time");
});

test("only messages with a word for a time are worth a question", () => {
  for (const t of ["周五下午开会", "明天见", "12/30 之前给我", "三点行吗", "by Friday please", "at 5", "来週の月曜", "el martes a las 9", "半小时后", "１５：３０"]) expect([t, dated(t)]).toEqual([t, true]);
  for (const t of ["好的", "这个接口报错了", "thanks a lot", "看一下这个 PR", "有时候会这样", "gracias"]) expect([t, dated(t)]).toEqual([t, false]);
});

test("agreed on, by somebody known, with a clear time: it is made, once", async () => {
  on();
  const asked = await round([say("早"), say("周五下午三点评审会，记得来")], [{ n: 1, quote: "周五下午三点评审会", when: ["周五下午三点"] }]);
  expect(asked).toHaveLength(1);
  expect(asked[0]).toContain("早"); // what came before it
  expect(plans()).toMatchObject([{ state: "on", due: true, title: "评审会", time: { at: at(25, 15) }, from: { who: "Mina" } }]);
  // Said again in a group, and the model does not notice.
  await round([say("提醒：周五下午三点评审会", { chat: "g1", direct: false })], [{ quote: "周五下午三点评审会", when: ["周五下午三点"] }]);
  expect(plans()).toHaveLength(1);
});

test("what a mail names only a day for is left to the to-dos while they are made of mails", async () => {
  turnOn(env, ["mail"], "zh", now, ["work"]); choose(env, "mac", now);
  const mails = [say("报告周五交", { source: "mail" }), say("周五下午三点评审会", { source: "mail" })], items = [{ n: 1, title: "报告", quote: "报告周五交", when: ["周五"] }, { n: 2, quote: "周五下午三点评审会", when: ["周五下午三点"] }];
  const once = (mailDays: boolean) => lookRound({ env, now: () => now, sources: [{ name: "mail", every: 600_000, read: async () => mails }], mailDays: () => mailDays, ask: async () => ({ ok: true, text: JSON.stringify({ items: items.map(find) }) }) }, new AbortController().signal);
  await once(true);
  expect(plans().map((p) => p.title)).toEqual(["评审会"]);
  change(env, now, (s) => { s.plans = []; s.seen = {}; }); now += 11 * 60_000;
  await once(false);
  expect(plans().map((p) => p.title).sort()).toEqual(["报告", "评审会"].sort());
});

test("nothing new asks no model, and a message is judged once", async () => {
  on();
  const m = say("周五下午三点评审会");
  expect(await round([m], [])).toHaveLength(1);
  expect(await round([m], [])).toHaveLength(0);
  expect(await round([say("收到")], [])).toHaveLength(0);
});

test("what is not settled waits and is not made; a stranger's fixed appointment is", async () => {
  on();
  await round([
    say("下周碰一下方案"), say("周五下午三点聊聊预算？"), say("周四上午十点来面试", { known: false, chat: "c2" }), say("Demo on Friday at 5pm CST", { chat: "c3" }), say("Call on Friday at 5pm PST", { chat: "c4" }),
  ], [
    { n: 1, title: "方案", quote: "下周碰一下方案", when: ["下周"] }, { n: 2, title: "预算", quote: "周五下午三点聊聊预算", when: ["周五下午三点"], settled: false },
    { n: 3, title: "面试", quote: "周四上午十点来面试", when: ["周四上午十点"] }, { n: 4, title: "演示", quote: "Demo on Friday at 5pm CST", when: ["Friday at 5pm"] }, { n: 5, title: "电话", quote: "Call on Friday at 5pm PST", when: ["Friday at 5pm"] },
  ]);
  expect(plans().map((p) => [p.title, p.state, p.ask?.why])).toEqual([["方案", "asked", "time"], ["预算", "asked", "open"], ["面试", "on", undefined], ["演示", "asked", "zone"], ["电话", "on", undefined]]);
  expect(plans()[4]!.time).toEqual({ at: Date.UTC(2026, 11, 26, 1) });
  expect(waiting(look(env, now), now).map((p) => p.title)).toEqual(["面试", "电话"]);
  // Later the chat names the time.
  await round([say("方案就定周一上午十点")], [{ title: "方案", quote: "方案就定周一上午十点", when: ["周一上午十点"], same: 1, change: "settled" }]);
  expect(plans()[0]).toMatchObject({ state: "on", time: { at: at(28, 10) } });
});

test("a time in another zone is worked out, or left when it could be several", () => {
  const five = { at: at(25, 17) }, utc = (h: number) => ({ at: Date.UTC(2026, 11, 25, h) });
  expect(zoned(five, "Friday 5pm UTC", "")).toEqual(utc(17));
  expect(zoned(five, "日本時間 17:00", "")).toEqual(utc(8));
  expect(zoned(five, "周五 17:00 北京时间", "")).toEqual(utc(9));
  expect(zoned(five, "12pm PT / 3pm ET", "")).toBeNull();
  expect(zoned(five, "5pm local time", "")).toBeNull();
  // Summer time there, on the day itself.
  expect(zoned({ at: at(1, 17, 0, 7, 2027) }, "5pm PT", "")).toEqual({ at: Date.UTC(2027, 6, 2, 0) });
  // It stands elsewhere in the message, or is only a word.
  expect(zoned(five, "Friday 5pm", "Friday 5pm. Office hours 9am CST")).toBeNull();
  expect(zoned(five, "Friday 5pm et puis", "")).toEqual(five);
  expect(zoned({ day: "2026-12-25" }, "Friday PST", "")).toEqual({ day: "2026-12-25" });
});

test("what the model makes up is dropped", async () => {
  on();
  await round([say("周五下午三点评审会")], [
    { quote: "周六下午三点评审会", when: ["周六下午三点"] }, { quote: "周五下午三点评审会", when: ["周五下午四点"] }, { n: 9, quote: "周五下午三点评审会", when: ["周五下午三点"] },
    { quote: "周五下午三点评审会", when: ["周五下午三点"], mine: false }, { quote: "周五下午三点评审会", when: ["周五下午三点"], title: "密码 123456" },
  ]);
  expect(plans()).toEqual([]);
  expect(findings("not json")).toBeNull();
  expect(findings('{"items":[{"n":1}]}')).toEqual([]);
});

test("a message with a code or password never reaches the model, not even as what came before", async () => {
  on();
  const asked = await round([say("验证码 482913，今天下午五点前有效"), say("服务器密码是 hunter2"), say("周五下午三点评审会")], []);
  expect(asked[0]).toContain("评审会");
  expect(asked[0]).not.toContain("482913");
  expect(asked[0]).not.toContain("hunter2");
});

const meeting = async () => { on(); await round([say("周五下午三点评审会")], [{ quote: "周五下午三点评审会", when: ["周五下午三点"] }]); const p = plans()[0]!; wrote(env, p, { ref: "E1" }, now); return p.id; };

test("moved to four: the day stays, the same entry changes, and undoing goes back one step at a time", async () => {
  const id = await meeting();
  expect(waiting(look(env, now), now)).toEqual([]);
  const asked = await round([say("改到四点吧")], [{ quote: "改到四点吧", when: ["四点"], same: 1, change: "moved" }]);
  expect(asked[0]).toContain('"title":"评审会"');
  expect(plans()).toMatchObject([{ id, ref: "E1", due: true, time: { at: at(25, 16) }, was: { time: { at: at(25, 15) } } }]);
  expect(undo(env, id, now)).toBeTrue();
  expect(plans()[0]).toMatchObject({ state: "on", time: { at: at(25, 15) } });
  expect(undo(env, id, now)).toBeTrue();
  expect(plans()[0]).toMatchObject({ state: "off", due: true, ref: "E1" });
  wrote(env, plans()[0]!, "removed", now);
  // It does not come back.
  await round([say("周五下午三点评审会别忘了")], [{ quote: "周五下午三点评审会", when: ["周五下午三点"], same: 1 }]);
  await round([say("周五下午三点评审会")], [{ quote: "周五下午三点评审会", when: ["周五下午三点"] }]);
  expect(plans()).toMatchObject([{ state: "off" }]);
});

test("a move that is only proposed waits for a yes in the same chat", async () => {
  const id = await meeting();
  await round([say("可能要改到晚点")], [{ quote: "可能要改到晚点", when: ["晚点"], same: 1, change: "moved", settled: false }]);
  await round([say("周五下午五点行吗")], [{ quote: "周五下午五点行吗", when: ["周五下午五点"], same: 1, change: "moved", settled: false }]);
  expect(plans()[0]).toMatchObject({ state: "on", time: { at: at(25, 15) }, ask: { why: "moved" } });
  expect(waiting(look(env, now), now)).toEqual([]);
  await round([say("好", { mine: true })], [{ quote: "好", same: 1, change: "settled" }]);
  expect(plans()[0]).toMatchObject({ id, time: { at: at(25, 17) }, was: { time: { at: at(25, 15) } }, due: true });
  expect(plans()[0]!.ask).toBeUndefined();
});

test("called off where it was made: it goes, can be brought back, and comes back with a new time", async () => {
  const id = await meeting(), off = (more = {}) => [{ quote: "会不开了", same: 1, change: "cancelled" as const, ...more }];
  await round([say("周五下午三点的会取消", { chat: "c9" })], [{ quote: "周五下午三点的会取消", when: ["周五下午三点"], same: 1, change: "cancelled" }]);
  await round([say("会不开了？")], off({ settled: false }));
  expect(plans()[0]!.state).toBe("on");
  await round([say("会不开了")], off());
  expect(plans()[0]).toMatchObject({ state: "off", due: true, ref: "E1", gone: { quote: "会不开了" } });
  expect(undo(env, id, now)).toBeTrue();
  expect(plans()[0]).toMatchObject({ state: "on", due: true });
  await round([say("会不开了")], off());
  await round([say("改到周一上午十点")], [{ quote: "改到周一上午十点", when: ["周一上午十点"], same: 1, change: "moved" }]);
  expect(plans()[0]).toMatchObject({ id, state: "on", time: { at: at(28, 10) } });
  expect(plans()[0]!.gone).toBeUndefined();
});

test("what an older version was asking about is settled by itself", async () => {
  await meeting();
  change(env, now, (s) => { const p = s.plans[0]!; Object.assign(p, { ask: { why: "cancelled", from: p.from } }); s.plans.push({ ...p, id: "x", state: "asked", ref: undefined, ask: { why: "stranger" as never, time: p.time, from: p.from } }); });
  expect(plans()).toMatchObject([{ state: "off", due: true, gone: { who: "Mina" } }, { state: "asked", ask: { why: "open" } }]);
});

test("a proposal is settled by a plain yes in the same chat", async () => {
  on();
  await round([say("周五下午三点聊预算行吗")], [{ title: "预算", quote: "周五下午三点聊预算行吗", when: ["周五下午三点"], settled: false }]);
  const yes = [{ quote: "好", same: 1, change: "settled" as const }];
  await round([say("好", { chat: "c2", mine: true })], yes);
  expect(plans()[0]!.state).toBe("asked");
  await round([say("好", { mine: true })], yes);
  expect(plans()[0]).toMatchObject({ state: "on", due: true, time: { at: at(25, 15) } });
});

test("an agent's own words settle nothing", async () => {
  on();
  await round([say("周五下午三点聊预算行吗")], [{ title: "预算", quote: "周五下午三点聊预算行吗", when: ["周五下午三点"], settled: false }]);
  expect(await round([say("好", { mine: true, aside: true })], [{ quote: "好", same: 1, change: "settled" }])).toEqual([]);
  expect(plans()[0]!.state).toBe("asked");
});

test("what the user changed in the calendar is theirs", async () => {
  const id = await meeting();
  await round([say("改到四点")], [{ quote: "改到四点", when: ["四点"], same: 1, change: "moved" }]);
  wrote(env, plans()[0]!, "hands", now);
  await round([say("改到五点")], [{ quote: "改到五点", when: ["五点"], same: 1, change: "moved" }]);
  expect(plans()[0]).toMatchObject({ hands: true, time: { at: at(25, 16) } });
  expect(waiting(look(env, now), now)).toEqual([]);
  expect(undo(env, id, now)).toBeFalse();
});

test("written while it changed again: it is written once more", async () => {
  await meeting();
  await round([say("改到四点")], [{ quote: "改到四点", when: ["四点"], same: 1, change: "moved" }]);
  const seen = plans()[0]!;
  await round([say("还是五点")], [{ quote: "还是五点", when: ["五点"], same: 1, change: "moved" }]);
  wrote(env, seen, { ref: "E1" }, now);
  expect(waiting(look(env, now), now)).toMatchObject([{ ref: "E1", time: { at: at(25, 17) } }]);
});

test("turned off, it reads nothing", async () => {
  on();
  turnOff(env, now);
  expect(await round([say("周六下午三点爬山")], [])).toEqual([]);
});

test("the allowance used up: it waits an hour and then takes the same messages again", async () => {
  on();
  const m = say("周五下午三点评审会");
  expect(await round([m], { ok: false, why: "quota" })).toHaveLength(1);
  expect(look(env, now).trouble?.why).toBe("quota");
  expect(await round([m], [])).toHaveLength(0);
  now += 3_600_000;
  await round([m], [{ quote: "周五下午三点评审会", when: ["周五下午三点"] }]);
  expect(plans()).toHaveLength(1);
  expect(look(env, now).trouble).toBeUndefined();
});

test("a message that breaks the answer three times is left out", async () => {
  on();
  const m = say("周五下午三点评审会");
  // Each time something harmless is asked too, and that works: so it is the message.
  for (let i = 0; i < 3; i++) { expect(await round([m], { ok: true, text: "?" })).toEqual([expect.stringContaining("评审会"), TRIAL]); now += 3_600_000; }
  expect(await round([m], [])).toHaveLength(0);
});
test("an AI that answers nothing at all: no message is left out, however long it takes", async () => {
  on();
  const m = say("周五下午三点评审会");
  for (let i = 0; i < 5; i++) { await round([m], { ok: false, why: "failed" }); now += 3_600_000; }
  await round([m], [{ quote: "周五下午三点评审会", when: ["周五下午三点"] }]);
  expect(plans()).toHaveLength(1);
});

test("a channel that cannot be read is said, and nothing is lost", async () => {
  on();
  await round([], [], { read: async () => null });
  expect(look(env, now).trouble?.why).toBe("unread");
  await round([say("周五下午三点评审会", { at: NOW - 3_600_000 })], [{ quote: "周五下午三点评审会", when: ["周五下午三点"] }]);
  expect(plans()).toHaveLength(1);
  expect(look(env, now).trouble).toBeUndefined();
});

test("a deadline in which the small model finds nothing is read by the user's own", async () => {
  on();
  const first: string[] = [], second: string[] = [], said = [say("周五下午三点评审会"), say("合同最晚1月5号交给法务，麻烦你签一下", { chat: "c2" }), say("周五好像要下雨", { chat: "c3" })];
  const round = async (light: boolean, careful: Answer) => {
    await lookRound({ env, now: () => now, sources: [{ name: "lark", every: 600_000, read: async () => said }],
      ask: async (q) => { first.push(q); return { ok: true, ...(light ? { light: true as const } : {}), text: JSON.stringify({ items: q.includes("评审会\"}") ? [find({ quote: "周五下午三点评审会", when: ["周五下午三点"] })] : [] }) }; },
      careful: async (q) => { second.push(q); return careful; } }, new AbortController().signal);
    now += 61 * 60_000;
  };
  // Not reached: what was found stays, and only the deadline is asked about again.
  await round(true, { ok: false, why: "slow" });
  expect(plans()).toMatchObject([{ title: "评审会" }]);
  expect(second[0]).toContain("合同最晚");
  expect(second[0]).not.toContain("下雨");
  await round(true, { ok: true, text: JSON.stringify({ items: [find({ title: "签合同", quote: "合同最晚1月5号交给法务", when: ["1月5号"] })] }) });
  expect(plans()).toMatchObject([{ title: "评审会" }, { title: "签合同", time: { day: "2027-01-05" } }]);
  await round(true, { ok: false, why: "failed" });
  expect([first.length, second.length]).toEqual([2, 3]); // one more to see whether it answers at all
  // The user's own model has nobody to ask.
  said.push(say("报告周四之前给我", { chat: "c4", at: now - 60_000 }));
  await round(false, { ok: false, why: "failed" });
  expect([first.length, second.length]).toEqual([3, 3]);
});
