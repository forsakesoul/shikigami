import { coveredBy, recordWake } from "../src/wake-receipts.ts";
// Who sent it answers it (#151): a quote wakes the session that wrote the message, whoever follows the chat.
import { expect, test } from "bun:test";
import { larkWake, senderWaker, takeWatches } from "../src/platforms/lark/cli.ts";
import type { Say } from "../src/platforms/lark/notify.ts";
import { orphaned, tellOrphans } from "../src/platforms/lark/orphans.ts";
import { readSpawned } from "../src/wake-cli.ts";
import { larkMessages } from "../src/platforms/lark/i18n.ts";
import { moveChat, refused, release, handoffMessages, targetOf } from "../src/platforms/lark/handoff.ts";
import { LARK_CHAT } from "../src/platforms/lark/chat.ts";
import { pass, passMessages, type PassDeps } from "../src/platforms/pass.ts";
import { partyNoteText } from "../src/platforms/lark/party/cli.ts";
import { endSend, forgetAnswer, handParty, joinParty, leaveParty, moveGroup, party, pollParty, setAcks } from "../src/platforms/lark/party/party.ts";
import { control, publish, reserveReply } from "../src/platforms/lark/routing.ts";
import type { LarkMessage, LarkRun } from "../src/platforms/lark/chat.ts";
import { noteWake, pollOnce, readState, registerWatch, removeWatch, SENT_KEEP_MS, updateState, type Delivered, type Roster } from "../src/wake.ts";
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { autoCleanupTempDirs, tempDir } from "./tmp";
import { chooseVoice, dropVoice } from "../src/voice.ts";
autoCleanupTempDirs();

const ME = "ou_leo000001", OWEN = "ou_owen00001", CHAT = "oc_group00001";
const GROUP = "claude-aaaa0001", SENDER = "claude-bbbb0002", THIRD = "claude-cccc0003";
const HOUR = 3_600_000, T0 = Math.floor(Date.now() / 60_000) * 60_000;
const toMe = { mentions: [{ id: ME, name: "leo" }] };

const PARTY: Pick<PassDeps, "follows" | "forget"> = { follows: (s, chat) => party(s).members.find((m) => m.chat === chat)?.owner, forget: forgetAnswer };

/** One chat and the rounds of the poller over it: the watches first, then the group, as in `serve`. */
function world(mode: "group" | "p2p" = "group") {
  const env = { OCS_HOME: tempDir("owner-") }, chat: LarkMessage[] = [], topics = new Map<string, LarkMessage[]>(), woken: { owner: string; text: string }[] = [];
  let spawners: Record<string, string> = {}, clock = T0, live: string[] | null = [GROUP, SENDER, THIRD], codes: Delivered[] = [];
  const all = () => [...chat, ...[...topics.values()].flat()];
  const run: LarkRun = async (args) => {
    const after = (name: string) => args[args.indexOf(name) + 1]!;
    const data = args[1] === "chats" ? { chat_mode: mode } : args[1] === "reactions" ? { items: [] }
      : args[1] === "+messages-mget" ? { messages: all().filter((m) => after("--message-ids").split(",").includes(m.message_id!)) }
      : args[1] === "+threads-messages-list" ? { messages: topics.get(after("--thread")) ?? [] }
      : { messages: chat.map((m) => (typeof m.thread_id === "string" ? { ...m, thread_replies: topics.get(m.thread_id) ?? [] } : m)) };
    return { code: 0, stdout: JSON.stringify({ ok: true, data }), stderr: "" };
  };
  const deliver = async (owner: string, text: string): Promise<Delivered> => { woken.push({ owner, text }); return codes.length > 0 ? codes.shift()! : 0; };
  const roster = async (): Promise<Roster> => (live === null ? null : new Map(live.map((x) => [x.toLowerCase(), x])));
  const cli = larkWake("en"), text = larkMessages("en"), ids = { user: ME, bot: "cli_app0001" }, log = () => {}, now = () => clock;
  const said = (id: string, content: string, over: object = {}) => {
    const m = { message_id: id, chat_id: CHAT, content, message_position: String(chat.length + 1), msg_type: "text", sender: { id: OWEN, name: "owen", sender_type: "user" }, ...over } as unknown as LarkMessage;
    chat.push(m);
    return m;
  };
  return {
    env, chat, topics, woken, run, said, roster, now,
    opened: (by: Record<string, string>) => { spawners = by; },
    at: () => { const d = new Date(clock), two = (n: number) => String(n).padStart(2, "0"); return d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate()) + " " + two(d.getHours()) + ":" + two(d.getMinutes()); },
    live: (list: string[] | null) => { live = list; }, codes: (list: Delivered[]) => { codes = list; },
    who: () => woken.map((w) => w.owner),
    join: (over: object = {}) => joinParty({ chat: CHAT, owner: GROUP, cursor: 0, tenant: null, keep: true, ...over }, env, clock),
    /** A session sends with `lark send`. */
    send: (owner: string, id: string, over: object = {}) => { said(id, "text of " + id, { sender: { id: ME, name: "leo", sender_type: "user" } }); registerWatch({ id, chat: CHAT, as: "user", owner, ttlMs: 24 * HOUR, chatWide: false, sent: true, ...over }, env, clock); },
    /** A session sends with `party send`. */
    partySend: (owner: string, id: string) => { said(id, "text of " + id, { sender: { id: ME, name: "leo", sender_type: "user" } }); endSend(CHAT, { id }, env, clock, owner); },
    round: async (ms = 1_000) => {
      clock += ms;
      await pollOnce({ env, run, now, log, text, selfIds: ids, deliver, roster, spawner: async (o) => spawners[o], allowWatch: cli.allowWatch, grouped: cli.grouped });
      await pollParty({ env, run, now, log, text: partyNoteText("en"), selfUser: ME, selfBot: ids.bot, settleMs: 8_000, digestMs: 180_000, deliver, roster,
        toSender: senderWaker({ env, run, now, log, deliver, ids, text }, "en") });
    },
    pass: (id: string, to: string, me: string[] = [GROUP], note?: string) => pass(id, to, note, { env, run, P: LARK_CHAT, read: (chat) => "shikigami lark party read " + chat, self: [ME], me, live: roster, deliver, say: () => {}, T: passMessages("en"), ...PARTY,
      stopped: (c, m) => refused(readState(env), c, me, handoffMessages("en"), m) !== undefined }),
    refused: (who: string, id: string) => refused(readState(env), CHAT, [who], handoffMessages("en"), id, false, clock),
  };
}

test("a watch skips a confirmed follow-up and records only successful deliveries", async () => {
  const w = world();
  w.send(SENDER, "om_sent1");
  w.said("om_answer1", "First", { reply_to: "om_sent1" });
  updateState(w.env, (s) => recordWake(s, "follow", SENDER, CHAT, ["om_answer1"], w.now()));
  await w.round();
  expect(w.who()).toEqual([]);
  expect(readState(w.env).wakeCounts).toEqual({ candidates: 1, merged: 1 });
  expect(readState(w.env).chatDays?.[Math.floor(w.now() / 86_400_000)]).toEqual({ candidates: 1, merged: 1 });
  w.said("om_answer2", "Next", { reply_to: "om_sent1" });
  w.codes([1, 0]);
  await w.round();
  const received = () => coveredBy(readState(w.env), "chat", SENDER, CHAT, "om_answer2", w.now());
  expect(received()).toBe(false);
  await w.round();
  expect(received()).toBe(true);
  expect(w.who()).toEqual([SENDER, SENDER]);
});

for (const how of ["send", "partySend"] as const) test("a quote in a group wakes the session that sent the message, not the group's (" + how + ")", async () => {
  const w = world();
  w.join();
  w[how](SENDER, "om_sent1");
  w.said("om_answer1", "yes, it is on", { reply_to: "om_sent1" });
  await w.round();
  await w.round();
  expect(w.who()).toEqual([SENDER]);
  expect(w.woken[0]!.text).toContain("yes, it is on");
  expect(w.woken[0]!.text).toContain("shikigami lark party send " + CHAT + " --reply-to om_answer1");
  expect(w.woken[0]!.text).toContain(GROUP + " follows this group");
});

test("also days later, when the watch has ended; after a week it is the group's", async () => {
  const w = world();
  w.join();
  w.send(SENDER, "om_sent1");
  await w.round(3 * 24 * HOUR);
  expect(readState(w.env).watches).toEqual([]);
  w.said("om_answer1", "it is on now", { reply_to: "om_sent1" });
  await w.round();
  expect(w.who()).toEqual([SENDER]);
  w.said("om_answer2", "and still is", { reply_to: "om_sent1" });
  await w.round(SENT_KEEP_MS);
  expect(w.who()).toEqual([SENDER, GROUP]);
});

test("no text is kept with the record of who sent it", async () => {
  const w = world();
  w.send(SENDER, "om_sent1");
  expect(readState(w.env).senders).toEqual({ om_sent1: { owner: SENDER, chat: CHAT, at: T0 } });
});

test("messages for two sessions in one round: each gets its own, once", async () => {
  const w = world();
  w.join();
  w.partySend(SENDER, "om_sent1");
  w.said("om_to_group", "@leo look", toMe);
  w.said("om_to_sender", "done", { reply_to: "om_sent1" });
  w.said("om_to_group2", "@leo and this", toMe);
  await w.round();
  await w.round();
  expect(w.woken.filter((x) => x.owner === SENDER)).toHaveLength(1);
  const mine = w.woken.filter((x) => x.owner === GROUP);
  expect(mine).toHaveLength(1);
  expect(mine[0]!.text).toContain("and this");
  expect(mine[0]!.text).not.toContain("> done");
});

test("a wake that fails is tried again for the same session, and the group's does not get it meanwhile", async () => {
  const w = world();
  w.join();
  w.send(SENDER, "om_sent1");
  w.said("om_answer1", "yes", { reply_to: "om_sent1" });
  w.said("om_other", "@leo look", toMe);
  w.codes([1]);
  await w.round();
  await w.round();
  await w.round();
  expect(w.who().filter((x) => x === SENDER)).toHaveLength(2);
  expect(w.who().filter((x) => x === GROUP)).toHaveLength(1);
});

test("a reply in the topic under a message is for the session that sent the message", async () => {
  const w = world(), T = "omt_topic0001";
  w.join();
  w.partySend(SENDER, "om_sent1");
  w.chat[0]!.thread_id = T;
  w.topics.set(T, [{ message_id: "om_first", chat_id: CHAT, content: "old", thread_id: T, thread_message_position: "1", reply_to: "om_sent1", sender: { id: OWEN, name: "owen", sender_type: "user" } } as unknown as LarkMessage]);
  await w.round(31_000); // the first look only notes where the topics are
  w.topics.get(T)!.push({ message_id: "om_intopic", chat_id: CHAT, content: "found it", thread_id: T, thread_message_position: "2", reply_to: "om_first", sender: { id: OWEN, name: "owen", sender_type: "user" } } as unknown as LarkMessage);
  await w.round(31_000);
  await w.round(31_000);
  expect(w.who()).toEqual([SENDER]);
  expect(w.woken[0]!.text).toContain("found it");
});

test("the sender is closed: the group's session gets it, is told who sent it and how to open that one", async () => {
  const w = world();
  w.join();
  w.partySend(SENDER, "om_sent1");
  w.said("om_answer1", "yes", { reply_to: "om_sent1" });
  w.live([GROUP]);
  await w.round();
  expect(w.who()).toEqual([]); // missed once: look again first
  await w.round(5_000);
  expect(w.who()).toEqual([]);
  await w.round(20_000);
  await w.round();
  expect(w.who()).toEqual([GROUP]);
  expect(w.woken[0]!.text).toContain("sent by " + SENDER + ", which is closed");
  expect(w.woken[0]!.text).toContain("shikigami open bbbb0002");
});

test("a session missed for a moment still gets its answer; a roster that cannot be read says nothing", async () => {
  const w = world();
  w.join();
  w.partySend(SENDER, "om_sent1");
  w.said("om_answer1", "yes", { reply_to: "om_sent1" });
  w.live([GROUP]);
  await w.round();
  w.live([GROUP, SENDER]);
  await w.round();
  w.said("om_answer2", "sure", { reply_to: "om_sent1" });
  w.live(null);
  await w.round();
  expect(w.who()).toEqual([SENDER, SENDER]);
});

test("direct chat: the sender is closed, so the session there now gets it; with nobody there it waits for the sender", async () => {
  const w = world("p2p");
  w.send(SENDER, "om_sent1");
  w.send(THIRD, "om_sent2");
  w.said("om_answer1", "yes", { reply_to: "om_sent1" });
  w.live([THIRD]);
  await w.round();
  await w.round(20_000);
  await w.round();
  expect(w.who()).toEqual([THIRD]);
  expect(w.woken[0]!.text).toContain("sent by " + SENDER);

  const alone = world("p2p");
  alone.send(SENDER, "om_sent1");
  alone.said("om_answer1", "yes", { reply_to: "om_sent1" });
  alone.live([]);
  await alone.round();
  expect(alone.who()).toEqual([]); // missed once: look again first
  await alone.round(20_000);
  expect(alone.who()).toEqual([SENDER]);
});

test("#200: the session that waits is closed: the one that opened it is woken and has the watches of this chat, also through a closed one in between", async () => {
  const w = world("p2p");
  w.opened({ [SENDER]: THIRD, [THIRD]: GROUP });
  w.send(SENDER, "om_sent1");
  updateState(w.env, (s) => { s.watches.push({ ...s.watches[0]!, id: "om_elsewhere", chat: "oc_other00001" }); });
  w.said("om_answer1", "yes, it is on");
  w.live([GROUP]);
  await w.round();
  expect(w.who()).toEqual([]);
  await w.round(20_000);
  expect(w.who()).toEqual([GROUP]);
  expect(w.woken[0]!.text).toContain(SENDER + " waited for this and is closed");
  expect(w.woken[0]!.text).toContain("lark watch --from " + SENDER + " --to " + GROUP);
  expect(readState(w.env).watches.map((x) => [x.chat, x.owner])).toEqual([[CHAT, GROUP], ["oc_other00001", SENDER]]);
  expect(w.refused(GROUP, "om_answer1")).toBeUndefined();
  w.said("om_answer2", "one more thing", { reply_to: "om_sent1" });
  await w.round();
  expect(w.who()).toEqual([GROUP, GROUP]);
  expect(w.woken[1]!.text).not.toContain("is closed");
  expect(orphaned(readState(w.env))).toEqual([]);
});

test("#200: nobody is left: the user is told once for several messages, whose they are and since when they wait", async () => {
  const w = world("p2p"), said: string[] = [], about: Say[] = [], cleared: string[] = [];
  const tell = () => tellOrphans(w.env, "zh", w.now(), { tell: async (t, a) => { said.push(t); about.push(a); }, clear: (id) => { cleared.push(id); }, title: async () => null, log: () => {} });
  w.send(SENDER, "om_sent1");
  w.live([THIRD]);
  w.said("om_a1", "在吗", { create_time: w.at() });
  await w.round();
  await w.round(20_000);
  w.said("om_a2", "急");
  await w.round();
  await tell();
  expect(said).toEqual([]); // more may follow
  await w.round(9 * 60_000);
  await tell();
  await tell();
  expect(said).toHaveLength(1);
  expect(said[0]).toMatch(/owen 私聊里回了 2 条，还没人看。.*等了 (9|10) 分钟/);
  expect(said[0]).toContain("接手 owen 没人看的消息");
  expect(about[0]).toMatchObject({ id: "unseen:" + CHAT, tier: "fault", title: "owen 的消息没人看", open: { chat: CHAT, app: "lark" }, who: OWEN });
  expect(w.who()).toEqual([SENDER, SENDER]); // also in its inbox, should it be opened again
  expect(orphaned(readState(w.env))).toMatchObject([{ owner: SENDER, ids: ["om_a1", "om_a2"] }]);
  w.said("om_a3", "?");
  await w.round();
  await tell();
  expect(said).toHaveLength(1); // not for every message
  await w.round(15 * 60_000);
  await tell();
  expect(said).toHaveLength(1);
  expect(cleared).toEqual([]);
  // The user answers: settled, and taken off the screen.
  w.said("om_own", "来了", { sender: { id: ME, name: "leo", sender_type: "user" } });
  await w.round();
  expect(orphaned(readState(w.env))).toEqual([]);
  await tell();
  await tell();
  expect(cleared).toEqual(["unseen:" + CHAT]);
  // Later it can happen again.
  w.said("om_a4", "还有一件事");
  await w.round(); // the last look is long ago: look twice again
  await w.round(20_000);
  await w.round(60_000);
  await tell();
  expect(said).toHaveLength(2);
  expect(said[1]).toContain("回了 1 条");
});

test("#200: a session that is back, a roster that cannot be read and a paused chat start nothing", async () => {
  const w = world("p2p");
  w.opened({ [SENDER]: GROUP });
  w.send(SENDER, "om_sent1");
  w.said("om_a1", "yes");
  w.live([GROUP]);
  await w.round();
  w.live([GROUP, SENDER]);
  await w.round(20_000);
  expect(w.who()).toEqual([SENDER]);
  expect(readState(w.env).missed).toEqual({});
  w.live(null);
  w.said("om_a2", "and?");
  await w.round();
  expect(w.who()).toEqual([SENDER, SENDER]);
  w.live([GROUP]);
  setAcks(CHAT, true, w.env);
  w.said("om_a3", "收到");
  await w.round();
  await w.round(20_000);
  expect(w.who()).toEqual([SENDER, SENDER]);
  expect(orphaned(readState(w.env))).toEqual([]);
});

test("#200: watch --from moves everything one closed session waited for, not the groups it follows", async () => {
  const w = world("p2p");
  w.send(SENDER, "om_sent1");
  w.send(SENDER, "om_sent2");
  w.send(THIRD, "om_sent3");
  joinParty({ chat: "oc_other00001", owner: SENDER, cursor: 0, tenant: null, keep: true }, w.env, T0);
  noteWake(w.env, SENDER, "parked", w.now());
  expect(takeWatches(w.env, SENDER, GROUP)).toEqual({ watches: 2, chats: [CHAT], groups: ["oc_other00001"] });
  const s = readState(w.env);
  expect(s.watches.map((x) => x.owner)).toEqual([GROUP, GROUP, THIRD]);
  expect(s.senders!.om_sent1!.owner).toBe(GROUP);
  expect(s.parked).toEqual({});
  expect(party(s).members[0]!.owner).toBe(SENDER);
  w.live([GROUP, THIRD]);
  w.said("om_a1", "yes", { reply_to: "om_sent1" });
  await w.round();
  expect(w.who()).toEqual([GROUP]);
});

test("#200: who opened a session, from what ocs prints", () => {
  expect([...readSpawned(JSON.stringify([{ address: "claude-BBBB0002", spawner: "claude-aaaa0001" }, { address: "codex-1" }]))]).toEqual([["claude-bbbb0002", "claude-aaaa0001"]]);
  for (const out of [null, "", "{}", "usage"]) expect(readSpawned(out).size).toBe(0);
});

test("woken only for following the chat: other sessions that wrote there are named, and nothing is added when there are none", async () => {
  for (const mode of ["group", "p2p"] as const) {
    const w = world(mode);
    if (mode === "group") w.join(); else w.send(GROUP, "om_mine1");
    w.said("om_plain1", "@leo one", toMe);
    await w.round();
    expect(w.who()).toEqual([GROUP]);
    expect(w.woken[0]!.text).not.toContain("Perhaps not for you");
    updateState(w.env, (s) => { s.senders = { ...s.senders, om_theirs: { owner: SENDER, chat: CHAT, at: w.now() }, om_elsewhere: { owner: THIRD, chat: "oc_other00001", at: w.now() } }; });
    w.said("om_plain2", "@leo two", toMe);
    await w.round();
    const last = w.woken.at(-1)!;
    expect(last.owner).toBe(GROUP);
    expect(last.text).toContain("Perhaps not for you");
    expect(last.text).toContain(SENDER + " (om_theirs");
    expect(last.text).not.toContain(THIRD);
    expect(last.text).toContain("shikigami lark pass om_plain2 --to " + SENDER);
    // A day later, or once it is closed, it is not named any more.
    w.live([GROUP]);
    w.said("om_plain3", "@leo three", toMe);
    await w.round();
    expect(w.woken.at(-1)!.text).not.toContain("Perhaps not for you");
  }
});

test("an answer to the session's own message brings no such line", async () => {
  const w = world();
  w.join();
  w.partySend(SENDER, "om_theirs");
  w.partySend(GROUP, "om_mine1");
  w.said("om_answer1", "yes", { reply_to: "om_mine1" });
  await w.round();
  expect(w.who()).toEqual([GROUP]);
  expect(w.woken[0]!.text).not.toContain("Perhaps not for you");
});

test("--once and unwatch: the session is done with it, and the next answer is the group's", async () => {
  const w = world();
  w.join();
  w.send(SENDER, "om_once1", { once: true });
  w.said("om_answer1", "yes", { reply_to: "om_once1" });
  await w.round();
  w.said("om_answer2", "oh, and one more", { reply_to: "om_once1" });
  await w.round();
  await w.round();
  expect(w.who()).toEqual([SENDER, GROUP]);
  w.send(SENDER, "om_sent3");
  expect(removeWatch("om_sent3", w.env)).toBeTrue();
  w.said("om_answer3", "yes", { reply_to: "om_sent3" });
  await w.round();
  expect(w.who()).toEqual([SENDER, GROUP, GROUP]);
});

test("@all with a quote of another session's message wakes that session only", async () => {
  const w = world();
  w.join();
  w.partySend(SENDER, "om_sent1");
  w.said("om_all1", "@_all please read this again", { reply_to: "om_sent1" });
  w.said("om_all2", "@_all lunch");
  await w.round();
  await w.round();
  expect(w.who().sort()).toEqual([GROUP, SENDER]);
  expect(w.woken.find((x) => x.owner === SENDER)!.text).toContain("read this again");
});

test("party acks skip: a mere got-it to another session's message wakes nobody", async () => {
  const w = world();
  w.join();
  setAcks(CHAT, true, w.env);
  w.send(SENDER, "om_sent1");
  w.said("om_ack1", "收到", { reply_to: "om_sent1" });
  await w.round();
  await w.round();
  expect(w.who()).toEqual([]);
  w.said("om_answer1", "收到，但是第二步报错了", { reply_to: "om_sent1" });
  await w.round();
  expect(w.who()).toEqual([SENDER]);
});

test("the one-minute reminder: none for what went to the sender, and the sender's words do not stop the group's own", async () => {
  const w = world();
  w.join();
  w.partySend(SENDER, "om_sent1");
  w.said("om_answer1", "yes?", { reply_to: "om_sent1" });
  await w.round();
  await w.round(61_000);
  expect(w.who()).toEqual([SENDER]);
  w.said("om_ask1", "@leo which one?", toMe);
  w.codes([3]);
  await w.round();
  w.partySend(SENDER, "om_sent2");
  await w.round(61_000);
  await w.round(61_000);
  expect(w.who()).toEqual([SENDER, GROUP, GROUP]);
  expect(w.woken[2]!.text).toContain("om_ask1");
});

test("a session's lark send in a group is not taken for the user speaking", async () => {
  const w = world();
  w.join();
  publish(w.env, { owner: ME, epoch: "a", allSince: 1, targets: {}, excluded: [] } as never, undefined, T0);
  w.send(SENDER, "om_sent1");
  await w.round();
  expect(control(readState(w.env))!.held).toEqual([]);
});

function covered(w: ReturnType<typeof world>, state: "online" | "offline", excluded: string[] = []) {
  publish(w.env, { owner: ME, epoch: "a", allSince: 1, targets: {}, excluded } as never, undefined, w.now());
  updateState(w.env, (s) => { control(s)!.health[CHAT] = { owner: GROUP, misses: 2, state, at: w.now() }; });
}

test("on-call stands in for the group's closed session, but not for a sender that is there", async () => {
  const w = world();
  w.join();
  covered(w, "offline");
  w.live([SENDER]);
  w.partySend(SENDER, "om_sent1");
  w.said("om_answer1", "yes", { reply_to: "om_sent1" });
  await w.round();
  expect(w.who()).toEqual([SENDER]);
  expect(control(readState(w.env))!.jobs[CHAT]).toBeUndefined();
  // Both closed: on-call has it, once.
  w.live([]);
  w.said("om_answer2", "hello?", { reply_to: "om_sent1" });
  await w.round();
  await w.round(20_000);
  await w.round();
  expect(w.who()).toEqual([SENDER]);
  expect(control(readState(w.env))!.jobs[CHAT]!.ids).toEqual(["om_answer2"]);
});

test("the user paused the group: nobody is woken; while they write themselves it waits", async () => {
  const w = world();
  w.join();
  covered(w, "online", [CHAT]);
  w.partySend(SENDER, "om_sent1");
  w.said("om_answer1", "yes", { reply_to: "om_sent1" });
  await w.round();
  await w.round(61_000);
  expect(w.who()).toEqual([]);

  const r = world();
  r.join();
  covered(r, "online");
  updateState(r.env, (s) => { const c = control(s)!; c.held = [CHAT]; c.spoke = { [CHAT]: { at: r.now(), id: "om_user" } }; c.until = T0 + HOUR; });
  r.send(SENDER, "om_sent1");
  r.said("om_answer1", "yes", { reply_to: "om_sent1" });
  await r.round();
  expect(r.who()).toEqual([]);
  await r.round(6 * 60_000);
  await r.round();
  expect(r.who()).toEqual([SENDER]);
});

test("party fresh and takeover: what the old session sent goes with the group, what others sent does not", async () => {
  const w = world(), NEW = "claude-dddd0004";
  w.join();
  w.partySend(GROUP, "om_mine1");
  w.partySend(SENDER, "om_sent1");
  const moved = moveGroup(CHAT, GROUP, NEW, w.env, T0);
  w.live([GROUP, SENDER, NEW, THIRD]);
  w.said("om_answer1", "yes", { reply_to: "om_mine1" });
  w.said("om_answer2", "no", { reply_to: "om_sent1" });
  await w.round();
  expect(w.who().sort()).toEqual([SENDER, NEW].sort());
  (moved as { undo: () => void }).undo();
  expect(readState(w.env).senders!.om_mine1!.owner).toBe(GROUP);
  joinParty({ chat: CHAT, owner: THIRD, cursor: 0, tenant: null, takeover: true }, w.env, T0);
  expect(readState(w.env).senders!.om_mine1!.owner).toBe(THIRD);
  expect(readState(w.env).senders!.om_sent1!.owner).toBe(SENDER);
});

test("a direct chat that was handed over: every message there is its session's, whoever wrote what it quotes", async () => {
  const w = world("p2p");
  w.send(SENDER, "om_sent1");
  moveChat(w.env, { chat: CHAT, name: "owen", latest: { id: "om_sent1", position: 1, thread: null } }, THIRD, handParty, SENDER, T0);
  w.said("om_answer1", "yes", { reply_to: "om_sent1" });
  await w.round();
  await w.round();
  expect(w.who()).toEqual([THIRD]);
  release(w.env, CHAT);
  expect(readState(w.env).senders!.om_sent1!.over).toBeTrue();
});

test("the group was left: a quote of a message finds its sender while a watch still reads the chat", async () => {
  const w = world();
  w.join();
  w.partySend(SENDER, "om_sent1");
  leaveParty(CHAT, w.env);
  w.send(THIRD, "om_sent2", { chatWide: true });
  w.said("om_answer1", "yes", { reply_to: "om_sent1" });
  await w.round();
  await w.round();
  expect(w.who()).toEqual([SENDER]);
});

test("pass: the other session gets the message with what it quotes and what is around it, and only it may answer", async () => {
  const w = world();
  w.join();
  w.said("om_before", "the build is red");
  w.said("om_quoted", "which commit?");
  w.said("om_msg1", "@leo the one from noon", { ...toMe, reply_to: "om_quoted", create_time: new Date(T0).toLocaleString("sv").slice(0, 16) });
  w.said("om_after", "or the one before");
  w.codes([3]);
  await w.round();
  expect(w.who()).toEqual([GROUP]);
  await w.pass("om_msg1", SENDER, [GROUP], "you changed the build today");
  const got = w.woken.at(-1)!;
  expect(got.owner).toBe(SENDER);
  for (const part of ["the one from noon", "which commit?", "the build is red", "or the one before", "you changed the build today", "party send " + CHAT + " --reply-to om_msg1", "The chat stays with " + GROUP]) expect(got.text).toContain(part);
  expect(Buffer.byteLength(got.text)).toBeLessThan(4096);
  expect(party(readState(w.env)).members[0]!.owner).toBe(GROUP);
  expect(w.refused(GROUP, "om_msg1")).toContain("passed to " + SENDER);
  expect(w.refused(THIRD, "om_msg1")).toBeDefined();
  expect(w.refused(SENDER, "om_msg1")).toBeUndefined();
  expect(w.refused(GROUP, "om_after")).toBeUndefined();
  // Neither woken again nor reminded of it.
  await w.round(61_000);
  await w.round(61_000);
  expect(w.who()).toEqual([GROUP, SENDER]);
  // Only its new session passes it on.
  await w.pass("om_msg1", THIRD, [GROUP]);
  expect(w.who()).toEqual([GROUP, SENDER]);
  await w.pass("om_msg1", THIRD, [SENDER]);
  expect(w.refused(SENDER, "om_msg1")).toContain(THIRD);
});

test("pass: after a first word from the group's session, the receiver may still reply to that message", async () => {
  const w = world();
  w.join();
  w.said("om_msg1", "@leo why?", toMe);
  await w.round();
  expect(reserveReply(w.env, CHAT, ME, "om_msg1", GROUP)).toBeTrue();
  updateState(w.env, (s) => { s.inflight = []; s.handled.push("answered:om_msg1", "answered:om_msg1@" + GROUP); });
  await w.pass("om_msg1", SENDER);
  expect(reserveReply(w.env, CHAT, ME, "om_msg1", SENDER)).toBeTrue();
});

test("pass: a receiver that is not there, or does not get it, changes nothing", async () => {
  const w = world();
  w.join();
  w.said("om_msg1", "@leo why?", toMe);
  await w.round();
  const before = readState(w.env);
  w.live([GROUP]);
  await expect(w.pass("om_msg1", SENDER)).rejects.toThrow("not a session running");
  w.live(null);
  await expect(w.pass("om_msg1", SENDER)).rejects.toThrow("ocs who");
  w.live([GROUP, SENDER]);
  w.codes([1]);
  await expect(w.pass("om_msg1", SENDER)).rejects.toThrow("still yours");
  expect(w.refused(GROUP, "om_msg1")).toBeUndefined();
  expect(readState(w.env)).toEqual({ ...before, senders: {}, things: {} });
  // Stored, but the session closed a moment ago.
  const real = w.run;
  await expect(pass("om_msg1", SENDER, undefined, { env: w.env, run: real, P: LARK_CHAT, read: (chat) => "shikigami lark party read " + chat, self: [ME], me: [GROUP], live: w.roster, stopped: () => false, say: () => {}, T: passMessages("en"), ...PARTY,
    deliver: async (owner) => { noteWake(w.env, owner, "parked", Date.now()); return 0; } })).rejects.toThrow("still yours");
  expect(w.refused(GROUP, "om_msg1")).toBeUndefined();
});

test("pass: also out of a direct chat that belongs to one session, which keeps the rest", async () => {
  const w = world("p2p");
  w.said("om_msg1", "and the invoice?");
  moveChat(w.env, { chat: CHAT, name: "owen", latest: { id: "om_msg1", position: 1, thread: null } }, GROUP, handParty, undefined, Date.now());
  await w.pass("om_msg1", SENDER);
  expect(refused(readState(w.env), CHAT, [SENDER], handoffMessages("en"), "om_msg1")).toBeUndefined();
  expect(refused(readState(w.env), CHAT, [SENDER], handoffMessages("en"), undefined, true)).toContain(GROUP);
  expect(refused(readState(w.env), CHAT, [GROUP], handoffMessages("en"), "om_msg1")).toContain("passed to " + SENDER);
  expect(await targetOf(readState(w.env), ["--message-id", "om_msg1"], w.run)).toMatchObject({ chat: CHAT });
});

test.skipIf(process.platform === "win32")("on the command line: lark pass hands the message over, and the old session is refused", () => {
  const dir = tempDir("owner-cli-"), sent = join(dir, "dm"), calls = join(dir, "calls");
  const script = (name: string, lines: string[]) => { writeFileSync(join(dir, name), ["#!/bin/sh", ...lines].join("\n") + "\n"); chmodSync(join(dir, name), 0o755); };
  const message = JSON.stringify({ ok: true, data: { messages: [{ message_id: "om_msg1", chat_id: CHAT, content: "why is it red?", message_position: "1", sender: { id: OWEN, name: "owen" } }] } });
  script("ocs", ['case "$1" in', "  whoami) echo '" + JSON.stringify({ id: GROUP, addresses: [GROUP] }) + "' ;;",
    "  who) echo '" + JSON.stringify({ v: 1, entries: [{ id: GROUP, address: GROUP }, { id: SENDER, address: SENDER }] }) + "' ;;",
    "  dm) printf '%s\\n' \"$@\" >> '" + sent + "'; echo '{\"v\":1,\"wake\":\"accepted\",\"exit\":0}' ;;", "esac"]);
  script("lark-cli", ["echo \"$*\" >> '" + calls + "'", 'case "$1" in', "  auth) echo '" + JSON.stringify({ appId: "cli_app0001", identities: { user: { openId: ME } } }) + "' ;;", "  *) echo '" + message + "' ;;", "esac"]);
  const env = { HOME: dir, OCS_HOME: join(dir, "home"), OCS_LARK_CLI: join(dir, "lark-cli"), PATH: dir + ":/usr/bin:/bin", LANG: "en_US.UTF-8" };
  joinParty({ chat: CHAT, owner: GROUP, cursor: 0, tenant: null, keep: true }, env);
  const cli = (...args: string[]) => { const r = Bun.spawnSync([process.execPath, join(import.meta.dir, "../src/cli.ts"), "lark", ...args], { env, stdout: "pipe", stderr: "pipe" }); return { code: r.exitCode, out: r.stdout.toString() + r.stderr.toString() }; };
  const passed = cli("pass", "om_msg1", "--to", SENDER, "--note", "yours: the build");
  expect(passed.out).toContain("om_msg1");
  expect(passed.code).toBe(0);
  expect(readFileSync(sent, "utf8")).toContain("yours: the build");
  for (const args of [["reply", "--", "--message-id", "om_msg1", "--text", "hm"], ["party", "send", CHAT, "--reply-to", "om_msg1", "--", "hm"], ["party", "react", CHAT, "om_msg1", "OK"], ["pass", "om_msg1", "--to", SENDER]]) {
    const r = cli(...args);
    expect(r.out).toContain(SENDER);
    expect(r.code).toBe(4);
  }
  expect(readFileSync(calls, "utf8")).not.toMatch(/\+messages-reply|reactions create/);
}, 30_000);

test("other chat apps keep no such record", () => {
  const env = { OCS_HOME: tempDir("owner-plain-") };
  registerWatch({ id: "om_sent1", chat: CHAT, as: "user", owner: SENDER, ttlMs: HOUR, chatWide: false }, env, T0);
  expect(readState(env).senders).toBeUndefined();
});

/** The user chose a Skill as their voice. */
const withVoice = (env: NodeJS.ProcessEnv) => {
  env.SHIKIGAMI_HOME = tempDir("voice-");
  writeFileSync(join(env.SHIKIGAMI_HOME, "SKILL.md"), "Short.");
  chooseVoice(env, join(env.SHIKIGAMI_HOME, "SKILL.md"));
};

test("a passed message says to ask how to write and fits, also once the voice is off", async () => {
  const w = world();
  w.join();
  withVoice(w.env);
  let n = 0;
  for (const state of ["ok", "off"]) {
    if (state === "off") dropVoice(w.env);
    for (const length of [0, 600, ...Array.from({ length: 25 }, (_, i) => 903 + i)]) {
      const id = "om_" + String(++n).padStart(32, "x"), content = "a" + "\n".repeat(length) + "a";
      w.said(id, content);
      await w.pass(id, SENDER, [GROUP], "n".repeat(700));
      const text = w.woken.at(-1)!.text;
      expect(Buffer.byteLength(text)).toBeLessThanOrEqual(4096);
      expect(text).toContain("run shikigami voice show");
      expect(text).toContain("shikigami lark party read " + CHAT);
    }
  }
});
