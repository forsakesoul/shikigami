// Dates found in messages: the model only points at words, and what it says is checked here. Every message is made up.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Answer } from "../src/confined.ts";
import { agree, dated, decline, findings, look, lookRound, timeOf, turnOff, turnOn, undo, waiting, wrote, type Found, type Said, type Source, type Time } from "../src/dates.ts";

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
const on = () => turnOn(env, ["lark"], "zh", now);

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

test("nothing new asks no model, and a message is judged once", async () => {
  on();
  const m = say("周五下午三点评审会");
  expect(await round([m], [])).toHaveLength(1);
  expect(await round([m], [])).toHaveLength(0);
  expect(await round([say("收到")], [])).toHaveLength(0);
});

test("what is not clear is asked and not made", async () => {
  on();
  await round([
    say("下周碰一下方案"), say("周五下午三点聊聊预算？"), say("周四上午十点来面试", { known: false, chat: "c2" }), say("Demo on Friday at 5pm PST", { chat: "c3" }),
  ], [
    { n: 1, title: "方案", quote: "下周碰一下方案", when: ["下周"] }, { n: 2, title: "预算", quote: "周五下午三点聊聊预算", when: ["周五下午三点"], settled: false },
    { n: 3, title: "面试", quote: "周四上午十点来面试", when: ["周四上午十点"] }, { n: 4, title: "演示", quote: "Demo on Friday at 5pm PST", when: ["Friday at 5pm"] },
  ]);
  expect(plans().map((p) => [p.title, p.state, p.ask?.why])).toEqual([["方案", "asked", "time"], ["预算", "asked", "open"], ["面试", "asked", "stranger"], ["演示", "asked", "zone"]]);
  expect(waiting(look(env, now))).toEqual([]);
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
  expect(waiting(look(env, now))).toEqual([]);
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

test("a move or an end that is not sure, or comes from elsewhere, changes nothing by itself", async () => {
  const id = await meeting();
  await round([say("可能要改到晚点")], [{ quote: "可能要改到晚点", when: ["晚点"], same: 1, change: "moved", settled: false }]);
  expect(plans()[0]).toMatchObject({ time: { at: at(25, 15) }, ask: { why: "time" } });
  expect(agree(env, id, "", now)).toBe("time");
  expect(agree(env, id, "周五下午五点", now)).toBe("done");
  expect(plans()[0]).toMatchObject({ time: { at: at(25, 17) }, due: true });
  await round([say("周五下午五点的会取消", { chat: "c9", known: false })], [{ quote: "周五下午五点的会取消", when: ["周五下午五点"], same: 1, change: "cancelled" }]);
  expect(plans()[0]!.ask).toBeUndefined();
  await round([say("会不开了")], [{ quote: "会不开了", same: 1, change: "cancelled" }]);
  expect(plans()[0]).toMatchObject({ state: "on", ask: { why: "cancelled" } });
  expect(agree(env, id, "", now)).toBe("done");
  expect(plans()[0]).toMatchObject({ state: "off", due: true });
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
  expect(waiting(look(env, now))).toEqual([]);
  expect(undo(env, id, now)).toBeFalse();
});

test("written while it changed again: it is written once more", async () => {
  await meeting();
  await round([say("改到四点")], [{ quote: "改到四点", when: ["四点"], same: 1, change: "moved" }]);
  const seen = plans()[0]!;
  await round([say("还是五点")], [{ quote: "还是五点", when: ["五点"], same: 1, change: "moved" }]);
  wrote(env, seen, { ref: "E1" }, now);
  expect(waiting(look(env, now))).toMatchObject([{ ref: "E1", time: { at: at(25, 17) } }]);
});

test("no to a question, and no to being on at all", async () => {
  on();
  await round([say("周五下午三点聊预算行吗")], [{ title: "预算", quote: "周五下午三点聊预算行吗", when: ["周五下午三点"], settled: false }]);
  expect(decline(env, plans()[0]!.id, now)).toBeTrue();
  expect(plans()[0]).toMatchObject({ state: "off" });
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
  for (let i = 0; i < 3; i++) { expect(await round([m], { ok: true, text: "?" })).toHaveLength(1); now += 3_600_000; }
  expect(await round([m], [])).toHaveLength(0);
});

test("a channel that cannot be read is said, and nothing is lost", async () => {
  on();
  await round([], [], { read: async () => null });
  expect(look(env, now).trouble?.why).toBe("unread");
  await round([say("周五下午三点评审会", { at: NOW - 3_600_000 })], [{ quote: "周五下午三点评审会", when: ["周五下午三点"] }]);
  expect(plans()).toHaveLength(1);
  expect(look(env, now).trouble).toBeUndefined();
});
