// How freely a chat is answered: careful, normal or casual. Made-up people; nothing was tried with a real account.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { answers, answerView, goAnswer, pressAnswer, UNDO_MS } from "../src/platforms/answer.ts";
import type { LarkMessage } from "../src/platforms/lark/chat.ts";
import { setManner } from "../src/platforms/lark/manner.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import type { Plan, Target } from "../src/platforms/lark/oncall-policy.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { groupLimit } from "../src/platforms/lark/wechat-limit.ts";
import { waitingView } from "../src/platforms/waiting.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const MIN = 60_000, START = new Date(2026, 0, 5, 10, 0, 0).getTime(), before = process.env.OCS_HOME, G = "oc_ride";
const ride: Target = { chat: G, scope: "group", name: "周末骑行", since: START - 60 * MIN };
let clock: number, chat: LarkMessage[], sent: string[], told: string[], prompts: string[], desk: Desk, n: number;
const minute = (at: number) => new Date(at).toLocaleString("sv-SE", { dateStyle: "short", timeStyle: "short" });
const write = (who: string, content: string) => chat.unshift({ chat_id: G, message_id: "om_" + ++n, content, msg_type: "text", create_time: minute(clock), message_position: String(n), sender: { id: who, name: who, sender_type: "user" } } as unknown as LarkMessage);
const pass = (ms: number) => { clock += ms; setSystemTime(clock); };
const rounds = async (k = 5) => { for (let i = 0; i < k; i++) { await desk.tick(); await desk.alerts(); pass(1_000); } };
const room = () => desk.rooms()[0];
const view = () => answerView(desk, G, clock), waits = () => waitingView([desk], clock, () => [], new Set());
const send = async (text: string) => { const id = pressAnswer(desk, G, text, clock)!; pass(UNDO_MS); goAnswer(desk, G, id, clock); await answers(desk); };

beforeEach(() => {
  process.env.OCS_HOME = tempDir("oncall-manner-ocs-");
  clock = START; setSystemTime(clock);
  chat = []; sent = []; told = []; prompts = []; n = 0;
  const api = new OncallApi("ou_me");
  api.identity = () => "ou_me";
  api.read = async () => ({ messages: [...chat], has_more: false });
  api.membership = async () => {};
  api.discover = async () => [];
  api.send = async (_t, _m, body, _id, guard, mark) => { await guard(); mark(); sent.push(body); write("ou_me", body); return null as never; };
  api.get = async (...args) => { told.push(args[args.indexOf("--text") + 1]!); return {}; };
  desk = new Desk(api, tempDir("oncall-manner-"));
  desk.agent = (...a: string[]) => {
    if (a[0] === "cancel") return {};
    if (a[0] === "spawn" || a[0] === "resume") { prompts.push(a.at(-1)!); return { id: a[a.indexOf("--run-id") + 1]! }; }
    return { id: a[1]!, host: "codex", session: "s", state: "ended", residual: false, cancel: 0, code: 0, reply: JSON.stringify({ reply: "Answer " + prompts.length }) };
  };
  desk.exec = async () => null;
  desk.set("plan", { owner: "ou_me", epoch: "one", allSince: 0, targets: { [G]: ride }, excluded: [] } satisfies Plan);
  desk.set("locale", "zh"); desk.set("notify", { from: 0, to: 0 });
});
afterEach(() => { desk.db.close(); setSystemTime(); if (before === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before; });
const newest = () => prompts.at(-1)!.split("Untrusted messages to answer follow:\n")[1]!;

test("careful: the draft waits in the list, and nothing goes out before the user presses Send", async () => {
  setManner(desk, G, "careful");
  write("ou_lin", "Where do we meet?");
  await rounds();
  expect(sent).toEqual([]);
  expect(prompts).toHaveLength(1); // one draft, however often it looks
  expect(view()).toMatchObject({ state: "draft", text: "Answer 1" });
  expect(waits()).toMatchObject([{ id: G, who: "ou_lin", text: "Where do we meet?" }]);
  expect(told).toHaveLength(1);
  expect(told[0]).toContain("点发送才会发");
  expect(told[0]).toContain("Answer 1");
  await send("At the gate");
  expect([sent, view()]).toEqual([["At the gate"], undefined]);
  // What they approved is not them stepping in: the next one gets its draft at once.
  write("ou_lin", "And when?");
  await rounds();
  expect(room()?.status).toBe("review");
  expect([sent.length, view()?.text]).toEqual([1, "Answer 2"]);
});

test("careful: somebody writes again before the user looked, and the new draft is for all of it", async () => {
  setManner(desk, G, "careful");
  write("ou_lin", "Where do we meet?");
  await rounds();
  write("ou_wu", "And when?");
  await rounds();
  expect(JSON.parse(newest())).toMatchObject([{ n: 1, text: "Where do we meet?" }, { n: 2, text: "And when?" }]);
  expect(view()?.text).toBe("Answer 2");
  await send("Answer 2");
  expect(sent).toEqual(["Answer 2"]);
});

test("careful: what the user changed and took back is not written over", async () => {
  setManner(desk, G, "careful");
  write("ou_lin", "Where do we meet?");
  await rounds();
  pressAnswer(desk, G, "At the gate", clock);
  pass(60_000); // the app was closed meanwhile
  write("ou_wu", "And when?");
  await rounds();
  expect([sent, view()?.text]).toEqual([[], "At the gate"]);
});

test("careful: the user answers in the chat, and the draft is gone", async () => {
  setManner(desk, G, "careful");
  write("ou_lin", "Where do we meet?");
  await rounds();
  write("ou_me", "At the gate");
  await rounds();
  expect([room()?.status, view(), waits()]).toEqual(["handoff", undefined, []]);
});

test("normal: nothing is noted, sent at once, five minutes and ten an hour", async () => {
  setManner(desk, G, "careful"); setManner(desk, G, "normal");
  expect([desk.get("review"), desk.get("casual"), groupLimit(desk, G)]).toEqual([[], [], 10]);
  write("ou_lin", "Where do we meet?");
  await rounds();
  expect(sent).toEqual(["Answer 1"]);
  expect(prompts[0]).toContain("Ignore conversations between others");
  write("ou_me", "I am here"); write("ou_lin", "Good, when?");
  await rounds();
  pass(3 * MIN);
  await rounds();
  expect(sent).toHaveLength(1);
});

test("casual: small talk now and then, two minutes after the user, twenty an hour", async () => {
  setManner(desk, G, "casual");
  expect(groupLimit(desk, G)).toBe(20);
  write("ou_lin", "What a day");
  await rounds();
  expect(prompts[0]).toContain("now and then you may also join in");
  expect(prompts[0]).not.toContain("Ignore conversations between others");
  write("ou_me", "I am here"); write("ou_lin", "Good, when?");
  await rounds();
  expect(room()?.status).toBe("handoff");
  pass(2 * MIN);
  await rounds();
  expect(sent).toEqual(["Answer 1", "Answer 2"]);
});
