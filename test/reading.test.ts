// The state of the reading in each chat app, going on after a stop, and what the user is asked. All invented.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { setTrait } from "../src/platforms/lark/card.ts";
import { asked, askMore, ASKS_A_DAY, befriend, FIRST_A_DAY } from "../src/platforms/lark/friends.ts";
import { learning, minutes, start, stop } from "../src/platforms/lark/know.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { doubts, readings, skipDoubt } from "../src/platforms/lark/reading.ts";
import { sweep } from "../src/platforms/lark/sweep.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const NOW = Date.parse("2026-12-31T03:00:00Z"), MIN = 60_000, plan = (owner: string) => ({ owner, epoch: "one", allSince: 0, targets: {}, excluded: [] });
let main: Desk, beside: Desk[];
const connect = (app: string) => { const d = new Desk(undefined, tempDir("reading-" + app + "-")); Object.assign(d, { app }); d.set("plan", plan("me_" + app)); main.others.push(d); beside.push(d); return d; };
const row = (app: string, now = NOW) => readings(main, now).find((r) => r.app === app)!;
const job = (n: number) => ({ chat: "oc_" + n, name: "群" + n, since: 0 });
beforeEach(() => { beside = []; main = new Desk(undefined, tempDir("reading-")); main.set("locale", "zh"); });
afterEach(() => { for (const d of [main, ...beside]) d.db.close(); });

test("only connected apps have a row, also without Lark", () => {
  expect(readings(main, NOW)).toEqual([]);
  connect("wechat"); connect("telegram");
  expect(readings(main, NOW).map((r) => [r.app, r.state, r.why])).toEqual([["wechat", "off", "never"], ["telegram", "off", "never"]]);
});
test("a hidden app says so, also once it is not connected any more, and has no questions", () => {
  connect("telegram");
  sweep(main, true, NOW, "telegram");
  main.set("people-hidden", ["telegram", "slack"]);
  expect(readings(main, NOW)).toEqual([{ app: "telegram", on: false, state: "off", why: "hidden" }, { app: "slack", on: false, state: "off", why: "hidden" }]);
  main.set("people-hidden", []);
  expect(readings(main, NOW).map((r) => [r.app, r.on])).toEqual([["telegram", true]]);
});
test("Lark: reading, waiting with the time, paused, done", () => {
  main.set("plan", plan("ou_me"));
  expect(row("lark")).toMatchObject({ state: "off", why: "never", on: false });
  start(main, NOW);
  expect(row("lark")).toEqual({ app: "lark", on: true, state: "read" });
  main.set("know", { ...learning(main), at: NOW, total: 5, queue: [job(4), job(5)] });
  expect(row("lark")).toMatchObject({ state: "read", done: 3, total: 5, of: "chats" });
  main.set("know", { ...learning(main), wait: NOW + 5 * MIN });
  main.set("know", { ...learning(main), wait: Date.now() + 5 * MIN });
  expect(row("lark")).toMatchObject({ state: "wait", why: "busy", next: learning(main).wait });
  main.set("paused", { groups: [] });
  expect(row("lark")).toMatchObject({ state: "off", why: "paused", on: true });
  main.set("paused", null);
  main.set("know", { ...learning(main), wait: undefined, queue: [], trouble: { why: "quota", at: NOW } });
  expect(row("lark")).toMatchObject({ state: "off", why: "quota" });
  main.set("know", { ...learning(main), trouble: undefined });
  expect(row("lark")).toMatchObject({ state: "done", last: NOW });
});
test("stopped and started again it goes on with the chats that were left", () => {
  main.set("plan", plan("ou_me"));
  main.agent = () => ({});
  start(main, NOW);
  main.set("know", { ...learning(main), at: NOW, total: 4, queue: [job(3), job(4)], run: { id: "r", until: NOW + MIN, job: job(2), upTo: 1, people: {}, lines: [] } });
  stop(main);
  expect(row("lark")).toMatchObject({ on: false, state: "off", why: "closed", done: 1, total: 4 });
  start(main, NOW + MIN);
  expect(learning(main).queue.map((j) => j.chat)).toEqual(["oc_2", "oc_3", "oc_4"]);
  expect(row("lark")).toMatchObject({ state: "read", done: 1, total: 4 });
});
test("the time that is left is only told once there is a pace", () => {
  expect(minutes(undefined, 9)).toBeUndefined();
  expect(minutes([0, MIN, 2 * MIN], 9)).toBeUndefined();
  expect(minutes([0, 1, 2, 3, 4, 5].map((n) => n * 2 * MIN), 9)).toBe(18);
});
test("every app beside Lark keeps its own progress over a stop, and tells whom the user named", () => {
  connect("wechat"); const tg = connect("telegram");
  sweep(main, true, NOW);
  main.set("sweep", { ...main.get<object>("sweep")!, owner: "me_wechat", total: 10, left: Array.from({ length: 7 }, (_, n) => ({ chat: "wx" + n, name: "", group: false, at: 1 })) });
  sweep(main, false, NOW);
  expect(row("wechat")).toMatchObject({ state: "off", why: "closed", done: 3, total: 10 });
  sweep(main, true, NOW);
  expect(row("wechat")).toMatchObject({ state: "read", done: 3, total: 10, of: "chats" });
  befriend(main, { key: "telegram:7", chat: "7", name: "小林" }, true, NOW);
  expect(row("telegram")).toEqual({ app: "telegram", on: false, named: 1, state: "off", why: "never" });
  sweep(main, true, NOW, "telegram");
  expect(row("telegram")).toMatchObject({ on: true, state: "read" });
  tg.set("error", "closed");
  expect(row("telegram")).toMatchObject({ state: "wait", why: "unread" });
  sweep(main, false, NOW, "telegram");
  expect([row("telegram").on, row("wechat").on]).toEqual([false, true]);
});
test("asked is only whom somebody reports to, where that was read twice or two ways, and not again after a shrug", () => {
  const boss = (who: string, to: string, seen: number, id = who + to) => main.set("trait:" + id, { id, who, name: who.slice(3), what: "boss", text: to.slice(3), to, by: "read", state: "on", first: NOW, last: NOW, seen });
  boss("ou_a", "ou_z", 2); boss("ou_b", "ou_z", 3); boss("ou_c", "ou_z", 4); boss("ou_c", "ou_y", 3); boss("ou_d", "ou_z", 1);
  main.set("trait:t", { id: "t", who: "ou_e", name: "e", what: "title", text: "测试", by: "read", state: "on", first: NOW, last: NOW, seen: 2 });
  expect(doubts(main, NOW).map((d) => [d.key, d.split])).toEqual([["ou_a", undefined], ["ou_c", true]]);
  skipDoubt(main, "ou_a", "ou_z");
  expect(doubts(main, NOW).map((d) => d.key)).toEqual(["ou_c"]);
  setTrait(main, "ou_c", "c", "boss", "z", NOW, "ou_z");
  expect(doubts(main, NOW)).toEqual([]);
});
test("the row of a count tells how many are on the page, and the row of the AI whom it reads and what more there is", () => {
  connect("wechat");
  sweep(main, true, NOW);
  const put = (c: object) => main.set("sweep", { ...main.get<object>("sweep")!, owner: "me_wechat", ...c });
  main.set("met:wechat:wx_a", { who: "wechat:wx_a", name: "林秋", chats: ["wechat:wx_a"], direct: true, last: NOW, groups: {} });
  put({ total: 10, left: Array.from({ length: 7 }, (_, n) => ({ chat: "wx" + n, name: "", group: false, at: 1 })), oldest: new Date(2026, 8, 6, 12).getTime() });
  expect(row("wechat")).toEqual({ app: "wechat", on: true, state: "read", done: 3, total: 10, of: "chats", shown: 1, since: "2026-09-06" });
  // The AI is out of order, and counting does not need it.
  const list = [{ key: "wechat:wx_a", chat: "wx_a", name: "林秋", since: 1, auto: true }];
  main.set("friends", { list, trouble: { why: "quota", at: NOW } });
  expect(row("wechat")).toMatchObject({ state: "read", done: 3 });
  put({ left: undefined, top: ["wechat:wx_a"], more: 12 });
  expect(row("wechat")).toMatchObject({ state: "off", why: "quota" });
  main.set("friends", { list, run: { id: "r", key: "wechat:wx_a", until: NOW + MIN, upTo: 1, mine: [], lines: 0 } });
  expect(row("wechat")).toMatchObject({ state: "read", now: "林秋", more: 12, done: 0, total: 1, of: "people" });
  main.set("friends", { list });
  // The first pass has its own questions, once the user agreed to that. Before, it shares those of the day.
  for (let i = 0; i < FIRST_A_DAY; i++) asked(main, NOW, false, true);
  expect(row("wechat")).toMatchObject({ state: "wait", why: "today", next: NOW + 24 * 60 * MIN });
  expect(row("wechat").asks).toBeUndefined();
  put({ fast: undefined, more: undefined });
  expect(row("wechat")).toMatchObject({ state: "read", asks: 1 });
  for (let i = 0; i < ASKS_A_DAY; i++) asked(main, NOW);
  expect(row("wechat")).toMatchObject({ state: "wait", why: "today", asks: 1, next: NOW + 24 * 60 * MIN });
  expect(askMore(main, NOW)).toBe(true);
  expect(row("wechat")).toMatchObject({ state: "read" });
});
