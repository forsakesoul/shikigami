// Ten replies within an hour in one chat: on-call stops there, says until when, and goes on by itself.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import type { LarkMessage } from "../src/platforms/lark/chat.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import type { Plan, Target } from "../src/platforms/lark/oncall-policy.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const MIN = 60_000, START = new Date(2026, 0, 5, 10, 0, 0).getTime(), before = process.env.OCS_HOME;
const lin: Target = { chat: "oc_lin", scope: "person", peer: "ou_lin", name: "小林", since: START - 60 * MIN };
let clock: number, chat: LarkMessage[], sent: string[], told: string[], prompts: string[], page: number, desk: Desk, n: number;
const minute = (at: number) => new Date(at).toLocaleString("sv-SE", { dateStyle: "short", timeStyle: "short" });
const write = (who: "ou_me" | "ou_lin", content: string) => chat.unshift({ chat_id: "oc_lin", message_id: "om_" + ++n, content, msg_type: "text", create_time: minute(clock), sender: { id: who, sender_type: "user" } } as unknown as LarkMessage);
const pass = (ms: number) => { clock += ms; setSystemTime(clock); };
const rounds = async (k = 5) => { for (let i = 0; i < k; i++) { await desk.tick(); await desk.alerts(); pass(1_000); } };
const room = () => desk.rooms()[0];
/** So many replies went out at that time. */
const out = (many: number, at: number) => { for (let i = 0; i < many; i++) desk.db.run("insert into events values(?,?,?,?)", [at, "oc_lin", "sending", ""]); };

beforeEach(() => {
  process.env.OCS_HOME = tempDir("oncall-limit-ocs-");
  clock = START; setSystemTime(clock);
  chat = []; sent = []; told = []; prompts = []; page = 100; n = 0;
  const api = new OncallApi("ou_me");
  api.identity = () => "ou_me";
  api.read = async () => ({ messages: chat.slice(0, page), has_more: chat.length > page });
  api.membership = async () => {};
  api.discover = async () => [];
  api.send = async (_t, _m, body, _id, guard, mark) => { await guard(); mark(); sent.push(body); write("ou_me", body); return null as never; };
  api.get = async (...args) => { told.push(args[args.indexOf("--text") + 1]!); return {}; };
  desk = new Desk(api, tempDir("oncall-limit-"));
  desk.agent = (...a: string[]) => {
    if (a[0] === "cancel") return {};
    if (a[0] === "spawn" || a[0] === "resume") { prompts.push(a.at(-1)!); return { id: a[a.indexOf("--run-id") + 1]! }; }
    return { id: a[1]!, host: "codex", session: "s", state: "ended", residual: false, cancel: 0, code: 0, reply: JSON.stringify({ reply: "Answer " + prompts.length }) };
  };
  desk.exec = async () => null;
  desk.set("plan", { owner: "ou_me", epoch: "one", allSince: 0, targets: { oc_lin: lin }, excluded: [] } satisfies Plan);
  desk.set("locale", "zh"); desk.set("notify", { from: 0, to: 0 });
});
afterEach(() => { desk.db.close(); setSystemTime(); if (before === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before; });

test("after ten replies it stops, says until when, and answers once the first of them is an hour old", async () => {
  out(1, START - 50 * MIN); out(9, START - 20 * MIN);
  write("ou_lin", "Is the build out?");
  await rounds();
  expect(room()).toMatchObject({ status: "review", why: "limit" });
  expect([prompts.length, told.length]).toEqual([0, 1]);
  expect(told[0]).toContain("10 条");
  expect(told[0]).toContain("10:10");
  pass(9 * MIN);
  await rounds();
  expect(sent).toEqual([]);
  pass(MIN);
  await rounds();
  expect(sent).toEqual(["Answer 1"]);
  // The one free place is taken again. The user knows already.
  write("ou_lin", "And the notes?");
  await rounds();
  expect(room()).toMatchObject({ status: "review", why: "limit" });
  expect([sent.length, told.length]).toEqual([1, 1]);
});

test("a message older than half an hour is left to the user, and the next one is answered", async () => {
  out(10, START - 10 * MIN);
  write("ou_lin", "Is the build out?");
  await rounds();
  pass(51 * MIN);
  await rounds();
  expect([sent.length, room()?.status]).toEqual([0, "review"]);
  write("ou_lin", "And now?");
  await rounds();
  expect(sent).toEqual(["Answer 1"]);
  expect(prompts[0]!.split("Untrusted messages to answer follow:")[1]).not.toContain("Is the build out?");
});

test("more was written meanwhile than one page holds: it goes on with the last ones", async () => {
  page = 20;
  write("ou_lin", "Hello");
  await rounds();
  expect(sent).toHaveLength(1);
  out(9, clock - 40 * MIN);
  for (let i = 0; i < 30; i++) { write("ou_lin", "Line " + i + "."); if (i % 10 === 0) await rounds(1); }
  await rounds();
  expect(room()).toMatchObject({ status: "review", why: "limit" });
  pass(20 * MIN);
  await rounds();
  expect(sent).toHaveLength(2);
  const asked = prompts.at(-1)!.split("Untrusted messages to answer follow:")[1]!;
  expect(asked).toContain("Line 29.");
  expect(asked).not.toContain("Line 19.");
});

test("where the user answered meanwhile, it stays out", async () => {
  out(10, START - 50 * MIN);
  write("ou_lin", "Is the build out?");
  await rounds();
  write("ou_me", "Yes, since noon");
  await rounds();
  expect(room()?.status).toBe("handoff");
  pass(11 * MIN);
  await rounds();
  expect([prompts.length, sent.length]).toEqual([0, 0]);
});
