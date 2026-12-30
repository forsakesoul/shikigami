// A poller that is ended in the middle of a round loses nothing and wakes nobody twice (#206).
import { expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { LarkMessage, LarkRun } from "../src/platforms/lark/chat.ts";
import { joinParty, party, pollParty, type PartyPollDeps } from "../src/platforms/lark/party/party.ts";
import { settleInflight } from "../src/unsettled.ts";
import { pollOnce, readState, registerWatch, updateState, type PollDeps } from "../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const ORIGIN = "om_origin0001", CHAT = "oc_group0001", OWNER = "claude-aaaa0001", ME = "ou_me000001", LIN = "ou_lin00001", MSG = "om_reply0001", T0 = Date.now();
const LATER = T0 + 5 * 60_000;
const text = { replied: () => "[lark]", replyHint: "Reply:", quoted: "Quoted:", onlyLark: "Only lark.", stop: () => "Stop.", ended: "Ended.", again: "MAYBE AGAIN" };
const partyText = { mentioned: () => "MENTION", replied: () => "REPLY", readFirst: "Read:", answer: "Answer:", silent: "Silent.", only: "Only.", quoted: "Quoted:" };
type Dies = "before" | "after" | undefined;

/** One home, and pollers that come after each other in it. `dies`: where the first one is ended. */
function machine(owner = OWNER) {
  const env = { OCS_HOME: tempDir("unsettled-") }, woken: string[] = [], logs: string[] = [], chat: LarkMessage[] = [];
  mkdirSync(join(env.OCS_HOME, "channels"), { recursive: true });
  /** What `ocs dm` keeps of a message, in its own form. */
  const store = (body: string, from = "lark", at = T0) => writeFileSync(join(env.OCS_HOME, "channels", "dm-0001.jsonl"), JSON.stringify({ v: 1, seq: 1, ts: new Date(at).toISOString(), from, body, mentions: [] }) + "\n");
  const never = new Promise<never>(() => {});
  let reached = () => {};
  const deps = (dies: Dies, now: number) => {
    const run: LarkRun = async (args) => {
      if (args[1] === "+messages-mget") { if (dies === "before" && readState(env).inflight.length > 0) { reached(); return never; } return { code: 0, stdout: JSON.stringify({ ok: true, data: { messages: [] } }), stderr: "" }; }
      if (args[1] === "+chat-messages-list") return { code: 0, stdout: JSON.stringify({ ok: true, data: { messages: chat } }), stderr: "" };
      if (args[1] === "chats") return { code: 0, stdout: JSON.stringify({ ok: true, data: { chat_mode: "group" } }), stderr: "" };
      throw Error("unexpected " + args.join(" "));
    };
    return { env, run, now: () => now, log: (x: string) => { logs.push(x); }, deliver: async (_o: string, note: string) => { woken.push(note); if (dies === "after") { reached(); return never; } return 0 as const; } };
  };
  const watch = (dies?: Dies, now = T0) => pollOnce({ ...deps(dies, now), text, selfIds: { user: ME } } as PollDeps);
  const group = (dies?: Dies, now = T0) => pollParty({ ...deps(dies, now), text: partyText, selfUser: ME } as PartyPollDeps);
  /** Runs a round up to where the poller is ended. */
  const killed = async (round: (dies: Dies) => Promise<unknown>, dies: "before" | "after") => { const there = new Promise<void>((r) => { reached = r; }); void round(dies); await there; };
  registerWatch({ id: ORIGIN, chat: CHAT, as: "user", owner, ttlMs: 3_600_000, chatWide: false, position: 10 }, env, T0);
  return { env, chat, woken, logs, store, watch, group, killed };
}
const reply = (id = MSG, pos = 11, over: object = {}) => ({ message_id: id, chat_id: CHAT, content: "text of " + id, message_position: String(pos), reply_to: ORIGIN, sender: { id: LIN, name: "林知夏", sender_type: "user", tenant_key: "t" }, ...over }) as LarkMessage;

test("ended before the session was woken: the next poller wakes it", async () => {
  const m = machine();
  m.chat.push(reply());
  await m.killed(m.watch, "before");
  expect(m.woken).toEqual([]);
  expect(readState(m.env).inflight).toEqual([MSG]);
  expect(settleInflight(m.env, (x) => m.logs.push(x), undefined, undefined, LATER)).toEqual([]);
  await m.watch(undefined, LATER);
  await m.watch(undefined, LATER);
  expect(m.woken).toHaveLength(1);
  expect(m.woken[0]).toContain(MSG);
  expect(m.woken[0]).not.toContain("MAYBE AGAIN");
  expect(m.logs.join("\n")).toContain("had not arrived and goes out again");
  expect(readState(m.env)).toMatchObject({ inflight: [], out: {} });
});

test("ended after the wake was stored: not woken again", async () => {
  const m = machine();
  m.chat.push(reply());
  await m.killed(m.watch, "after");
  m.store(m.woken[0]!);
  settleInflight(m.env, () => {}, undefined, undefined, LATER);
  await m.watch(undefined, LATER);
  expect(m.woken).toHaveLength(1);
  expect(readState(m.env).handled).toContain(MSG);
});

test("ocs was called and stored nothing: after its time is up the message goes out again, and is not passed over until then", async () => {
  const m = machine();
  m.chat.push(reply(), reply("om_reply0002", 12));
  await m.killed(m.watch, "after");
  m.store("something else"); m.store(m.woken[0]!, "claude-bbbb0002"); // quoted by another session: no proof
  let open = settleInflight(m.env, () => {}, undefined, undefined, T0 + 10_000);
  expect(open).toEqual([MSG]);
  await m.watch(undefined, T0 + 10_000);
  expect(readState(m.env).chats["user:" + CHAT]).toBe(10);
  open = settleInflight(m.env, () => {}, undefined, open, LATER);
  expect(open).toEqual([]);
  await m.watch(undefined, LATER);
  expect(m.woken.filter((x) => x.includes(MSG))).toHaveLength(2);
  expect(m.woken.filter((x) => x.includes("om_reply0002"))).toHaveLength(1);
});

test("a session on another computer: nobody can tell, so it goes out once more and says so", async () => {
  const m = machine("claude-aaaa0001@studio");
  m.chat.push(reply());
  await m.killed(m.watch, "after");
  settleInflight(m.env, () => {}, undefined, undefined, LATER);
  await m.watch(undefined, LATER);
  expect(m.woken).toHaveLength(2);
  expect(m.woken[1]).toContain("MAYBE AGAIN");
  expect(readState(m.env).twice).toEqual([]);
});

test("a group: the same, for every message of the round", async () => {
  for (const dies of ["before", "after"] as const) {
    const m = machine();
    joinParty({ chat: CHAT, owner: OWNER, cursor: 0, tenant: "t" }, m.env);
    const to = { mentions: [{ id: ME, key: "@_user_1", name: "me" }], reply_to: "om_quoted0001" };
    m.chat.push(reply("om_req00001", 1, to), reply("om_req00002", 2, to));
    await m.killed(m.group, dies);
    if (dies === "after") m.store(m.woken[0]!);
    settleInflight(m.env, () => {}, undefined, undefined, LATER);
    await m.group(undefined, LATER); await m.group(undefined, LATER);
    expect(m.woken).toHaveLength(1);
    expect(m.woken[0]).toContain("om_req00001"); expect(m.woken[0]).toContain("om_req00002");
    expect(party(readState(m.env)).cursors[CHAT]).toBe(2);
    if (dies === "before") expect(readState(m.env).given?.[CHAT]).toEqual({ owner: OWNER, at: LATER, id: "p:om_req00002@" + CHAT });
  }
});

test("a reply that a session was sending is never sent twice", () => {
  const m = machine();
  updateState(m.env, (s) => { s.inflight.push("answered:" + MSG); });
  settleInflight(m.env, () => {}, undefined, undefined, LATER);
  expect(readState(m.env)).toMatchObject({ inflight: [] });
  expect(readState(m.env).handled).toContain("answered:" + MSG);
});

test("left by a version that did not note when ocs was called: the channels tell", () => {
  const m = machine();
  updateState(m.env, (s) => { s.inflight.push("p:om_req00001@" + CHAT, "p:om_req00002@" + CHAT); });
  m.store("[lark] om_req00001");
  settleInflight(m.env, () => {}, undefined, undefined, T0);
  expect(readState(m.env).handled).toEqual([ORIGIN, "p:om_req00001@" + CHAT, "om_req00001"]);
  expect(readState(m.env).inflight).toEqual([]);
});

test("what fails before ocs is called is free for the next round", async () => {
  const m = machine();
  m.chat.push(reply());
  const broken = { env: m.env, run: async (args: readonly string[]) => ({ code: 0, stdout: JSON.stringify({ ok: true, data: { messages: args[1] === "+chat-messages-list" ? m.chat : [] } }), stderr: "" }), now: () => T0, log: () => {}, deliver: async () => 0, text: { ...text, replied: () => { throw Error("no note"); } }, selfIds: { user: ME } } as unknown as PollDeps;
  await pollOnce(broken).catch(() => {});
  expect(readState(m.env).inflight).toEqual([]);
  await m.watch();
  expect(m.woken).toHaveLength(1);
});
