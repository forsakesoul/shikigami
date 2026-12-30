// Several people write in a group about different things: each gets a reply of their own, in their order, from one draft.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import type { LarkMessage } from "../src/platforms/lark/chat.ts";
import { Kept, NotSent, OncallApi } from "../src/platforms/lark/oncall-api.ts";
import type { Plan, Target } from "../src/platforms/lark/oncall-policy.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const MIN = 60_000, START = new Date(2026, 0, 5, 10, 0, 0).getTime(), before = process.env.OCS_HOME;
const team: Target = { chat: "oc_team", scope: "group", name: "Launch", since: START - 60 * MIN };
type Who = "ou_me" | "ou_lin" | "ou_su" | "ou_gu";
const names: Record<Who, string> = { ou_me: "Me", ou_lin: "Lin", ou_su: "Su", ou_gu: "Gu" };
let clock: number, chat: LarkMessage[], sent: { text: string; to: string }[], told: string[], prompts: string[], desk: Desk, n: number, answers: object[], refuse: (() => Error) | undefined;
const write = (who: Who, content: string, type = "text") => { chat.unshift({ chat_id: "oc_team", message_id: "om_" + ++n, content, msg_type: type, create_time: new Date(clock).toLocaleString("sv-SE", { dateStyle: "short", timeStyle: "short" }), sender: { id: who, name: names[who], sender_type: "user" } } as unknown as LarkMessage); return "om_" + n; };
const pass = (ms: number) => { clock += ms; setSystemTime(clock); };
const rounds = async (k = 8) => { for (let i = 0; i < k; i++) { await desk.tick(); await desk.alerts(); pass(1_000); } };
const room = () => desk.rooms()[0]!;
const texts = () => sent.map((x) => x.text);
const asked = () => prompts.at(-1)!.split("Untrusted messages to answer follow:")[1]!;
const each = (...list: [number, string][]) => ({ replies: list.map(([n, reply]) => ({ n, reply })) });

beforeEach(() => {
  process.env.OCS_HOME = tempDir("oncall-each-ocs-");
  clock = START; setSystemTime(clock);
  chat = []; sent = []; told = []; prompts = []; n = 0; answers = []; refuse = undefined;
  const api = new OncallApi("ou_me");
  api.identity = () => "ou_me";
  api.read = async () => ({ messages: chat, has_more: false });
  api.membership = async () => {};
  api.discover = async () => [];
  api.send = async (_t, m, text, _id, guard, mark) => { await guard(); mark(); if (refuse) throw refuse(); sent.push({ text, to: m.message_id! }); write("ou_me", text); return null as never; };
  api.get = async (...args) => { told.push(args[args.indexOf("--text") + 1]!); return {}; };
  desk = new Desk(api, tempDir("oncall-each-"));
  desk.agent = (...a: string[]) => {
    if (a[0] === "cancel") return {};
    if (a[0] === "spawn" || a[0] === "resume") { prompts.push(a.at(-1)!); return { id: a[a.indexOf("--run-id") + 1]! }; }
    return { id: a[1]!, host: "codex", session: "s", state: "ended", residual: false, cancel: 0, code: 0, reply: JSON.stringify(answers[Math.min(prompts.length, answers.length) - 1]) };
  };
  desk.exec = async () => null;
  desk.set("plan", { owner: "ou_me", epoch: "one", allSince: 0, targets: { oc_team: team }, excluded: [] } satisfies Plan);
  desk.set("locale", "en"); desk.set("notify", { from: 0, to: 0 });
});
afterEach(() => { desk.db.close(); setSystemTime(); if (before === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before; });

test("one draft, a reply for each, in the order they asked, and each counts towards the hour", async () => {
  const lin = write("ou_lin", "Where is the export?"), su = write("ou_su", "Which build is on the test server?");
  write("ou_gu", "Lunch was good");
  answers = [each([2, "Su, build 41 is there"], [1, "Lin, it is under File"])];
  await rounds();
  expect(asked()).toContain('{"n":1,"from":"Lin","text":"Where is the export?"}');
  expect(sent).toEqual([{ text: "Lin, it is under File", to: lin }, { text: "Su, build 41 is there", to: su }]);
  expect(prompts).toHaveLength(1);
  expect(desk.db.query("select count(*) as n from events where state='sending'").get()).toEqual({ n: 2 });
  expect(room()).toMatchObject({ status: "delivered", cursor: "om_5" });
  expect(room().more).toBeUndefined();
  await rounds();
  expect([prompts.length, sent.length, told.length]).toEqual([1, 2, 0]);
});

test("somebody writes in between: what has no answer yet is written anew with it, and nothing goes out twice", async () => {
  write("ou_lin", "Where is the export?"); write("ou_su", "Which build is on the test server?");
  answers = [each([1, "Lin, it is under File"], [2, "Su, build 41 is there"]), each([1, "Su, build 42 by now"], [2, "Gu, at three"])];
  while (sent.length === 0) await rounds(1);
  write("ou_gu", "When is the review?");
  await rounds();
  expect(asked()).toContain("Which build");
  expect(asked()).toContain("When is the review?");
  expect(asked()).not.toContain("Where is the export?");
  expect(texts()).toEqual(["Lin, it is under File", "Su, build 42 by now", "Gu, at three"]);
});

test("a thank-you in between holds nothing up; the user's own message does", async () => {
  write("ou_lin", "Where is the export?"); write("ou_su", "Which build is on the test server?"); write("ou_gu", "When is the review?");
  answers = [each([1, "Lin, it is under File"], [2, "Su, build 41 is there"], [3, "Gu, at three"])];
  while (sent.length === 0) await rounds(1);
  write("ou_lin", "Thanks");
  while (sent.length === 1) await rounds(1);
  expect([prompts.length, sent.length]).toEqual([1, 2]);
  write("ou_me", "I am here myself");
  await rounds();
  expect([prompts.length, sent.length, room().status]).toEqual([1, 2, "handoff"]);
});

test("a question that was taken back gets no answer", async () => {
  write("ou_lin", "Where is the export?"); write("ou_su", "Which build is on the test server?"); write("ou_gu", "When is the review?");
  answers = [each([1, "Lin, it is under File"], [2, "Su, build 41 is there"], [3, "Gu, at three"])];
  while (sent.length === 0) await rounds(1);
  chat = chat.map((m) => (m.message_id === "om_2" ? { ...m, deleted: true } : m));
  await rounds();
  expect(texts()).toEqual(["Lin, it is under File", "Gu, at three"]);
});

test("the hour is used up halfway: the user hears of it once, and the rest follows only if it is not late", async () => {
  const used = (ago: number) => { for (let i = 0; i < 9; i++) desk.db.run("insert into events values(?,?,?,?)", [START - ago, "oc_team", "sending", ""]); };
  used(50 * MIN);
  write("ou_lin", "Where is the export?"); write("ou_su", "Which build is on the test server?");
  answers = [each([1, "Lin, it is under File"], [2, "Su, build 41 is there"])];
  await rounds();
  expect(texts()).toEqual(["Lin, it is under File"]);
  expect(room()).toMatchObject({ status: "review", why: "limit" });
  expect(told).toHaveLength(1);
  pass(10 * MIN);
  await rounds();
  expect(texts()).toEqual(["Lin, it is under File", "Su, build 41 is there"]);
  expect([prompts.length, told.length]).toEqual([1, 1]);
});

test("after more than half an hour the rest stays with the user", async () => {
  for (let i = 0; i < 9; i++) desk.db.run("insert into events values(?,?,?,?)", [START - 10 * MIN, "oc_team", "sending", ""]);
  write("ou_lin", "Where is the export?"); write("ou_su", "Which build is on the test server?");
  answers = [each([1, "Lin, it is under File"], [2, "Su, build 41 is there"])];
  await rounds();
  pass(55 * MIN);
  await rounds();
  expect([sent.length, told.length]).toEqual([1, 1]);
});

test("one that is not fit to go out does not hold up the others, and the user hears of it", async () => {
  write("ou_lin", "Can you change the export?"); write("ou_su", "Which build is on the test server?");
  answers = [each([1, "I will fix it tomorrow"], [2, "Su, build 41 is there"])];
  await rounds();
  expect(texts()).toEqual(["Su, build 41 is there"]);
  expect(told).toHaveLength(1);
});

test("a send that is refused is tried again and loses no other; one that must wait gives the user all of them", async () => {
  write("ou_lin", "Where is the export?"); write("ou_su", "Which build is on the test server?");
  answers = [each([1, "Lin, it is under File"], [2, "Su, build 41 is there"])];
  while (sent.length === 0) await rounds(1);
  refuse = () => new NotSent("busy");
  await rounds();
  expect(room().status).toBe("waiting");
  refuse = undefined;
  await rounds(20);
  expect(texts()).toEqual(["Lin, it is under File", "Su, build 41 is there"]);
  expect(prompts).toHaveLength(1);
  write("ou_lin", "And the import?"); write("ou_su", "And the old build?");
  answers = [answers[0]!, each([1, "Lin, next to it"], [2, "Su, 40 is gone"])];
  refuse = () => new Kept("pace");
  await rounds();
  expect(told.at(-1)).toContain("Lin, next to it\n\nSu, 40 is gone");
});

test("a single reply works as before, and nonsense in the list is left out", async () => {
  write("ou_lin", "Where is the export?");
  answers = [{ reply: "It is under File", replies: [{ n: 7, reply: "x" }, { n: "1", reply: "y" }, null, { n: 1, reply: " " }] }];
  await rounds();
  expect(texts()).toEqual(["It is under File"]);
});

test("direct chats and what a session left behind still get one reply", () => {
  const prompt = (t: Target) => desk["prompt"](t, "x", "", false, new Set(), undefined, "", desk["many"](t));
  expect(prompt(team)).toContain('"replies"');
  expect(prompt({ ...team, scope: "person" })).not.toContain('"replies"');
  expect(prompt({ ...team, assignment: { key: "om_1", ids: ["om_1"] } as never })).not.toContain('"replies"');
});

test("where the user looks first, they get all of them as one text and nothing goes out", async () => {
  const { setManner } = await import("../src/platforms/lark/manner.ts"), { answerView } = await import("../src/platforms/answer.ts");
  setManner(desk, "oc_team", "careful");
  write("ou_lin", "Where is the export?"); write("ou_su", "Which build is on the test server?");
  answers = [each([1, "Lin, it is under File"], [2, "Su, build 41 is there"])];
  await rounds();
  expect(sent).toEqual([]);
  expect(answerView(desk, "oc_team", clock)).toMatchObject({ state: "draft", text: "Lin, it is under File\nSu, build 41 is there" });
  expect(room()).toMatchObject({ status: "review", why: "shown" });
  expect(room().more).toBeUndefined();
});

test("in a group for small talk each still gets a reply of their own", async () => {
  const { setManner } = await import("../src/platforms/lark/manner.ts");
  setManner(desk, "oc_team", "casual");
  write("ou_lin", "Where is the export?"); write("ou_su", "Which build is on the test server?");
  answers = [each([1, "Lin, it is under File"], [2, "Su, build 41 is there"])];
  await rounds();
  expect(texts()).toEqual(["Lin, it is under File", "Su, build 41 is there"]);
});
