// The AI allowance is used up: chats go on by themselves once it is back, and nothing is answered late.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import type { LarkMessage } from "../src/platforms/lark/chat.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import type { Plan, Target } from "../src/platforms/lark/oncall-policy.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const MIN = 60_000, START = new Date(2026, 0, 5, 10, 0, 0).getTime(), before = process.env.OCS_HOME;
const lin: Target = { chat: "oc_lin", scope: "person", peer: "ou_lin", name: "小林", since: START - 60 * MIN };
let clock: number, chat: LarkMessage[], sent: string[], told: string[], tries: number, empty: boolean, desk: Desk, n: number;
const minute = (at: number) => new Date(at).toLocaleString("sv-SE", { dateStyle: "short", timeStyle: "short" });
const write = (who: "ou_me" | "ou_lin", content: string) => chat.unshift({ chat_id: "oc_lin", message_id: "om_" + ++n, content, msg_type: "text", create_time: minute(clock), sender: { id: who, sender_type: "user" } } as unknown as LarkMessage);
const pass = (ms: number) => { clock += ms; setSystemTime(clock); };
const rounds = async (k = 5) => { for (let i = 0; i < k; i++) { await desk.tick(); await desk.alerts(); pass(1_000); } };
const room = () => desk.rooms()[0];

beforeEach(() => {
  process.env.OCS_HOME = tempDir("oncall-quota-ocs-");
  clock = START; setSystemTime(clock);
  chat = []; sent = []; told = []; tries = 0; empty = true; n = 0;
  const api = new OncallApi("ou_me");
  api.identity = () => "ou_me";
  api.read = async () => ({ messages: chat, has_more: false });
  api.membership = async () => {};
  api.discover = async () => [];
  api.send = async (_t, _m, body, _id, guard, mark) => { await guard(); mark(); sent.push(body); write("ou_me", body); return null as never; };
  api.get = async (...args) => { told.push(args[args.indexOf("--text") + 1]!); return {}; };
  desk = new Desk(api, tempDir("oncall-quota-"));
  desk.agent = (...a: string[]) => {
    if (a[0] === "cancel") return {};
    if (a[0] === "spawn" || a[0] === "resume") { tries++; return { id: a[a.indexOf("--run-id") + 1]! }; }
    const end = { id: a[1]!, host: "codex", session: "s", state: "ended", residual: false, cancel: 0 };
    return empty ? { ...end, state: "failed", code: 1, reply: null, trouble: "quota" } : { ...end, code: 0, reply: JSON.stringify({ reply: "Answer " + tries }) };
  };
  desk.exec = async () => null;
  desk.set("plan", { owner: "ou_me", epoch: "one", allSince: 0, targets: { oc_lin: lin }, excluded: [] } satisfies Plan);
  desk.set("locale", "zh"); desk.set("notify", { from: 0, to: 0 });
});
afterEach(() => { desk.db.close(); setSystemTime(); if (before === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before; });

test("the same message is tried again every ten minutes and answered once the allowance is back; the user hears of it once", async () => {
  write("ou_lin", "Is the build out?");
  await rounds();
  expect(room()).toMatchObject({ status: "review", why: "quota" });
  expect([tries, told.length]).toEqual([1, 1]);
  await rounds();
  expect(tries).toBe(1);
  pass(10 * MIN);
  await rounds();
  expect([tries, told.length, room()?.status]).toEqual([2, 1, "review"]);
  empty = false;
  pass(10 * MIN);
  await rounds();
  expect(sent).toEqual(["Answer 3"]);
  expect(told).toHaveLength(1);
});

test("after half an hour that message is not answered any more, and the next one is, at once", async () => {
  write("ou_lin", "Is the build out?");
  await rounds();
  empty = false;
  pass(31 * MIN);
  await rounds();
  expect([tries, sent.length, room()?.status]).toEqual([1, 0, "review"]);
  write("ou_lin", "And now?");
  await rounds();
  expect(sent).toEqual(["Answer 2"]);
  expect(room()?.short).toBeUndefined();
});

test("a new message is tried at once, without telling the user again", async () => {
  write("ou_lin", "Is the build out?");
  await rounds();
  write("ou_lin", "And the second one?");
  await rounds();
  expect([tries, told.length]).toEqual([2, 1]);
});

test("where the user wrote themselves or paused everything, nothing goes on", async () => {
  write("ou_lin", "Is the build out?");
  await rounds();
  empty = false;
  write("ou_me", "Yes, since noon");
  await rounds();
  expect([tries, room()?.status]).toEqual([1, "handoff"]);
  pass(6 * MIN);
  empty = true;
  write("ou_lin", "Thanks, where is it?");
  await rounds();
  expect(room()?.why).toBe("quota");
  const had = tries;
  empty = false;
  desk.replan(() => ({ allSince: 0, targets: {} }), "stop");
  pass(10 * MIN);
  await rounds();
  expect([tries, sent.length]).toEqual([had, 0]);
});
