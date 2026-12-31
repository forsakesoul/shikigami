// A question that nobody answers: kept in sight, said once to its session, and never a word to anybody else (#613). All invented.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { ChatActivity } from "../src/platforms/lark/activity.ts";
import { lines } from "../src/platforms/lark/board.ts";
import type { LarkMessage, LarkRun } from "../src/platforms/lark/chat.ts";
import { larkMessages } from "../src/platforms/lark/i18n.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { chatPlatform } from "../src/platforms/index.ts";
import { LATE_MS, lateRound } from "../src/late.ts";
import { tellUnanswered, unanswered, UNANSWERED_MS } from "../src/unanswered.ts";
import { pollOnce, readState, registerWatch, updateState } from "../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const ME = "ou_leo000001", OWEN = "ou_owen00001", CHAT = "oc_direct0001", A = "claude-aaaa0001", ID = "aaaa0001-1111-2222-3333-444455556666";
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR, ASKED = "Hi Owen! Which field holds the date?";

function world(o: { group?: boolean; plan?: boolean } = {}) {
  const env: Record<string, string> = { OCS_HOME: tempDir("unanswered-"), SHIKIGAMI_HOME: tempDir("unanswered-home-"), CLAUDE_CODE_SESSION_ID: ID }, said: (LarkMessage & { at: number })[] = [], woken: string[] = [], writes: string[] = [];
  let clock = Math.floor(Date.now() / MIN) * MIN;
  const at = join(env.SHIKIGAMI_HOME!, "oncall"), list = new ChatActivity({ gap: 3 * LATE_MS, sure: 6 * HOUR, rest: true }), tick = { at: 0 };
  mkdirSync(at, { recursive: true });
  const db = new Database(join(at, "desk.sqlite"));
  db.run("create table local (k text primary key, v text)");
  const set = (k: string, v: unknown) => db.run("insert or replace into local values (?,?)", [k, JSON.stringify(v)]);
  if (o.plan !== false) set("plan", { owner: ME });
  const run: LarkRun = async (args) => {
    const after = (name: string) => args[args.indexOf(name) + 1]!;
    if (/send|reply/.test(args[1]!)) writes.push(args.join(" "));
    const data = args[1] === "+chat-list" ? { chats: [...new Set(said.toSorted((a, b) => b.at - a.at).map((m) => m.chat_id))].map((chat_id) => ({ chat_id })) }
      : args[1] === "chats" ? { chat_mode: o.group ? "group" : "p2p" } : args[1] === "+messages-mget" ? { messages: said.filter((m) => after("--message-ids").split(",").includes(m.message_id!)) }
      : args[1] === "+chat-messages-list" ? { messages: said.filter((m) => m.chat_id === after("--chat-id") && m.at >= Date.parse(after("--start"))), has_more: false } : { messages: [] };
    return { code: 0, stdout: JSON.stringify({ ok: true, data }), stderr: "" };
  };
  const deps = { env, run, now: () => clock, log: () => {}, text: larkMessages("en"), selfIds: { user: ME }, deliver: async (_: string, text: string) => { woken.push(text); return 0; }, roster: async () => new Map([[A, A]]) };
  const say = (id: string, content: string, from = OWEN) => said.push({ message_id: id, chat_id: CHAT, content, message_position: String(said.length + 1), msg_type: "text", sender: { id: from, name: from === ME ? "leo" : "owen", sender_type: "user" }, at: clock } as never);
  return {
    env, woken, writes, say, set, db,
    ask: (id: string, text = ASKED) => { say(id, text, ME); registerWatch({ id, chat: CHAT, as: "user", owner: A, ttlMs: DAY, chatWide: false, sent: true, said: { text } }, env, clock); },
    round: async (ms = 10_000) => { clock += ms; await pollOnce(deps); await lateRound({ ...deps, list, clock: tick, free: () => true }); },
    open: () => unanswered(readState(env), clock).map((t) => t.asked),
    told: (args = ["lark", "list"], as: Record<string, string> = {}) => { const out: string[] = []; tellUnanswered(args, { ...env, ...as }, clock, (s) => out.push(s), "en"); return out; },
    state: () => readState(env), now: () => clock,
  };
}

test("its session hears of it once, after four hours, with the command to ask again; nobody is woken and nothing is sent", async () => {
  const w = world();
  w.ask("om_q1");
  await w.round();
  expect(w.told()).toEqual([]);
  await w.round(UNANSWERED_MS);
  // Not on a command about that chat, for a program, for the hook, or of another session.
  expect(w.told(["lark", "send", CHAT, "more"])).toEqual([]);
  expect(w.told(["lark", "list", "--json"])).toEqual([]);
  expect(w.told(["lark", "hook"])).toEqual([]);
  expect(w.told(undefined, { CLAUDE_CODE_SESSION_ID: "bbbb0002-1111-2222-3333-444455556666" })).toEqual([]);
  expect(w.told()).toEqual([expect.stringMatching(/4 hours ago: "Which field holds the date\?"\. Do not ask again on your own\..*shikigami oncall followup add oc_direct0001 '<time>'/)]);
  expect(w.told()).toEqual([]);
  // A new question counts anew.
  w.ask("om_q2", "And who may change it?");
  await w.round(UNANSWERED_MS);
  expect(w.told()).toEqual([expect.stringContaining("who may change it?")]);
  expect([w.woken, w.writes]).toEqual([[], []]);
});

test("answered, or the user wrote there: nothing to say", async () => {
  for (const [from, text] of [[OWEN, "created_at"], [ME, "never mind, I found it"]] as const) {
    const w = world();
    w.ask("om_q1");
    await w.round();
    w.say("om_a1", text, from);
    await w.round();
    await w.round(2 * MIN);
    await w.round(UNANSWERED_MS);
    expect([from, w.open(), w.told()]).toEqual([from, [], []]);
  }
});

test("a direct chat keeps it for a week, until the answer comes late", async () => {
  const w = world();
  w.ask("om_q1");
  await w.round();
  await w.round(DAY + MIN);
  expect(w.state().watches).toEqual([]);
  await w.round(2 * DAY);
  expect(w.open()).toEqual(["Which field holds the date?"]);
  w.say("om_a1", "created_at");
  await w.round(LATE_MS);
  await w.round(LATE_MS);
  expect(w.woken).toHaveLength(1);
  expect(w.open()).toEqual([]);
  const old = world();
  old.ask("om_q1");
  await old.round();
  await old.round(DAY + MIN);
  await old.round(7 * DAY);
  await old.round();
  expect([old.open(), Object.keys(old.state().things ?? {})]).toEqual([[], []]);
});

test("in a group nobody reads on after the watch, so it is not called unanswered any longer", async () => {
  const w = world({ group: true });
  w.ask("om_q1");
  await w.round();
  await w.round(UNANSWERED_MS);
  expect(w.open()).toHaveLength(1);
  await w.round(DAY);
  expect(w.open()).toEqual([]);
});

test("with a follow-up in that chat, or an item on the board, or without on-call, nothing is said", async () => {
  for (const [k, v, told] of [["follow:1", { chat: CHAT, state: "set" }, 0], ["follow:1", { chat: CHAT, state: "done" }, 1], ["board:0b1e", { chat: CHAT, what: "x" }, 0], ["board:0b1e", { chat: "oc_other", what: "x" }, 1]] as const) {
    const w = world();
    w.set(k, v);
    w.ask("om_q1");
    await w.round();
    await w.round(UNANSWERED_MS);
    expect([k, JSON.stringify(v), w.told().length]).toEqual([k, JSON.stringify(v), told]);
  }
  const w = world({ plan: false });
  w.ask("om_q1");
  await w.round();
  await w.round(UNANSWERED_MS);
  expect(w.told()).toEqual([]);
});

test("the other chat apps have it too, with their own command", () => {
  const w = world(), slack = chatPlatform("slack"), now = Date.now(), dir = join(w.env.SHIKIGAMI_HOME!, "oncall", "slack");
  mkdirSync(dir, { recursive: true });
  const db = new Database(join(dir, "desk.sqlite"));
  db.run("create table local (k text primary key, v text)");
  db.run("insert into local values ('plan','{}')");
  updateState(w.env, slack, (s) => {
    s.things = { t1: { id: "t1", chat: "D0123456789", owner: A, title: "date", since: now - 5 * HOUR, at: now - 5 * HOUR, waits: "them", asked: "Which field?" } };
    s.watches = [{ id: "D0123456789/1700000000.000100", chat: "D0123456789", as: "user", owner: A, created: now - 5 * HOUR, expires: now + HOUR, position: 1, thread: null, chatWide: true, replies: [] }];
  });
  expect(w.told()).toEqual([expect.stringMatching(/Slack D0123456789 .*shikigami slack oncall followup add D0123456789/)]);
});

test("the board says what was asked, also after the watch; of a private chat only that somebody was asked", () => {
  const api = new OncallApi("ou_me"); api.identity = () => "ou_me";
  const desk = new Desk(api, tempDir("unanswered-board-")), now = Date.now();
  const t = { id: "t1", chat: CHAT, owner: A, title: "date", since: now - DAY, at: now - 5 * HOUR, waits: "them" as const, asked: "Which field?" };
  const watch = { id: "om_q1", chat: CHAT, as: "user" as const, owner: A, created: now - 5 * HOUR, expires: now + HOUR, position: 1, thread: null, chatWide: true, replies: [] };
  const named = (c: string) => (c === CHAT ? "Owen" : "");
  for (const watches of [[watch], []]) expect(lines(desk, { state: { watches, asked: [t] }, chat: named, blocked: [] }, now, "en")).toMatchObject([{ what: "An answer from Owen: Which field?", waits: "Owen", since: now - 5 * HOUR, own: false }]);
  const [secret] = lines(desk, { state: { watches: [], asked: [{ ...t, app: "whatsapp" }] }, chat: () => "", blocked: [] }, now, "en");
  expect(secret!.what).toBe("An answer from WhatsApp");
  desk.db.close();
});
