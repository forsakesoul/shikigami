// A colleague's own words about their leave: noted when they are clear, without the reason, told, written as whole days, and undone for good. Every name and message is made up.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { join } from "node:path";
import { calendarRound, type Calendar } from "../src/calendar.ts";
import { change, dated, look, lookRound, setPlace, turnOn, undo, waiting, type Entry, type Found, type Said } from "../src/dates.ts";
import { endLeave, heardDays, heardLeaves, leaves, setLeave } from "../src/platforms/lark/away.ts";
import { notices } from "../src/platforms/lark/notify.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { datesPage } from "../src/platforms/oncall-dates.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const NOW = new Date(2026, 11, 29, 12).getTime(), LIN = "ou_lin"; // a Tuesday
let desk: Desk, env: NodeJS.ProcessEnv, now: number, n: number;
beforeEach(() => {
  setSystemTime(NOW);
  now = NOW; n = 0;
  const home = tempDir("heard-");
  env = { SHIKIGAMI_HOME: home, OCS_HOME: home };
  const api = new OncallApi("ou_me");
  api.identity = () => "ou_me";
  desk = new Desk(api, join(home, "oncall"));
  desk.set("plan", { owner: "ou_me", epoch: "one", allSince: 0, targets: {}, excluded: [] });
  desk.set("locale", "zh");
  turnOn(env, ["lark"], "zh", now);
  change(env, now, (s) => { setPlace(s, "far", now); s.reach = true; });
});
afterEach(() => { setSystemTime(); desk.db.close(); });

const say = (text: string, more: Partial<Said> = {}): Said => ({ source: "lark", chat: "g1", id: "m" + ++n, at: now - 60_000, who: "林知夏", by: LIN, text, where: "账务组", mine: false, known: true, direct: false, ...more });
/** What a model answers that believes everything. */
async function hear(said: Said, when: string[], more: Partial<Found> = {}): Promise<void> {
  const f: Found = { n: 1, title: "休假", quote: said.text, when, settled: true, mine: false, same: null, change: "none", leave: true, ...more };
  await lookRound({ env, now: () => now, days: heardDays, sources: [{ name: "lark", every: 600_000, read: async () => [said] }], ask: async () => ({ ok: true, text: JSON.stringify({ items: [f] }) }) }, new AbortController().signal);
  now += 11 * 60_000;
}
const plans = () => look(env, now).plans;
const spans = () => plans().filter((p) => p.state === "on").map((p) => p.time);
const noted = () => leaves(desk.db, now).map((l) => [l.who, l.from, l.to]);
const follow = () => heardLeaves(desk, env, now);

test("what they say of themselves with clear days is noted, without the reason and the words", async () => {
  for (const [text, when, from, to] of [
    ["我下周一到周三请病假，去医院复查", ["下周一到周三"], "2027-01-04", "2027-01-06"], ["明天请假", ["明天"], "2026-12-30", undefined], ["我从12月30日开始休年假，到1月5日", ["12月30日", "到1月5日"], "2026-12-30", "2027-01-05"],
    ["I'm on leave next week", ["next week"], "2027-01-04", "2027-01-10"], ["私は来週休みます、休暇です", ["来週"], "2027-01-04", "2027-01-10"], ["Estoy de vacaciones hasta el 5 de enero", ["hasta el 5 de enero"], "2026-12-29", "2027-01-05"],
    ["[AI 代发，本人已确认] 我 12月30日 – 1月5日休假", ["12月30日 – 1月5日"], "2026-12-30", "2027-01-05"],
  ] as [string, string[], string, string | undefined][]) {
    expect([text, dated(text)]).toEqual([text, true]);
    await hear(say(text), when);
    expect([text, spans()]).toEqual([text, [{ day: from, ...(to ? { to } : {}) }]]);
    const kept = JSON.stringify(look(env, now));
    for (const word of ["病", "医院", "复查", text]) expect(kept).not.toContain(word);
    change(env, now, (s) => { s.plans = []; });
  }
});

test("nothing is noted that is about others, not certain, not whole days, without days, or not from a colleague", async () => {
  const no: [Said, string[], Partial<Found>?][] = [
    [say("顾言下周请假"), ["下周"]], [say("他明天请假"), ["明天"]], [say("我听说顾言下周请假"), ["下周"]], [say("我可能下周请假"), ["下周"]], [say("我下周想请假"), ["下周"]], [say("我下周请假可以吗？"), ["下周"]], [say("我明天下午请假"), ["明天"]],
    [say("我明天请假半天"), ["明天"]], [say("我明天不请假了"), ["明天"]], [say("我要请假"), []], [say("我从明天开始请假"), ["明天开始"]], [say("我上周请假了，明天给你"), ["上周"]], [say("我明天休假"), ["明天"], { settled: false }], [say("我明天休假"), ["后天"]],
    [say("我明天休假", { mine: true }), ["明天"]], [say("我明天休假", { aside: true }), ["明天"]], [say("我明天休假", { known: false }), ["明天"]], [say("我明天休假", { by: undefined }), ["明天"]], [say("[休假到 1/5 · AI 代答] 我明天休假"), ["明天"]], [say("我明天上线"), ["明天"]],
  ];
  for (const [said, when, more] of no) { await hear(said, when, more); expect([said.text, plans()]).toEqual([said.text, []]); }
});

test("sessions leave them alone, the user is told once, and undone stays undone", async () => {
  await hear(say("我明天到1月5日休假"), ["明天到1月5日"]);
  await follow(); await follow();
  expect(noted()).toEqual([[LIN, "2026-12-30", "2027-01-05"]]);
  expect(notices(desk).map((x) => x.text)).toEqual(["林知夏 12月30日 – 1月5日休假，TA 自己在「账务组」里说的。这段时间会话不找 TA。不对就到「日程」页撤销。"]);
  undo(env, plans()[0]!.id, now); await follow();
  expect(noted()).toEqual([]);
  await hear(say("提醒一下，我明天到1月5日休假"), ["明天到1月5日"]); await follow();
  expect([noted(), spans()]).toEqual([[], []]);
  expect(notices(desk)).toHaveLength(1);
});

test("other days and a leave that is off are followed, if they say so themselves", async () => {
  await hear(say("我1月4日到1月6日休假"), ["1月4日到1月6日"]); await follow();
  await hear(say("我1月4日到1月8日休假"), ["1月4日到1月8日"]); await follow();
  expect(noted()).toEqual([[LIN, "2027-01-04", "2027-01-08"]]);
  expect(plans()).toHaveLength(1);
  await hear(say("他不休假了", { who: "顾言", by: "ou_gu" }), [], { change: "cancelled" }); await follow();
  expect(noted()).toHaveLength(1);
  await hear(say("我不休假了"), [], { change: "cancelled" }); await follow();
  expect([noted(), spans()]).toEqual([[], []]);
  // The user knows better, and brings it back.
  undo(env, plans()[0]!.id, now); await follow();
  expect([noted().length, spans().length]).toEqual([1, 1]);
});

test("what the user noted is theirs; what they end or change counts here too", async () => {
  setLeave(desk, LIN, "林知夏", { from: "2026-12-29", to: "2027-01-05" }, "", now);
  await hear(say("我1月4日休假"), ["1月4日"]); await follow();
  expect([noted(), spans(), notices(desk)]).toEqual([[[LIN, "2026-12-29", "2027-01-05"]], [], []]);
  endLeave(desk, LIN); change(env, now, (s) => { s.plans = []; });
  await hear(say("我明天到1月5日休假"), ["明天到1月5日"]); await follow();
  setLeave(desk, LIN, "林知夏", { from: "2026-12-30", to: "2027-01-07" }, "", now); await follow();
  expect(spans()).toEqual([{ day: "2026-12-30", to: "2027-01-07" }]);
  endLeave(desk, LIN); await follow();
  expect(spans()).toEqual([]);
  // One that cannot be noted does not hold up the others.
  await hear(say("我2028年3月1日休假"), ["2028年3月1日"]); await hear(say("我明天休假", { who: "顾言", by: "ou_gu" }), ["明天"]); await follow();
  expect(noted()).toEqual([["ou_gu", "2026-12-30", "2026-12-30"]]);
});

test("it is written as whole days into the calendar in Lark only, moved and taken out; the page has no quote", async () => {
  const rows = new Map<string, Entry>();
  const calendar: Calendar = { may: async () => {}, make: async () => "book", there: async () => true, find: async () => undefined, busy: async () => { throw Error("a leave overlaps with nothing"); },
    read: async (_, id) => { const e = rows.get(id); return e && { ...e, mark: JSON.stringify(e) }; }, add: async (_, __, e) => { rows.set("e1", e); return "e1"; }, alter: async (_, id, e) => { rows.set(id, e); }, remove: async (_, id) => { rows.delete(id); } };
  const round = async () => { await follow(); await calendarRound({ env, now: () => now, calendar: () => calendar, note: () => "林知夏 · 账务组" }); now += 11 * 60_000; };
  const day = (m: number, d: number) => new Date(2027, m - 1, d).getTime();
  await hear(say("我1月4日到1月6日休假"), ["1月4日到1月6日"]); await round();
  expect([...rows.values()]).toMatchObject([{ title: "林知夏休假", whole: true, at: day(1, 4), end: day(1, 7) }]);
  await hear(say("我1月4日到1月8日休假"), ["1月4日到1月8日"]); await round();
  expect([...rows.values()]).toMatchObject([{ at: day(1, 4), end: day(1, 9) }]);
  const page = datesPage(env, () => null, () => now);
  expect(page.view()).toMatchObject({ made: [{ title: "林知夏休假", day: "2027-01-04", to: "2027-01-08", quote: "", waiting: false }], write: [], move: [] });
  await page.act("dt-undo", plans()[0]!.id, "", "zh"); await round();
  expect(rows.size).toBe(0);
  // With the calendar of the Mac it is noted among the people only.
  change(env, now, (s) => { setPlace(s, "mac", now); s.plans = []; });
  await hear(say("我1月11日休假"), ["1月11日"]); await round();
  expect([rows.size, noted().length, waiting(look(env, now), now).length]).toEqual([0, 1, 0]);
});

test("it is noted without Lark too, from an app that on-call answers in", async () => {
  desk.set("plan", null); desk.set("prepared", now);
  await hear(say("我明天到1月5日休假", { source: "dingtalk", by: "dingtalk:openLin001", direct: true }), ["明天到1月5日"]); await follow();
  expect(noted()).toEqual([["dingtalk:openLin001", "2026-12-30", "2027-01-05"]]);
  expect(notices(desk)).toHaveLength(1);
});
