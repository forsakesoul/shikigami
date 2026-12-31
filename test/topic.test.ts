// One direct chat, several matters, a session for each: what the user began by hand is for the session that works on it.
import { expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { larkMessages } from "../src/platforms/lark/i18n.ts";
import { refused, handoffMessages } from "../src/platforms/lark/handoff.ts";
import type { LarkMessage, LarkRun } from "../src/platforms/lark/chat.ts";
import { LARK_CHAT } from "../src/platforms/lark/chat.ts";
import { pass, passMessages } from "../src/platforms/pass.ts";
import { lastTyped, pickTopic, projectName, withDoing, withReaders, type Room } from "../src/platforms/lark/topic.ts";
import { noteReader, pollOnce, readState, registerWatch, updateState, type Delivered, type PollDeps } from "../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const ME = "ou_leo000001", MIA = "ou_mia000001", CHAT = "oc_direct0001", HOUR = 3_600_000, T0 = Math.floor(Date.now() / 60_000) * 60_000;
const SHOP = "claude-aaaa0001", BIRD = "claude-bbbb0002", BIRD2 = "claude-bbbb0003", OTTER = "claude-cccc0004";
const ROOMS: Room[] = [{ owner: SHOP, cwd: "/h/work/shopfront" }, { owner: BIRD, cwd: "/h/code/kingfisher" }, { owner: BIRD2, cwd: "/h/code/kingfisher" }, { owner: OTTER, cwd: "/h/code/riverotter" }];
const typedAt: Record<string, number> = { [BIRD]: 1, [BIRD2]: 2, [OTTER]: 9 };

function world(rooms = ROOMS, topics = true) {
  const env = { OCS_HOME: tempDir("topic-") }, chat: LarkMessage[] = [], woken: { owner: string; text: string }[] = [];
  let clock = T0, codes: Delivered[] = [];
  const run: LarkRun = async (args) => {
    const data = args[1] === "chats" ? { chat_mode: "p2p" } : args[1] === "+messages-mget" ? { messages: chat.filter((m) => args[args.indexOf("--message-ids") + 1]!.split(",").includes(m.message_id!)) }
      : { messages: chat.filter((m) => Number(m.message_position) > seen) };
    return { code: 0, stdout: JSON.stringify({ ok: true, data }), stderr: "" };
  };
  let seen = 0;
  const pick: PollDeps["topic"] = async (m, typed, follower, chatId) => withDoing(withReaders(pickTopic([m.content ?? "", typed.content ?? ""], follower, rooms, (o) => typedAt[o] ?? 0, {}, "/h"),
    typed.time as number, follower, rooms, readState(env).readers?.[chatId] ?? {}, (o) => (typedAt[o] ? T0 - 60_000 + typedAt[o]! : 0), clock), (o) => (o === OTTER ? "mending the login page" : undefined));
  const put = (from: string, id: string, content: string, reply_to?: string) => { chat.push({ message_id: id, chat_id: CHAT, content, message_position: String(chat.length + 1), msg_type: "text", time: clock, sender: { id: from, name: from === ME ? "leo" : "mia", sender_type: "user" }, ...(reply_to ? { reply_to } : {}) } as unknown as LarkMessage); };
  return {
    env, woken, codes: (l: Delivered[]) => { codes = l; },
    /** The listing leaves out what came before now. */
    forget: () => { seen = chat.length; },
    reads: (owner: string) => updateState(env, (s) => noteReader(s, CHAT, owner, clock)),
    pass: (id: string, from: string, to: string) => pass(id, to, undefined, { env, run, P: LARK_CHAT, read: (chat) => "shikigami lark party read " + chat, self: [ME], me: [from], live: async () => new Map(rooms.map((r) => [r.owner, r.owner])), deliver: async (owner, text) => { woken.push({ owner, text }); return 0; },
      follows: () => undefined, forget: () => () => {}, stopped: () => false, say: () => {}, T: passMessages("en") }),
    types: (id: string, content: string) => put(ME, id, content), says: (id: string, content: string, to?: string) => put(MIA, id, content, to),
    sends: (owner: string, id: string, content: string, to?: string) => { put(ME, id, content, to); registerWatch({ id, chat: CHAT, as: "user", owner, ttlMs: 24 * HOUR, chatWide: false, sent: true, position: chat.length }, env, clock); },
    round: async (ms = 5_000) => {
      clock += ms;
      await pollOnce({ env, run, now: () => clock, log: () => {}, text: larkMessages("en"), selfIds: { user: ME, bot: "cli_app0001" }, roster: async () => new Map(rooms.map((r) => [r.owner, r.owner])),
        deliver: async (owner, text) => { woken.push({ owner, text }); return codes.length > 0 ? codes.shift()! : 0; }, ...(topics ? { topic: pick } : {}) });
      const out = woken.map((w) => w.owner);
      return out;
    },
  };
}
/** Three matters: the shop session's own, then two that the user begins by hand. */
async function talk(w: ReturnType<typeof world>) {
  w.sends(SHOP, "om_shop1", "please link your account again");
  w.says("om_m1", "done, I can sign in", "om_shop1");
  await w.round();
  w.types("om_hand1", "which kingfisher do you have, the newest?");
  w.says("om_m2", "no, an old one", "om_hand1");
  await w.round();
  w.types("om_hand2", "anything left after the update?");
  w.says("om_m3", "kingfisher is new now, all fine", "om_hand2");
  await w.round();
  w.types("om_hand3", "and the desktop app?");
  w.says("om_m4", "not yet. where do I get it?", "om_hand3");
  await w.round();
  w.types("om_hand4", "riverotter also needs a look");
  w.says("om_m5", "will do tonight");
  await w.round();
  w.says("om_m6", "and the sign-in works on my phone too", "om_shop1");
  await w.round();
}

test("each matter wakes its own session, and no message is left out", async () => {
  const w = world();
  await talk(w);
  expect(w.woken.map((x) => x.owner)).toEqual([SHOP, BIRD2, BIRD2, BIRD2, OTTER, SHOP]);
  expect(w.woken[1]!.text).toContain("kingfisher");
  expect(w.woken[1]!.text).toContain("--to " + SHOP);
  expect(w.woken[3]!.text).toContain("goes on with the matter");
});

test("without it the session that follows the chat got everything", async () => {
  const w = world(ROOMS, false);
  await talk(w);
  expect(new Set(w.woken.map((x) => x.owner))).toEqual(new Set([SHOP]));
  expect(w.woken).toHaveLength(6);
});

test("only the picked session answers that message, and what quotes it goes there too", async () => {
  const w = world();
  w.sends(SHOP, "om_shop1", "please link your account again");
  w.types("om_hand1", "is kingfisher up to date?");
  w.says("om_m1", "let me look", "om_hand1");
  await w.round();
  expect(refused(readState(w.env), CHAT, [SHOP], handoffMessages("en"), "om_m1")).toContain(BIRD2);
  expect(refused(readState(w.env), CHAT, [BIRD2], handoffMessages("en"), "om_m1")).toBeUndefined();
  w.says("om_m2", "it is not", "om_m1");
  expect(await w.round()).toEqual([BIRD2, BIRD2]);
});

test("a quote further up that leads to a session's message is that session's", async () => {
  const w = world();
  w.sends(BIRD, "om_bird1", "the new version is out");
  w.sends(SHOP, "om_shop1", "please link your account again");
  w.says("om_m1", "which one?", "om_bird1");
  w.forget();
  await w.round();
  w.says("om_m2", "found it, thanks", "om_m1");
  await w.round();
  w.says("om_m3", "works", "om_m2");
  expect((await w.round()).filter((o) => o !== BIRD)).toEqual([]);
});

test("nothing or two projects named: the session that follows gets it and is told", async () => {
  const w = world();
  w.sends(SHOP, "om_shop1", "please link your account again");
  w.types("om_hand1", "how was the weekend?");
  w.says("om_m1", "good!", "om_hand1");
  await w.round();
  w.types("om_hand2", "kingfisher or riverotter first?");
  w.says("om_m2", "you say", "om_hand2");
  expect(await w.round()).toEqual([SHOP, SHOP]);
  expect(w.woken[0]!.text).toContain("something the user typed there themselves");
  expect(w.woken[1]!.text).toContain(BIRD2);
  expect(w.woken[1]!.text).toContain(OTTER);
});

test("an answer to the session's own message stays with it, whatever it names", async () => {
  const w = world();
  w.types("om_hand1", "kingfisher is out");
  w.sends(SHOP, "om_shop1", "please link your account again");
  w.says("om_m1", "is that for kingfisher?");
  w.says("om_m2", "kingfisher asks for a code", "om_shop1");
  expect(new Set(await w.round())).toEqual(new Set([SHOP]));
  expect(w.woken.map((x) => x.text).join()).not.toContain("typed there");
});

test("a session in the project's folder, or in one above it, keeps it", async () => {
  for (const cwd of ["/h/code/kingfisher", "/h/code"]) {
    const w = world([{ owner: SHOP, cwd }, ...ROOMS.slice(1)]);
    w.sends(SHOP, "om_shop1", "hello");
    w.types("om_hand1", "is kingfisher up to date?");
    w.says("om_m1", "yes", "om_hand1");
    expect(await w.round()).toEqual([SHOP]);
    expect(w.woken[0]!.text).not.toContain("typed there");
  }
});

test("what the user typed before the listing begins still counts for an answer without a quote", async () => {
  const w = world();
  w.sends(SHOP, "om_shop1", "hello");
  w.types("om_hand1", "is kingfisher up to date?");
  await w.round();
  w.forget();
  w.says("om_m1", "yes");
  expect(await w.round()).toEqual([BIRD2]);
});

test("the matter ends when a session writes there, or after half an hour", async () => {
  for (const later of [false, true]) {
    const w = world();
    w.sends(SHOP, "om_shop1", "hello");
    w.types("om_hand1", "is kingfisher up to date?");
    w.says("om_m1", "yes", "om_hand1");
    await w.round();
    if (later) await w.round(31 * 60_000); else { await w.round(1_000); w.sends(SHOP, "om_shop2", "one more thing"); }
    w.types("om_hand2", "lunch?");
    w.says("om_m2", "sure", "om_hand2");
    expect(await w.round()).toEqual([BIRD2, SHOP]);
  }
});

test("a wake that fails is tried again for the same session, and nobody else gets it", async () => {
  const w = world();
  w.sends(SHOP, "om_shop1", "hello");
  w.types("om_hand1", "is kingfisher up to date?");
  w.says("om_m1", "yes", "om_hand1");
  w.codes([1]);
  await w.round();
  expect(await w.round()).toEqual([BIRD2, BIRD2]);
  await w.round();
  expect(w.woken).toHaveLength(2);
});

test("names: whole words only, no links, no folder names that say nothing", () => {
  const pick = (text: string, rooms = ROOMS) => pickTopic([text], SHOP, rooms, () => 0, { Otterbox: ["riverotter"] }, "/h");
  expect(pick("升级 kingfisher 了吗").owner).toBe(BIRD);
  expect(pick("see https://example.com/kingfisher/x").owner).toBeUndefined();
  expect(pick("kingfishers are birds").owner).toBeUndefined();
  expect(pick("Otterbox is down").owner).toBe(OTTER);
  expect(pick("riverotter-direct", [...ROOMS, { owner: "claude-dddd0005", cwd: "/h/code/riverotter-direct" }]).owner).toBe("claude-dddd0005");
  for (const cwd of ["/h", "/h/test", "/h/tk.example", "/h/x1", "/h/docs"]) expect(projectName(cwd, "/h")).toBeUndefined();
});

test("the last time the user typed in a session, without what they typed", () => {
  const dir = tempDir("history-");
  mkdirSync(join(dir, ".claude"));
  writeFileSync(join(dir, ".claude", "history.jsonl"), [{ display: "a", timestamp: 5, sessionId: "BBBB0002-1" }, { display: "b", timestamp: 9, sessionId: "bbbb0002-1" }, { display: "c", timestamp: 7, sessionId: "bbbb0003-1" }].map((x) => JSON.stringify(x)).join("\n") + "\n{torn");
  expect([...lastTyped({ HOME: dir })]).toEqual([[BIRD, 9], [BIRD2, 7]]);
  expect(lastTyped({ HOME: join(dir, "none") }).size).toBe(0);
});

test("#201: nothing is named, but one other session read the chat: it gets what answers the user's own words", async () => {
  const w = world();
  w.sends(SHOP, "om_shop1", "please link your account again");
  await w.round();
  w.types("om_hand1", "does the login page load now?");
  await w.round();
  w.reads(OTTER);
  w.says("om_m1", "it does");
  w.says("om_m2", "a bit slow though");
  expect(await w.round()).toEqual([OTTER, OTTER]);
  expect(w.woken[0]!.text).toContain("wrote something new");
  expect(w.woken[0]!.text).toContain("quoting nothing");
  expect(w.woken[0]!.text).not.toContain("answered your Lark message");
  expect(w.woken[0]!.text).toContain("the only session that read this chat");
});

test("#201: two sessions read it, or the one that follows it did too: that one is told whom to ask and what they do", async () => {
  for (const both of [[OTTER, BIRD], [OTTER, SHOP]]) {
    const w = world();
    w.sends(SHOP, "om_shop1", "please link your account again");
    await w.round();
    w.types("om_hand1", "does it load now?");
    await w.round();
    for (const o of both) w.reads(o);
    w.says("om_m1", "it does");
    expect(await w.round()).toEqual([SHOP]);
    expect(w.woken[0]!.text).toContain("quoting nothing");
    expect(w.woken[0]!.text).toContain(OTTER + " (riverotter: mending the login page)");
    expect(w.woken[0]!.text).toContain("shikigami lark pass om_m1 --to ");
  }
});

test("#201: after one pass the talk goes along, also once the other session has answered, until the first one writes", async () => {
  const w = world();
  w.sends(SHOP, "om_shop1", "please link your account again");
  await w.round();
  w.types("om_hand1", "does it load now?");
  w.says("om_m1", "it does");
  await w.round();
  expect(readState(w.env).given?.[CHAT]?.owner).toBe(SHOP);
  await w.pass("om_m1", SHOP, OTTER);
  expect(readState(w.env).given?.[CHAT]?.owner).toBe(OTTER);
  w.says("om_m2", "but slowly");
  await w.round();
  await w.round(1_000);
  w.sends(OTTER, "om_otter1", "how slowly?", "om_m1");
  w.says("om_m3", "ten seconds");
  await w.round();
  expect(w.woken.map((x) => x.owner)).toEqual([SHOP, OTTER, OTTER, OTTER]);
  expect(w.woken[2]!.text).toContain("passed to you");
  await w.round(1_000);
  w.sends(SHOP, "om_shop2", "and the account?");
  w.says("om_m4", "linked");
  await w.round();
  expect(w.woken.at(-1)!.owner).toBe(SHOP);
  expect(w.woken).toHaveLength(5);
});

test("#201: a quote still goes to the session that is quoted, after a pass too", async () => {
  const w = world();
  w.sends(SHOP, "om_shop1", "please link your account again");
  w.types("om_hand1", "does it load now?");
  w.says("om_m1", "it does");
  await w.round();
  await w.pass("om_m1", SHOP, OTTER);
  w.says("om_m2", "linked", "om_shop1");
  await w.round();
  expect(w.woken.at(-1)!.owner).toBe(SHOP);
  expect(w.woken.at(-1)!.text).toContain("answered your Lark message om_shop1");
});

test("#201: who read a chat is kept for a day, and only for chats that somebody follows", () => {
  const w = world();
  w.reads(OTTER);
  expect(readState(w.env).readers ?? {}).toEqual({});
  w.sends(SHOP, "om_shop1", "hello");
  updateState(w.env, (s) => { noteReader(s, CHAT, BIRD, T0 - 25 * HOUR); noteReader(s, CHAT, OTTER, T0); });
  expect(readState(w.env).readers).toEqual({ [CHAT]: { [OTTER]: T0 } });
});
