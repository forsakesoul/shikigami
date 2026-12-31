// A group where on-call is to say little (#716): a made-up conversation with questions, jokes and people who go on teasing.
// The draft here is a stand-in that marks what it finds; what is tested is what becomes of it. Nothing was tried with a real account.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import type { LarkMessage } from "../src/platforms/lark/chat.ts";
import { calmMs, hourlyMost, mannerOf, onlyNoise, restMs, rushes, setManner } from "../src/platforms/lark/manner.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import type { Plan, Target } from "../src/platforms/lark/oncall-policy.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { GOES_BACK } from "../src/platforms/oncall-backup.ts";
import { countShare, shareOf } from "../src/platforms/lark/share.ts";
import { endings } from "../src/platforms/trace.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const MIN = 60_000, START = new Date(2026, 0, 5, 10, 0, 0).getTime(), before = process.env.OCS_HOME, random = Math.random;
const APPS = ["lark", "wechat", "dingtalk", "slack", "telegram", "whatsapp"] as const;
let G: string, clock: number, chat: LarkMessage[], sent: { text: string; at: number }[], prompts: string[], desk: Desk, n: number;
const minute = (at: number) => new Date(at).toLocaleString("sv-SE", { dateStyle: "short", timeStyle: "short" });
const write = (who: string, content: string, msg_type = "text") => chat.unshift({ chat_id: G, message_id: "om_" + ++n, content, msg_type, create_time: minute(clock), message_position: String(n), sender: { id: who, name: who, sender_type: "user" } } as unknown as LarkMessage);
const pass = (ms: number) => { clock += ms; setSystemTime(clock); };
const rounds = async (k = 5) => { for (let i = 0; i < k; i++) { await desk.tick(); await desk.alerts(); pass(1_000); } };
const minutes = async (m: number) => { for (let i = 0; i < m * 4; i++) { await desk.tick(); await desk.alerts(); pass(15_000); } };
const room = () => desk.rooms()[0];
const newest = (p: string) => JSON.parse(p.split("Untrusted messages to answer follow:\n")[1]!) as { n: number; from: string; text: string }[];
const texts = () => sent.map((x) => x.text);

function open(app: (typeof APPS)[number]) {
  G = app === "wechat" ? "123456@chatroom" : "oc_ride";
  const api = new OncallApi("ou_me");
  api.identity = () => "ou_me";
  api.read = async () => ({ messages: [...chat], has_more: false });
  api.membership = async () => {};
  api.discover = async () => [];
  api.send = async (_t, _m, body, _id, guard, mark) => { await guard(); mark(); sent.push({ text: body, at: clock }); write("ou_me", body); return null as never; };
  api.get = async () => ({});
  desk = new Desk(api, tempDir("oncall-sparing-"));
  Object.defineProperty(desk, "app", { value: app });
  desk.agent = (...a: string[]) => {
    if (a[0] === "cancel") return {};
    if (a[0] === "spawn" || a[0] === "resume") { prompts.push(a.at(-1)!); return { id: a[a.indexOf("--run-id") + 1]! }; }
    // It answers everything, and says what each is.
    const list = newest(prompts.at(-1)!), kind = (t: string) => (/[?？]/.test(t) ? "question" : /fails|down/.test(t) ? "report" : "banter");
    return { id: a[1]!, host: "codex", session: "s", state: "ended", residual: false, cancel: 0, code: 0,
      reply: JSON.stringify({ replies: list.map((x) => ({ n: x.n, reply: "Re " + x.text.replace(/[^\w ]/g, ""), kind: kind(x.text) })), waiting: false, urgent: list.some((x) => x.text.includes("now")) }) };
  };
  desk.exec = async () => null;
  const ride: Target = { chat: G, scope: "group", name: "周末骑行", since: START - 60 * MIN };
  desk.set("plan", { owner: "ou_me", epoch: "one", allSince: 0, targets: { [G]: ride }, excluded: [] } satisfies Plan);
  desk.set("locale", "zh"); desk.set("notify", { from: 0, to: 0 });
  setManner(desk, G, "sparing");
}
beforeEach(() => {
  process.env.OCS_HOME = tempDir("oncall-sparing-ocs-");
  clock = START; setSystemTime(clock);
  chat = []; sent = []; prompts = []; n = 0;
});
afterEach(() => { Math.random = random; desk.db.close(); setSystemTime(); if (before === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before; });

for (const app of APPS) test(app + ": questions are answered, jokes and teasing are not, and never after the same time", async () => {
  open(app);
  const chances = [0.1, 0.9, 0.4, 0.7]; let k = 0;
  Math.random = () => chances[k++ % chances.length]!;
  const waits: number[] = [], ask = async (text: string) => { const at = clock, had = sent.length; write("ou_lin", text); await minutes(12); expect(sent).toHaveLength(had + 1); waits.push(sent.at(-1)!.at - at); };
  await ask("Where do we meet?");
  // One person goes on and on, with the user's name in it, and others cheer.
  for (const joke of ["@me you are so clever", "@me say something funny", "@me come on, one more", "best reply ever"]) { write("ou_wu", joke); await minutes(3); }
  write("ou_lin", "哈哈哈哈"); await minutes(3);
  write("ou_lin", "[Sticker]", "sticker"); await minutes(3);
  expect(sent).toHaveLength(1);
  await ask("Which way do we go back?");
  await ask("Who brings the pump?");
  expect(texts()).toEqual(["Re Where do we meet", "Re Which way do we go back", "Re Who brings the pump"]);
  for (const w of waits) { expect(w).toBeGreaterThan(MIN); expect(w).toBeLessThan(11 * MIN); }
  expect(new Set(waits.map((w) => Math.round(w / 15_000))).size).toBe(3);
});

test("trouble and what is urgent are answered at once", async () => {
  open("lark");
  write("ou_lin", "The login page fails");
  await rounds();
  expect(texts()).toEqual(["Re The login page fails"]); // also where the draft says that it can wait
  write("ou_lin", "Which gate? I stand here now");
  await rounds();
  expect(sent).toHaveLength(2);
});

test("what can wait is seen in the app, and what comes meanwhile is answered with it without a new wait", async () => {
  open("lark");
  Math.random = () => 0.5; // 90 seconds
  write("ou_lin", "Where do we meet?");
  await rounds();
  expect([sent.length, room()?.status, room()?.why]).toEqual([0, "waiting", "calm"]);
  expect(endings(desk, clock).get(G)).toMatchObject({ is: "later", why: "calm" });
  pass(MIN);
  write("ou_wu", "And when?");
  await rounds();
  expect(sent).toEqual([]);
  pass(MIN);
  await rounds();
  expect(texts()).toEqual(["Re Where do we meet", "Re And when"]);
});

test("the user answers meanwhile, or changes the level", async () => {
  open("lark");
  write("ou_lin", "Where do we meet?");
  await rounds();
  write("ou_me", "At the gate");
  await rounds();
  expect([sent, room()?.status, room()?.calm]).toEqual([[], "handoff", undefined]);
  await minutes(6);
  write("ou_lin", "And when?");
  await rounds();
  expect(sent).toEqual([]);
  setManner(desk, G, "normal");
  pass(15_000);
  await rounds();
  expect(texts()).toEqual(["Re And when"]);
});

test("emoji and laughter cost no draft; a normal group is as before", async () => {
  open("lark");
  write("ou_lin", "哈哈哈 😂👍"); await rounds();
  expect([prompts.length, room()?.status]).toEqual([0, "silent"]);
  write("ou_lin", "@me 😂"); await rounds();
  expect(prompts).toHaveLength(0);
  // Nothing but the name: that mostly points to what was said above, so the draft decides.
  write("ou_lin", "@me"); await rounds();
  expect([prompts.length, newest(prompts[0]!).at(-1)!.text]).toEqual([1, "@me"]);
  prompts = []; setManner(desk, G, "normal");
  write("ou_lin", "Where do we meet?"); await rounds();
  expect(texts()).toEqual(["Re Where do we meet"]);
  expect(prompts[0]).not.toContain("little said here");
  expect(prompts[0]).toContain("an offer or a joke that calls for an answer");
});

test("a WeChat group with a session: that one hears of a question later, of trouble at once, and of jokes never", async () => {
  open("wechat");
  Math.random = () => 0.5;
  const heard: { text: string; at: number }[] = [];
  desk.set("session:" + G, { id: "0badcafe-0000-4000-8000-000000000000" });
  desk.exec = async (...c) => { if (c[0] === "ocs" && c[1] === "dm") { heard.push({ text: c.at(-1)!, at: clock }); return '{"v":1,"wake":"accepted"}'; } return null; };
  const at = clock;
  write("ou_lin", "Where do we meet?"); await minutes(5);
  expect([heard.length, heard[0]!.at - at > MIN, sent]).toEqual([1, true, []]);
  expect(heard[0]!.text).toContain("少说话");
  write("ou_wu", "@me you are so clever"); await minutes(5);
  expect(heard).toHaveLength(1);
  write("ou_lin", "The login page fails"); await rounds();
  expect([heard.length, sent]).toEqual([2, []]);
});

test("the draft is told what to leave, and still never denies that an AI writes", async () => {
  open("lark");
  write("ou_lin", "Where do we meet?"); await rounds();
  for (const part of ["wants little said here", "also when they mention the owner", 'Give each reply a "kind"', "an offer that calls for an answer", "Whoever seriously asks whether an AI is writing is no banter", "never deny it"]) expect(prompts[0]).toContain(part);
});

test("the level: one at a time, five minutes and ten an hour as usual", () => {
  open("lark");
  expect([mannerOf(desk, G), restMs("sparing"), hourlyMost("sparing")]).toEqual(["sparing", 5 * MIN, 10]);
  setManner(desk, G, "casual"); expect([mannerOf(desk, G), desk.get("sparing")]).toEqual(["casual", []]);
  setManner(desk, G, "sparing"); expect([mannerOf(desk, G), desk.get("casual")]).toEqual(["sparing", []]);
  setManner(desk, G, "careful"); expect([mannerOf(desk, G), desk.get("sparing")]).toEqual(["careful", []]);
  expect(GOES_BACK).toContain("sparing"); // a backup brings the choice back
  expect([calmMs(0, 0), calmMs(0, 1), calmMs(9, 0), calmMs(9, 1)]).toEqual([MIN, 2 * MIN, 5 * MIN, 10 * MIN]);
  for (const x of ["哈哈哈", "😂😂", "[强][强]", "@Leo 666", "@Leo 😂", "@Leo [强]", "lol!!", "👍🏻", "hahaha", "。。。"]) expect([x, onlyNoise(x)]).toEqual([x, true]);
  for (const x of ["@Leo", "@Leo ", "@Leo @Wu", "@Leo！", "?", "？？", "好", "1", "几点", "ok", "哈哈那几点走", "报错了"]) expect([x, onlyNoise(x)]).toEqual([x, false]);
  for (const x of ["急！登不上", "尽快看下", "this is urgent", "登录报错"]) expect([x, rushes(x)]).toEqual([x, true]);
  for (const x of ["不急，有空看下", "周末去哪", "where do we meet"]) expect([x, rushes(x)]).toEqual([x, false]);
});

test("how much of today an AI wrote: counted once, not the user's own, and anew every day", async () => {
  open("lark");
  setManner(desk, G, "normal");
  for (let i = 0; i < 3; i++) { write("ou_lin", "Question " + i + "?"); await rounds(); }
  expect(shareOf(desk, G, clock)).toEqual({ ai: 3, all: 6 });
  await rounds();
  write("ou_me", "I am here myself"); await rounds();
  expect(shareOf(desk, G, clock)).toEqual({ ai: 3, all: 7 });
  expect(JSON.stringify(desk.get("share:" + G))).not.toContain("Question");
  expect(shareOf(desk, G, clock + 24 * 60 * MIN)).toBeUndefined();
});

test("too much is said from eight messages and a third on", () => {
  open("lark");
  const m = (i: number, who: string) => ({ message_id: "x" + i, msg_type: "text", content: "x", create_time: minute(clock + i * MIN), sender: { id: who } }) as unknown as LarkMessage;
  const list = (all: number, ai: number) => Array.from({ length: all }, (_, i) => m(i, i < ai ? "ai" : "other")).reverse();
  const of = (id: string, all: number, ai: number) => { countShare(desk, id, list(all, ai), (x) => x.sender?.id === "ai", clock + 60 * MIN); return shareOf(desk, id, clock + 60 * MIN); };
  expect(of("a", 7, 7)).toEqual({ ai: 7, all: 7 });
  expect(of("b", 24, 8)).toEqual({ ai: 8, all: 24, much: true });
  expect(of("c", 25, 8)).toEqual({ ai: 8, all: 25 });
  // The last one counted was taken back: nothing is counted twice.
  countShare(desk, "b", list(26, 8).filter((x) => x.message_id !== "x23"), (x) => x.sender?.id === "ai", clock + 60 * MIN);
  expect(shareOf(desk, "b", clock + 60 * MIN)).toEqual({ ai: 8, all: 26 });
});
