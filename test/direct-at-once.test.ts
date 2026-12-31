// #627: in a chat of two people everything the other one writes is for the user. It wakes the session in the round that finds it, quoted or not.
import { describe, expect, test } from "bun:test";
import { memberLine, partyNoteText } from "../src/platforms/lark/party/cli.ts";
import { partyMessages } from "../src/platforms/lark/party/i18n.ts";
import { joinParty, party, pollParty, type JoinInput } from "../src/platforms/lark/party/party.ts";
import type { LarkMessage, LarkRun } from "../src/platforms/lark/chat.ts";
import { noteWake, readState, type Delivered } from "../src/wake.ts";
import { APPS, KIM, SHOP, add, around, host, poll, send, start } from "./two-sessions.ts";
import { tempDir } from "./tmp";

describe.each(APPS)("%s", (which) => {
  around();
  test("the session that has the chat asked something: an answer without a quote wakes it at once, and so does what follows", async () => {
    start(which);
    add(KIM, "hello");
    await host(SHOP);
    send(SHOP, "Which colour should the lamp be?");
    add(KIM, "the blue one");
    expect(await poll(5_000)).toEqual([SHOP]);
    add(KIM, "lunch now");
    expect(await poll(5_000)).toEqual([SHOP]);
  });
});

const ME = "ou_me000001", CHAT = "oc_chat00001", MINUTE = 60_000;
function joined(mode: "p2p" | "group" | undefined, over: Partial<JoinInput> = {}, code: Delivered = 0) {
  const env = { OCS_HOME: tempDir("direct-") }, chat: LarkMessage[] = [], woken: string[] = [], later: boolean[] = [], logged: string[] = [];
  let clock = 1_000_000_000_000, looks = 0;
  const run: LarkRun = async (args) => {
    if (args[1] === "chats") { looks++; return mode === undefined ? { code: 1, stdout: JSON.stringify({ ok: false, error: { type: "net", message: "down" } }), stderr: "" } : { code: 0, stdout: JSON.stringify({ ok: true, data: { chat_mode: mode } }), stderr: "" }; }
    return { code: 0, stdout: JSON.stringify({ ok: true, data: { messages: chat } }), stderr: "" };
  };
  joinParty({ chat: CHAT, owner: "claude-aaaa0001", cursor: 0, tenant: null, keep: true, ...over }, env, clock);
  const L = partyMessages("en");
  return { env, woken, later, logged, looks: () => looks, now: () => party(readState(env)).members[0]!,
    say: (n: number, content: string, by = "ou_kim00001") => { chat.push({ message_id: "om_msg" + n, chat_id: CHAT, content, message_position: String(n), msg_type: "text", sender: { id: by, name: "kim", sender_type: "user" } } as unknown as LarkMessage); },
    line: () => { const s = readState(env); return memberLine(party(s).members[0]!, 0, { ...L } as never, 0, false, s); },
    round: (ms = 0) => { clock += ms; return pollParty({ env, run, now: () => clock, log: (x) => { logged.push(x); }, text: partyNoteText("en"), selfUser: ME, settleMs: 8_000, digestMs: 3 * MINUTE, deliver: async (_o, text, wait) => { woken.push(text); later.push(wait === true); return code; } }); } };
}

test("a direct chat joined as a group, also before this was noted: nothing is collected, and the kind of chat is asked once", async () => {
  for (const over of [{ all: true }, {}, { mentionOnly: true }]) {
    const g = joined("p2p", over);
    g.say(1, "Which day suits you?", ME);
    g.say(2, "Friday");
    await g.round();
    expect(g.woken).toHaveLength(1);
    expect(g.woken[0]).toContain("in your direct chat " + CHAT);
    expect(g.woken[0]).not.toContain("group " + CHAT);
    g.say(3, "I am off now");
    await g.round(5_000);
    expect(g.woken).toHaveLength(2);
    expect(g.later).toEqual([false, false]); // nor does it wait for the end of a turn
    expect(g.looks()).toBe(1);
    expect(g.now().direct).toBe(true);
    expect(g.line()).toContain("direct chat, every message at once");
  }
});

test("a group still collects small talk, and says what waits and until when", async () => {
  const g = joined("group", { all: true });
  g.say(1, "lunch now");
  await g.round();
  expect(g.woken).toEqual([]);
  expect(g.line()).toMatch(/1 message\(s\) waiting, delivered by \d\d:\d\d/);
  await g.round(3 * MINUTE);
  expect(g.woken).toHaveLength(1);
  expect(g.line()).not.toContain("waiting");
});

test("#628: the log says woke only when the wake waits neither for the end of a turn nor for a session", async () => {
  for (const [code, wake, says] of [[0, "accepted", "woke claude-aaaa0001"], ["deferred", "deferred", "queued until its turn ends: claude-aaaa0001"], [0, "parked", "parked, no live session: claude-aaaa0001"]] as const) {
    const g = joined("group", { all: true }, code);
    noteWake(g.env, "claude-aaaa0001", wake, Date.now()); // as runDm does
    g.say(1, "lunch now");
    await g.round();
    await g.round(3 * MINUTE);
    expect(g.later).toEqual([true]);
    expect(g.logged.filter((x) => x.startsWith("party: " + says))).toHaveLength(1);
  }
});

test("Lark does not say what kind of chat it is: taken for a group, and asked again later", async () => {
  const g = joined(undefined, { all: true });
  g.say(1, "lunch now");
  await g.round();
  expect(g.now().direct).toBeUndefined();
  g.say(2, "back at two");
  await g.round(5_000);
  expect(g.looks()).toBe(2);
  expect(g.woken).toEqual([]);
});

test("joining says what really happens", () => {
  for (const lang of ["en", "zh", "ja", "es"] as const) {
    const L = partyMessages(lang), direct = L.partyJoined(CHAT, "claude-aaaa0001", true, false, true, true), group = L.partyJoined(CHAT, "claude-aaaa0001", true, false, true, false);
    expect(direct).not.toBe(group);
    expect(direct).toMatch(/at once|马上|すぐ|enseguida/);
    expect(group).toMatch(/collected for a few minutes|攒几分钟|数分まとめて|se junta unos minutos/);
  }
});
