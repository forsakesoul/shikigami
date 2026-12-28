// Late answers in direct chats: found after the watch has ended, with few calls, and told once to the right session.
import { expect, test } from "bun:test";
import { LATE_MS, LATE_READS, lateChats, lateRound, lateUnseen } from "../src/late.ts";
import { ChatActivity } from "../src/platforms/lark/activity.ts";
import type { LarkMessage, LarkRun } from "../src/platforms/lark/chat.ts";
import { release } from "../src/platforms/lark/handoff.ts";
import { larkMessages } from "../src/platforms/lark/i18n.ts";
import { answersDirect, held, publish } from "../src/platforms/lark/routing.ts";
import { pollOnce, readState, registerWatch, removeWatch, updateState, type Delivered, type Roster } from "../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const ME = "ou_leo000001", KARL = "ou_karl00001", CHAT = "oc_direct0001", A = "claude-aaaa0001", B = "claude-bbbb0002";
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;

function world() {
  const env = { OCS_HOME: tempDir("late-") }, said: (LarkMessage & { at: number })[] = [], calls: string[] = [], woken: { owner: string; text: string }[] = [], others = Array.from({ length: 6 }, (_, i) => "oc_other000" + i);
  let clock = Math.floor(Date.now() / MIN) * MIN, live: string[] | null = [A, B], codes: Delivered[] = [], down = false, more = false;
  const list = new ChatActivity({ gap: 3 * LATE_MS, sure: 6 * HOUR, rest: true }), tick = { at: 0 }, last = new Map<string, number>();
  const run: LarkRun = async (args) => {
    const after = (name: string) => args[args.indexOf(name) + 1]!;
    calls.push(args[1]!);
    if (args[1] === "+chat-list") {
      if (down) return { code: 1, stderr: "", stdout: '{"ok":false,"error":{"type":"api_error","message":"down"}}' };
      // Something came in one of the other chats, as always.
      const next = others.shift()!;
      others.push(next);
      last.set(next, clock);
      return { code: 0, stderr: "", stdout: JSON.stringify({ ok: true, data: { chats: [...last].sort((a, b) => b[1] - a[1]).map(([chat_id]) => ({ chat_id })) } }) };
    }
    const data = args[1] === "chats" ? { chat_mode: "p2p" } : args[1] === "+messages-mget" ? { messages: said.filter((m) => after("--message-ids").split(",").includes(m.message_id!)) }
      : args[1] === "+chat-messages-list" ? { messages: said.filter((m) => m.chat_id === after("--chat-id") && m.at >= Date.parse(after("--start"))), has_more: more } : { messages: [] };
    return { code: 0, stdout: JSON.stringify({ ok: true, data }), stderr: "" };
  };
  const deliver = async (owner: string, text: string): Promise<Delivered> => { woken.push({ owner, text }); return codes.shift() ?? 0; };
  const roster = async (): Promise<Roster> => (live === null ? null : new Map(live.map((x) => [x, x])));
  const deps = { env, run, now: () => clock, log: () => {}, text: larkMessages("en"), selfIds: { user: ME }, deliver, roster };
  const say = (id: string, content: string, over: object = {}, chat = CHAT) => {
    said.push({ message_id: id, chat_id: chat, content, message_position: String(said.length + 1), msg_type: "text", sender: { id: KARL, name: "karl", sender_type: "user" }, at: clock, ...over } as never);
    last.set(chat, clock);
  };
  const w = {
    env, calls, woken, say, who: () => woken.map((x) => x.owner), state: () => readState(env), now: () => clock,
    set: (x: { live?: string[] | null; codes?: Delivered[]; down?: boolean; more?: boolean }) => { if (x.live !== undefined) live = x.live; codes = x.codes ?? codes; down = x.down ?? down; more = x.more ?? more; },
    mine: (id: string, chat = CHAT) => say(id, "words of " + id, { sender: { id: ME, name: "leo", sender_type: "user" } }, chat),
    send: (owner: string, id: string, over: object = {}, chat = CHAT) => { w.mine(id, chat); registerWatch({ id, chat, as: "user", owner, ttlMs: DAY, chatWide: false, sent: true, ...over }, env, clock); },
    round: async (ms = 10_000) => {
      clock += ms;
      await pollOnce(deps);
      return lateRound({ ...deps, list, clock: tick, free: (s, chat) => answersDirect(s, chat, ME, clock) === undefined && !held(s, chat, ME, clock) });
    },
    /** The watch was read until it ended, two days ago by now. */
    expire: async () => { await w.round(); await w.round(DAY - MIN); await w.round(2 * MIN); await w.round(DAY); calls.length = 0; },
    /** Long enough for the next list. */
    later: async (times = 1) => { for (let i = 0; i < times; i++) await w.round(LATE_MS); },
  };
  return w;
}

test("an answer after the watch has ended wakes the session that sent the message, once", async () => {
  const w = world();
  w.send(A, "om_sent1");
  await w.expire();
  expect(w.state().watches).toEqual([]);
  w.say("om_late1", "yes, go ahead");
  w.say("om_late2", "but on Tuesday");
  await w.later(3);
  expect(w.who()).toEqual([A]);
  expect(w.woken[0]!.text).toContain("yes, go ahead\n> but on Tuesday");
  expect(w.woken[0]!.text).toContain("--message-id om_late2");
  // The first answer only; a quote always.
  w.say("om_late3", "by the way, lunch?");
  await w.later(2);
  expect(w.who()).toEqual([A]);
  w.say("om_late4", "this one, I mean", { reply_to: "om_sent1" });
  await w.later(2);
  expect(w.who()).toEqual([A, A]);
});

test("nothing new costs one list every ten minutes, whatever else goes on, and the poller stays", async () => {
  const w = world(), chats = Array.from({ length: 5 }, (_, i) => "oc_direct001" + i);
  chats.forEach((c, i) => w.send(A, "om_sent1" + i, {}, c));
  await w.expire();
  await w.later(2);
  w.calls.length = 0;
  let active = true;
  for (let i = 0; i < 360; i++) active &&= (await w.round(10_000)).active; // an hour
  expect(active).toBeTrue();
  expect(w.calls.filter((c) => c === "+chat-list")).toHaveLength(6);
  expect(w.calls.filter((c) => c !== "+chat-list")).toEqual([]);
  w.say("om_late1", "done", {}, chats[3]!);
  await w.later();
  expect(w.calls.filter((c) => c === "+chat-messages-list")).toHaveLength(1);
  expect(w.who()).toEqual([A]);
  await w.round(8 * DAY);
  w.calls.length = 0;
  expect((await w.round(LATE_MS)).active).toBeFalse();
  expect(w.calls).toEqual([]);
});

test("many chats at once are read a few at a time; a list that fails reads none", async () => {
  const w = world(), chats = Array.from({ length: 9 }, (_, i) => "oc_direct002" + i);
  chats.forEach((c, i) => w.send(A, "om_sent2" + i, {}, c));
  await w.expire();
  chats.forEach((c, i) => w.say("om_late2" + i, "done", {}, c));
  w.set({ down: true });
  await w.later(3);
  expect(w.calls.filter((c) => c !== "+chat-list")).toEqual([]);
  w.set({ down: false });
  await w.later();
  expect(w.calls.filter((c) => c === "+chat-messages-list")).toHaveLength(LATE_READS);
  await w.later(2);
  expect(w.woken).toHaveLength(9);
});

for (const [name, before, after] of [
  ["answered while it was watched", (w: ReturnType<typeof world>) => w.say("om_early", "ok"), undefined],
  ["the user wrote there themselves", undefined, (w: ReturnType<typeof world>) => w.mine("om_leo1")],
  ["--once was used up", (w: ReturnType<typeof world>) => { updateState(w.env, (s) => { s.senders!.om_sent1!.over = true; }); }, undefined],
  ["unwatch", undefined, (w: ReturnType<typeof world>) => { removeWatch("om_sent1", w.env); }],
  ["unwatch of the chat", undefined, (w: ReturnType<typeof world>) => { release(w.env, CHAT); }],
] as const) test("no wake: " + name, async () => {
  const w = world();
  w.send(A, "om_sent1");
  await w.round();
  before?.(w);
  await w.expire();
  w.woken.length = 0;
  after?.(w);
  w.say("om_late1", "one more thing");
  await w.later(3);
  expect(w.woken).toEqual([]);
});

test("the user answered the late message before it was seen here", async () => {
  const w = world();
  w.send(A, "om_sent1");
  await w.expire();
  w.say("om_late1", "yes", { reply_to: "om_sent1" });
  w.mine("om_leo1");
  await w.later(2);
  expect(w.woken).toEqual([]);
});

test("two sessions wrote there: plain words are for the last one, a quote for its own", async () => {
  const w = world();
  w.send(A, "om_sent1");
  w.send(B, "om_sent2");
  await w.expire();
  w.say("om_late1", "to the first", { reply_to: "om_sent1" });
  w.say("om_late2", "and yes");
  await w.later(2);
  expect(w.who().sort()).toEqual([A, B]);
  expect(w.woken.find((x) => x.owner === B)!.text).toContain("and yes");
  expect(w.woken.find((x) => x.owner === B)!.text).not.toContain("to the first");
});

test("on-call answers there, or the user paused it, or the chat was handed over: left alone", async () => {
  const w = world();
  w.send(A, "om_sent1");
  await w.expire();
  const plan = (over: object) => publish(w.env, { owner: ME, epoch: "a", allSince: 0, targets: {}, excluded: [], ...over } as never, undefined, w.now() + LATE_MS);
  w.say("om_late1", "yes");
  plan({ targets: { [CHAT]: { chat: CHAT, scope: "person", peer: KARL, name: "karl", since: 1 } } });
  await w.later();
  plan({ allSince: 1 });
  await w.later();
  plan({ excluded: [CHAT] });
  await w.later();
  expect(w.woken).toEqual([]);
  expect(w.calls).not.toContain("+chat-messages-list");
  registerWatch({ id: "om_sent1", chat: CHAT, as: "user", owner: B, ttlMs: DAY, chatWide: true }, w.env, w.now());
  updateState(w.env, (s) => { s.watches[0]!.sole = { at: w.now() }; });
  expect(lateChats(w.state(), w.now())).toEqual([]);
});

test("the sender is closed: another session that wrote there gets it, else status says so and nobody is woken", async () => {
  const w = world();
  w.send(B, "om_sent1");
  w.send(A, "om_sent2");
  await w.expire();
  w.set({ live: [B] });
  w.say("om_late1", "yes");
  await w.later();
  expect(w.woken).toEqual([]); // missed once: look again first
  await w.round(31_000);
  expect(w.who()).toEqual([B]);
  expect(w.woken[0]!.text).toContain("sent by " + A + ", which is closed");

  const alone = world();
  alone.send(A, "om_sent1");
  await alone.expire();
  alone.set({ live: [] });
  alone.say("om_late1", "yes");
  await alone.later();
  await alone.round(31_000);
  await alone.later(2);
  expect(alone.woken).toEqual([]);
  expect(lateUnseen(alone.state(), alone.now())).toMatchObject([{ chat: CHAT, owner: A, id: "om_late1" }]);
  // Somebody writes there again.
  alone.send(B, "om_sent2");
  expect(lateUnseen(alone.state(), alone.now())).toEqual([]);
});

test("a wake that fails is tried again; sessions that cannot be listed are not taken for closed", async () => {
  const w = world();
  w.send(A, "om_sent1");
  await w.expire();
  w.say("om_late1", "yes");
  w.set({ live: null });
  await w.later();
  expect(w.woken).toEqual([]);
  w.set({ live: [A], codes: [1] });
  await w.round(31_000);
  await w.round(31_000);
  await w.later(2);
  expect(w.who()).toEqual([A, A]);
});

test("a chat with more than one read takes is not read from the start each time", async () => {
  const w = world();
  w.send(A, "om_sent1");
  await w.expire();
  w.set({ more: true });
  w.say("om_late1", "a lot");
  await w.later();
  w.set({ more: false });
  w.say("om_late2", "still talking");
  await w.later(2);
  expect(w.woken).toEqual([]);
  w.say("om_late3", "that one", { reply_to: "om_sent1" });
  await w.later(2);
  expect(w.who()).toEqual([A]);
});
