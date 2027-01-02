// What a session waits for: noted once, answered with one press, brought back after a compaction, and with a free hand
// not standing still. All invented.
import { afterEach, beforeEach, expect, setSystemTime, spyOn, test } from "bun:test";
import { chatDay, countWait } from "../src/wait-stats.ts";
import { compareWake } from "../src/wake-receipts.ts";
import { updateState } from "../src/wake.ts";
import { join } from "node:path";
import { finish, items, put, unasked } from "../src/platforms/lark/board.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { ask, decide, openAsks, pollAsks, type Ask } from "../src/platforms/lark/oncall-ask.ts";
import { active, FREE, type Mandate } from "../src/platforms/lark/oncall-mandate.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { AHEAD_MS, bringBack, wait } from "../src/platforms/lark/wait.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const ME = "ou_me", S = "claude-aaaa0001", OTHER = "claude-bbbb0002", MIN = 60_000, DIR = "/work/shop";
const before = { ocs: process.env.OCS_HOME, lang: process.env.SHIKIGAMI_LANG };
let desk: Desk, T: number, sent: string[], mine: object[], woken: string[][], wake: string | null, out: string[], said: { mockRestore(): void };
const stored = () => desk.db.query("select v from local where k glob 'ask:*' order by rowid").all().map((r) => JSON.parse((r as { v: string }).v) as Ask);
const run = (args: string[], me = S, at = Date.now(), live: string[] | null = [S]) => wait(desk, args, () => me, { at, dir: DIR, live: async () => live && new Set(live) });
const MAIL = ["邮件标题用哪一句", "--for", "me", "--option", "本周更新", "--option", "周五见", "--recommend", "B", "--then", "把标题写进草稿"], UNDO = ["--undo", "改回原来的标题"];
const free = (at = Date.now()) => desk.set("mandate:" + FREE, { id: FREE, owner: "", with: [], text: "", by: ME, at, until: at + 90 * 86_400_000, did: [] } satisfies Mandate);
const later = (ms: number) => { setSystemTime(new Date(Date.now() + ms)); return Date.now(); };
beforeEach(() => {
  setSystemTime(new Date(2026, 11, 24, 12));
  T = Date.now();
  process.env.OCS_HOME = tempDir("wait-ocs-"); process.env.SHIKIGAMI_LANG = "zh";
  sent = []; mine = []; woken = []; out = []; wake = '{"stored":true,"wake":"delivered","exit":0}';
  said = spyOn(console, "log").mockImplementation((...x: unknown[]) => { out.push(x.join(" ")); });
  const api = new OncallApi(ME);
  api.identity = () => ME;
  api.self = async () => mine as never;
  api.get = async (...args: string[]) => {
    if (args[1] === "reactions") return { items: [] };
    sent.push(args[args.indexOf("--text") + 1]!);
    return { message_id: "om_ask" + sent.length };
  };
  desk = new Desk(api, join(tempDir("wait-"), "oncall"));
  desk.set("plan", { owner: ME, epoch: "one", allSince: 0, targets: {}, excluded: [] });
  desk.set("locale", "zh");
  desk.exec = async (...c) => { if (c[0] === "ocs") { woken.push(c); return wake; } return ""; };
});
afterEach(() => {
  setSystemTime(); said.mockRestore(); desk.db.close();
  if (before.ocs === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before.ocs;
  if (before.lang === undefined) delete process.env.SHIKIGAMI_LANG; else process.env.SHIKIGAMI_LANG = before.lang;
});

test("one command notes it and asks the user, with the choices; a letter answers it and the session hears what it noted", async () => {
  await run(MAIL);
  expect(items(desk)).toMatchObject([{ what: "邮件标题用哪一句", waits: "me", next: "把标题写进草稿", owner: S, dir: DIR }]);
  await pollAsks(desk, later(4 * MIN));
  expect(sent).toHaveLength(1);
  expect(sent[0]).toContain("A. 本周更新");
  expect(sent[0]).toContain("B. 周五见");
  mine = [{ message_id: "om_r", reply_to: "om_ask1", msg_type: "text", content: "A", sender: { id: ME } }];
  await pollAsks(desk, later(MIN));
  expect(stored()).toMatchObject([{ state: "words", picked: 0, told: true }]);
  expect(woken).toHaveLength(1);
  expect(woken[0]!.at(-1)).toContain("用户选了 A. 本周更新");
  expect(woken[0]!.at(-1)).toContain("把标题写进草稿");
  expect(items(desk)[0]!.waits).toBeUndefined(); // the session ticks it off when it is done
});

test("the same matter is not noted and not asked twice, whether it still waits or was answered", async () => {
  await run(MAIL);
  await run(["邮件的标题用哪一句", ...MAIL.slice(1)], S, later(3 * 60 * MIN));
  expect(items(desk)).toHaveLength(1);
  expect(stored()).toHaveLength(1);
  expect(out.at(-1)).toContain("3 小时");
  decide(desk, stored()[0]!.id, "yes", "tab");
  expect(stored()[0]).toMatchObject({ state: "yes", picked: 1 });
  finish(desk, items(desk)[0]!.id);
  await run(MAIL);
  expect(stored()).toHaveLength(1);
  expect(out.at(-1)).toContain("B. 周五见");
  await run([...MAIL, "--again"]);
  expect(openAsks(desk)).toHaveLength(1);
});

test("with a free hand it goes on after 30 minutes with what it advised, and the user can still change it", async () => {
  free();
  await run([...MAIL, ...UNDO]);
  await pollAsks(desk, later(AHEAD_MS - MIN));
  expect(woken).toEqual([]);
  await pollAsks(desk, later(2 * MIN));
  expect(sent).toEqual([]); // nothing rings
  expect(woken).toHaveLength(1);
  expect(woken[0]!.at(-1)).toContain("B. 周五见");
  expect(woken[0]!.at(-1)).toContain("这不是用户的答复");
  expect(openAsks(desk)).toMatchObject([{ wait: { took: { best: 1 } } }]);
  expect(active(desk)[0]!.did).toMatchObject([{ by: S, undo: "改回原来的标题" }]);
  await pollAsks(desk, later(AHEAD_MS));
  expect(woken).toHaveLength(1);
  decide(desk, stored()[0]!.id, "words", "tab", "A");
  await pollAsks(desk, later(MIN));
  expect(woken).toHaveLength(2);
  expect(woken[1]!.at(-1)).toContain("用户选了 A. 本周更新");
  expect(woken[1]!.at(-1)).toContain("改回原来的标题");
});
test("choosing what it did already wakes nobody", async () => {
  free();
  await run([...MAIL, ...UNDO]);
  await pollAsks(desk, later(AHEAD_MS + MIN));
  decide(desk, stored()[0]!.id, "words", "tab", "B");
  await pollAsks(desk, later(MIN));
  expect(woken).toHaveLength(1);
});
test("it waits for ever without a free hand, without a way back, without advice, and with what is a risk", async () => {
  await run([...MAIL, ...UNDO]);
  free();
  await run(["标语的颜色", "--for", "me", "--option", "红", "--option", "蓝", "--recommend", "A", "--then", "画图"]);
  await run(["午饭订哪家", "--for", "me", "--option", "面馆", "--option", "食堂", "--then", "下单"]);
  await run(["旧表怎么处理", "--for", "me", "--option", "删除生产数据库", "--option", "留着", "--recommend", "A", "--undo", "从备份恢复", "--then", "执行"]);
  desk.set("mandate:" + FREE, null);
  await pollAsks(desk, later(2 * AHEAD_MS));
  expect(woken).toEqual([]);
  free();
  await pollAsks(desk, later(AHEAD_MS + MIN));
  expect(woken.map((w) => w.at(-1)!.includes("周五见"))).toEqual([true]);
  expect(openAsks(desk).filter((a) => a.wait!.took)).toHaveLength(1);
});
test("it does not lapse; what was gone ahead with leaves the list after two weeks, without a word", async () => {
  await run(MAIL);
  await pollAsks(desk, later(20 * 1440 * MIN));
  expect(openAsks(desk)).toHaveLength(1);
  finish(desk, items(desk)[0]!.id);
  free();
  await run([...MAIL, ...UNDO, "--again"]);
  await pollAsks(desk, later(AHEAD_MS + MIN));
  expect(woken).toHaveLength(1);
  await pollAsks(desk, later(15 * 1440 * MIN));
  expect(openAsks(desk)).toEqual([]);
  expect(woken).toHaveLength(1);
});
test("switched off in between, it is asked like any other", async () => {
  free();
  await run([...MAIL, ...UNDO]);
  desk.set("mandate:" + FREE, null);
  await pollAsks(desk, later(AHEAD_MS + MIN));
  await pollAsks(desk, later(4 * MIN));
  expect(woken).toEqual([]);
  expect(sent).toHaveLength(1);
});
test("a message that did not arrive is no start, and is tried again", async () => {
  free(); wake = null;
  await run([...MAIL, ...UNDO]);
  await pollAsks(desk, later(AHEAD_MS + MIN));
  expect(openAsks(desk)[0]!.wait!.took).toBeUndefined();
  expect(active(desk)[0]!.did).toEqual([]);
  wake = '{"stored":true,"wake":"delivered","exit":0}';
  await pollAsks(desk, later(11 * MIN));
  expect(openAsks(desk)[0]!.wait!.took).toBeDefined();
});

test("waiting for somebody else asks the user nothing", async () => {
  await run(["对字段", "--for", "林知夏", "--then", "改脚本", "--chat", "oc_lin"]);
  expect(items(desk)).toMatchObject([{ waits: "林知夏", next: "改脚本", chat: "oc_lin" }]);
  expect(stored()).toEqual([]);
});
test("ticked off, the user is not asked any more and nobody is woken", async () => {
  await run(MAIL);
  await run(["done", items(desk)[0]!.id]);
  await pollAsks(desk, later(5 * MIN));
  expect([items(desk), openAsks(desk), sent.length, woken]).toEqual([[], [], 1, []]); // the message went out before that
  expect(run(["done", "ffff"])).rejects.toThrow();
});
test("after a compaction a session gets its own list back, once", async () => {
  await run(["对字段", "--for", "林知夏", "--then", "改脚本"]);
  await run(["看日志", "--for", "陈安", "--then", "回他"], OTHER);
  let compacted = T - MIN;
  const memory = (o: string) => (o === S ? { size: 1000, compacted, from: 0 } : null);
  await bringBack(desk, later(2 * MIN), memory);
  expect(woken).toEqual([]);
  put(desk, undefined, { owner: S, what: "Draft" });
  compacted = Date.now();
  await bringBack(desk, later(2 * MIN), memory);
  expect(woken).toHaveLength(1);
  expect(woken[0]).toContain(S);
  expect(woken[0]!.at(-1)).toContain("对字段");
  expect(woken[0]!.at(-1)).not.toContain("看日志");
  await bringBack(desk, later(20 * MIN), memory);
  expect(woken).toHaveLength(1);
});
test("what a closed session left is shown to one of the same project, and the answer then comes there", async () => {
  await run(MAIL);
  const id = items(desk)[0]!.id;
  await run([], OTHER, Date.now(), [S, OTHER]);
  expect(out.at(-1)).not.toContain(id);
  expect(run(["take", id], OTHER, Date.now(), [S, OTHER])).rejects.toThrow();
  expect(run(["take", id], OTHER, Date.now(), null)).rejects.toThrow();
  await run([], OTHER, Date.now(), [OTHER]);
  expect(out.at(-1)).toContain(id);
  await run(["take", id], OTHER, Date.now(), [OTHER]);
  expect(items(desk)[0]!.owner).toBe(OTHER);
  decide(desk, stored()[0]!.id, "words", "tab", "A");
  await pollAsks(desk, later(MIN));
  expect(woken[0]).toContain(OTHER);
});
test("what can be looked up is handed back once, and leaves nothing behind", async () => {
  const q = ["配置文件在哪？", "--for", "me", "--then", "改它"];
  expect(run(q)).rejects.toThrow("Not asked yet");
  expect([items(desk), stored()]).toEqual([[], []]);
  await run(q);
  expect(stored()).toHaveLength(1);
});
test("wrong use says how", async () => {
  for (const args of [["x"], ["x", "--for", "me"], [...MAIL.slice(0, 5), "--then", "y"], ["x", "--for", "林知夏", "--option", "a", "--option", "b", "--then", "y"], ["x", "--for", "me", "--undo", "u", "--then", "y"], ["x", "--wat"]]) expect(run(args)).rejects.toThrow("oncall wait");
});
test("a session that noted what it waits for is not listed a second time for stopping", async () => {
  free();
  await run([...MAIL, ...UNDO]);
  const stop = [{ id: S, title: "t", text: "x", at: Date.now() }];
  expect(unasked(desk, stop)).toEqual([]); // its item still waits for the user
  await ask(desk, S, "别的", Date.now());
  expect(unasked(desk, stop)).toEqual([]);
});

test("all waiting after compaction needs no wake", async () => {
  await run(MAIL);
  await bringBack(desk, later(2 * MIN), () => ({ size: 1000, compacted: T + MIN, from: 0 }));
  await bringBack(desk, later(2 * MIN), () => ({ size: 1000, compacted: T + MIN, from: 0 }));
  expect(woken).toHaveLength(0);
  await run(["--stats"]);
  expect(JSON.parse(out.at(-1)!)).toEqual({ chat: { candidates: 0, merged: 0 }, restore: { candidates: 1, allWaiting: 1 } });
  put(desk, undefined, { owner: S, what: "Draft" });
  await bringBack(desk, later(2 * MIN), () => ({ size: 1000, compacted: T + MIN, from: 0 }));
  expect(woken).toHaveLength(1);
});

test("the answer covers the post-compaction list too", async () => {
  await run(MAIL);
  decide(desk, stored()[0]!.id, "yes", "tab", undefined, later(2 * MIN));
  await pollAsks(desk, later(MIN));
  await bringBack(desk, later(2 * MIN), () => ({ size: 1000, compacted: T + MIN, from: 0 }));
  expect(woken).toHaveLength(1);
});

test("weekly stats compare adjacent UTC weeks, including only observed days and actual answers", async () => {
  const day = 86_400_000, end = Math.floor(T / day) * day + 7 * day;
  await run(MAIL);
  await run(MAIL);
  await bringBack(desk, T + 2 * MIN, () => ({ size: 1000, compacted: T + MIN, from: 0 }));
  const id = stored()[0]!.id;
  expect(decide(desk, id, "yes", "tab", undefined, T + 3 * MIN)).toBe(true);
  expect(decide(desk, id, "yes", "tab", undefined, T + 4 * MIN)).toBe(false);
  finish(desk, items(desk)[0]!.id);
  await run(MAIL, S, T + 5 * MIN);
  await run([...MAIL, "--again"], S, T + 6 * MIN);
  decide(desk, openAsks(desk)[0]!.id, "expired", undefined, undefined, T + 7 * MIN);
  for (let i = 14; i >= 1; i--) countWait(desk, end - i * day);
  updateState(process.env, state => {
    for (let i = 20; i >= 0; i--) chatDay(state, end - i * day);
    compareWake(state, true, end - 14 * day);
    compareWake(state, true, end - 7 * day - 1);
    compareWake(state, false, end - 7 * day);
    compareWake(state, true, end);
    expect(Object.keys(state.chatDays!)).toHaveLength(15);
  });
  await run(["--stats", "--weekly"], S, end + MIN);
  const report = JSON.parse(out.at(-1)!);
  expect(report.previous.until).toBe(report.recent.from);
  expect(report.previous.metrics).toMatchObject({ chatCandidates: 2, merged: 2, answers: 0, meanAnswerMs: null });
  expect(report.recent.metrics).toEqual({ chatCandidates: 1, merged: 0, alreadyWaiting: 1, alreadyAnswered: 1,
    userQuestions: null, explicitAgain: null, readyUntold: null, answers: 1, meanAnswerMs: 3 * MIN, restoreCandidates: 1, allWaiting: 1, actualEmptyWakes: null });
  expect(report.delta).toMatchObject({ merged: -2, alreadyAnswered: 1, meanAnswerMs: null, actualEmptyWakes: null });
  expect(out.at(-1)).not.toContain(MAIL[0]!);
  expect(out.at(-1)).not.toContain(S);
});

test("weekly stats do not infer missing days from lifetime totals or another source", async () => {
  const day = 86_400_000;
  updateState(process.env, state => { state.wakeCounts = { candidates: 50, merged: 9 }; });
  for (let i = 14; i > 0; i--) if (i !== 4) countWait(desk, T - i * day);
  await wait(desk, ["--stats", "--weekly"], () => { throw Error("no session"); }, { at: T });
  const report = JSON.parse(out.at(-1)!);
  expect(report.previous.metrics).toMatchObject({ merged: null, allWaiting: 0 });
  expect(report.recent.observedDays).toEqual({ chat: 0, wait: 6 });
  expect(Object.values(report.recent.metrics).every(x => x === null)).toBe(true);
  expect(Object.values(report.delta).every(x => x === null)).toBe(true);
});

test("weekly duration weights each answer equally, even across uneven days", async () => {
  const day = 86_400_000;
  for (let i = 14; i > 0; i--) countWait(desk, T - i * day, row => {
    if (i === 8) { row.answers = 1; row.answerMs = 6000; }
    if (i === 7) { row.answers = 2; row.answerMs = 3000; }
    if (i === 1) { row.answers = 1; row.answerMs = 9000; }
  });
  await run(["--stats", "--weekly"]);
  const report = JSON.parse(out.at(-1)!);
  expect(report.recent.metrics).toMatchObject({ answers: 3, meanAnswerMs: 4000 });
  expect(report.delta).toMatchObject({ answers: 2, meanAnswerMs: -2000 });
});

test("weekly questions exclude blocked duplicates and codes, and pending notifications are snapshots", async () => {
  T = Date.UTC(2026, 11, 24, 12);
  setSystemTime(new Date(T));
  const day = 86_400_000, end = Math.floor(T / day) * day + day;
  const ready = put(desk, undefined, { what: "private", owner: OTHER, back: { to: "private", ready: T - 15 * day } }, T - 15 * day);
  put(desk, undefined, { what: "cancelled", owner: OTHER, back: { to: "private", off: T - 15 * day } }, T - 15 * day);
  for (let i = 14; i >= 1; i--) await bringBack(desk, T - (i - 1) * day, () => null);
  finish(desk, ready.id, T + MIN);
  await run(MAIL);
  await run(MAIL);
  await run([...MAIL, "--again"]);
  await run(["生成绑定码", "--for", "me", "--code", "--then", "生成"]);
  await bringBack(desk, T + 60 * MIN, () => null);
  await run(["--stats", "--weekly"], S, end);
  const report = JSON.parse(out.at(-1)!);
  expect(report.previous.metrics).toMatchObject({ userQuestions: 0, explicitAgain: 0, readyUntold: 1 });
  expect(report.recent.questionDays).toBe(7);
  expect(report.recent.metrics).toMatchObject({ userQuestions: 2, explicitAgain: 1, readyUntold: 0, alreadyWaiting: 1 });
  expect(report.delta).toMatchObject({ userQuestions: 2, explicitAgain: 1, readyUntold: -1 });
  expect(out.at(-1)).not.toContain("private");
});

test("weekly questions on the last day cannot stand in for a missing board poll", async () => {
  const day = 86_400_000, end = Math.floor(T / day) * day + day;
  for (let i = 6; i > 0; i--) await bringBack(desk, T - i * day, () => null);
  await run(MAIL);
  await run(["--stats", "--weekly"], S, end);
  const report = JSON.parse(out.at(-1)!);
  expect(report.recent.metrics).toMatchObject({ userQuestions: 1, explicitAgain: 0, readyUntold: null });
  expect(report.previous.questionDays).toBe(0);
  expect(report.delta).toMatchObject({ userQuestions: null, explicitAgain: null, readyUntold: null });
});
