// Going back through the last year of chats: bounded, resumable, and never against what newer messages show. All invented.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { join } from "node:path";
import { cardOf, traitsIn } from "../src/platforms/lark/card.ts";
import type { LarkMessage } from "../src/platforms/lark/chat.ts";
import { facts, know, learn, learning, likely, reach, stale, start, stop, usable, type Fact, type Reader } from "../src/platforms/lark/know.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const ME = "ou_me", QING = "ou_qing", HOUR = 3_600_000, DAY = 24 * HOUR, NOW = Date.parse("2026-12-20T10:00:00Z");
const before = process.env.OCS_HOME, print = console.log;
let desk: Desk, all: LarkMessage[], prompts: string[], listed: [number, number | undefined][], answer: (prompt: string) => object, broken: boolean, out: string[];
/** Somebody writes `text` in `chat`, so many days ago. */
const say = (ago: number, text: string, chat = "oc_a", from = QING, minute = 0) => all.push({ message_id: "om_" + all.length, chat_id: chat, msg_type: "text", content: text, time: NOW - ago * DAY + minute * 60_000, create_time: String(NOW - ago * DAY + minute * 60_000), sender: { id: from, name: from.slice(3), sender_type: "user" } } as unknown as LarkMessage);
const time = (m: LarkMessage) => Number((m as { create_time?: string }).create_time);
const reader: Reader = {
  chats: async (since, to) => {
    listed.push([since, to]);
    if (broken) throw Error("Lark is away");
    return [...new Set(all.filter((m) => time(m) >= since && time(m) <= (to ?? Infinity)).map((m) => String(m.chat_id)))].map((chat) => ({ chat, name: chat }));
  },
  read: async (chat, since, to) => all.filter((m) => m.chat_id === chat && time(m) >= since && time(m) <= (to ?? Infinity)).sort((a, b) => time(b) - time(a)).slice(0, 300),
  agent: () => false,
};
beforeEach(() => {
  process.env.OCS_HOME = tempDir("history-ocs-");
  all = []; prompts = []; listed = []; broken = false; answer = () => ({}); out = [];
  console.log = (x: string) => { out.push(x); };
  const api = new OncallApi(ME);
  api.identity = () => ME;
  api.get = async () => ({ users: [] });
  desk = new Desk(api, join(tempDir("history-"), "oncall"));
  desk.set("plan", { owner: ME, epoch: "one", allSince: 0, targets: {}, excluded: [] });
  desk.set("locale", "zh");
  desk.agent = (...a) => {
    if (a[0] === "spawn") { prompts.push(a.at(-1)!); return { id: a[a.indexOf("--run-id") + 1] }; }
    return { id: a[1], state: "ended", code: 0, residual: false, reply: JSON.stringify(answer(prompts.at(-1)!)) };
  };
});
afterEach(() => { console.log = print; desk.db.close(); if (before === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before; });
const steps = async (n: number, now = NOW) => { for (let i = 0; i < n; i++) await learn(desk, reader, now); };
const week = (ago: number, text: string, chat = "oc_a") => { for (let i = 0; i < 7; i++) say(ago, text + " " + i, chat, i % 3 ? QING : ME, i); };
/** The number of the first line somebody else wrote, and their key. */
const them = (prompt: string) => ({ who: prompt.includes('"p1":"qing"') ? "p1" : "p2", proof: [2] });

test("the last 30 days only, until the user wants the year", async () => {
  week(5, "Heron 登录"); week(100, "Heron 支付");
  start(desk, NOW);
  await steps(20);
  expect(prompts).toHaveLength(1);
  expect(reach(desk)).toBeNull();
  await know(desk, ["back"], NOW);
  await steps(60);
  expect(prompts).toHaveLength(2);
  expect(prompts[1]).toContain("Heron 支付 6");
  expect(prompts[1]).not.toContain("Heron 登录");
  expect(reach(desk)).toMatchObject({ whole: true });
  // Month by month without a gap, and no further than a year.
  const back = listed.slice(1);
  back.slice(1).forEach(([, to], i) => expect(to).toBe(back[i]![0]));
  expect(back.at(-1)![0]).toBe(NOW - 365 * DAY);
  const calls = listed.length;
  await steps(5);
  expect(listed).toHaveLength(calls); // once is enough
  expect(desk.get<number>("learned:oc_a")).toBe(NOW - 5 * DAY + 6 * 60_000); // where new messages go on is left alone
  stop(desk);
  await expect(know(desk, ["back"], NOW)).rejects.toThrow("off");
});

test("somebody who had a project all year is known by it, also after a quiet spell; what ended in spring is earlier work", async () => {
  for (const ago of [300, 260, 220, 180, 140, 100]) week(ago, "Heron 登录我来");
  for (const ago of [310, 290]) week(ago, "Swift 我来", "oc_b");
  answer = (p) => ({ facts: [{ who: them(p).who, kind: "role", project: p.includes("Swift 我来") ? "Swift" : "Heron", area: "backend", module: null, text: "", proof: [2] }] });
  start(desk, NOW);
  await know(desk, ["back"], NOW);
  await steps(90);
  const heron = facts(desk).find((f) => f.project === "Heron")!, swift = facts(desk).find((f) => f.project === "Swift")!;
  expect(heron).toMatchObject({ seen: 6, last: NOW - 100 * DAY + 60_000 });
  expect(likely(heron, NOW)).toBeTrue();
  expect(stale(swift, NOW)).toBeTrue();
  expect(usable(facts(desk), [], NOW).map((x) => x.f.project)).toEqual(["Heron"]);
  await know(desk, ["qing"], NOW);
  expect(JSON.parse(out.at(-1)!)).toMatchObject({ guesses: [{ project: "Heron", probably: true }], earlier: [{ project: "Swift" }] });
});

test("one reading of old messages neither counts twice nor overrules what is newer", async () => {
  desk.set("trait:t", { id: "t", who: QING, name: "qing", what: "city", text: "大阪", by: "read", state: "on", first: NOW, last: NOW - 3 * DAY, seen: 2, days: ["2026-12-10", "2026-12-17"] });
  desk.set("fact:f", { id: "f", who: QING, name: "qing", kind: "role", project: "Heron", text: "", state: "guess", first: NOW, last: NOW - 200 * DAY, seen: 1, days: [new Date(NOW - 200 * DAY).toISOString().slice(0, 10)] } satisfies Fact);
  for (const ago of [200, 160]) week(ago, "我在杭州，Heron 我来");
  answer = (p) => ({ again: [{ id: "f", proof: [2] }], over: [{ id: "f", proof: [1] }].slice(1), about: [{ who: them(p).who, what: "city", value: "杭州", proof: [2] }] });
  start(desk, NOW);
  await know(desk, ["back"], NOW);
  await steps(60);
  expect(prompts).toHaveLength(2);
  expect(cardOf(traitsIn(desk.db), QING, NOW).city?.text).toBe("大阪");
  expect(desk.get<Fact>("fact:f")).toMatchObject({ seen: 2 }); // day 200 was known, day 160 is new
});

test("a busy chat is read in several parts, and nothing between them is lost", async () => {
  for (let i = 0; i < 800; i++) say(3, "第 " + i + " 条", "oc_a", i % 2 ? QING : ME, i);
  start(desk, NOW);
  await steps(20);
  expect(prompts).toHaveLength(3);
  const got = prompts.flatMap((p) => [...p.matchAll(/第 (\d+) 条/g)].map((m) => Number(m[1])));
  expect(new Set(got).size).toBe(got.length);
  expect(Math.max(...got) - Math.min(...got) + 1).toBe(got.length);
});

test("at most 40 readings a day; new messages go first; a failure waits an hour", async () => {
  for (let c = 0; c < 15; c++) for (let m = 0; m < 5; m++) week(40 + m * 30, "Heron", "oc_" + c);
  start(desk, NOW);
  await know(desk, ["back"], NOW);
  broken = true;
  await steps(1).catch(() => {}); // the round of new messages fails, as before
  broken = false;
  await steps(1);
  broken = true;
  await steps(3);
  const tried = listed.length;
  await steps(3);
  expect(listed).toHaveLength(tried);
  broken = false;
  await steps(200, NOW + 2 * HOUR);
  expect(prompts).toHaveLength(40);
  week(-0.5, "刚说的", "oc_new");
  await steps(4, NOW + 13 * HOUR);
  expect(prompts.at(-1)).toContain("刚说的");
  await steps(200, NOW + DAY + 14 * HOUR);
  expect(prompts.length).toBeGreaterThan(70);
  expect(learning(desk).on).toBeTrue();
});
