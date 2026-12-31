// Answer first, then work: when nothing shows that the wake arrived, or its session has been closed, it is repeated once after a minute.
import { expect, test } from "bun:test";
import { partyNoteText } from "../../src/platforms/lark/party/cli.ts";
import { joinParty, noteReaction, party, pollParty, type PartyPollDeps } from "../../src/platforms/lark/party/party.ts";
import type { LarkMessage, LarkRun } from "../../src/platforms/lark/chat.ts";
import { noteWake, readState, type Delivered, type Roster } from "../../src/wake.ts";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { chooseVoice, dropVoice } from "../../src/voice.ts";
import { autoCleanupTempDirs, tempDir } from "../tmp";
autoCleanupTempDirs();

const ME = "ou_leo000001", OWEN = "ou_owen00001", CHAT = "oc_group00001", OWNER = "claude-aaaa0001";
const said = (n: number, content: string, over: object = {}) => ({ message_id: "om_msg" + n, chat_id: CHAT, content, message_position: String(n), msg_type: "text",
  sender: { id: OWEN, name: "owen", sender_type: "user" }, ...over }) as unknown as LarkMessage;
const toMe = { mentions: [{ id: ME, name: "leo" }] };

function group(over: Partial<PartyPollDeps> = {}, all = true) {
  const env = { OCS_HOME: tempDir("natural-") }, chat: LarkMessage[] = [], woken: string[] = [], reactions: string[] = [], asked: string[] = [];
  let clock = 1_000_000_000_000;
  const run: LarkRun = async (args) => {
    if (args[1] === "reactions") asked.push(JSON.parse(args[args.indexOf("--params") + 1]!).message_id);
    const data = args[1] === "reactions" ? { items: reactions.map((id) => ({ operator: { operator_id: id }, reaction_type: { emoji_type: "OK" } })) } : { messages: chat };
    return { code: 0, stdout: JSON.stringify({ ok: true, data }), stderr: "" };
  };
  joinParty({ chat: CHAT, owner: OWNER, cursor: 0, tenant: null, all }, env, clock);
  const deps: PartyPollDeps = { env, run, now: () => clock, log: () => {}, text: partyNoteText("en"), selfUser: ME, deliver: async (_o, text) => { woken.push(text); return 3; }, ...over }; // 3: ocs cannot say whether it arrived
  return { env, chat, woken, reactions, asked, at: () => clock, round: async (ms = 0) => { clock += ms; return pollParty(deps); } };
}

const open = (g: ReturnType<typeof group>) => party(readState(g.env)).unanswered?.[CHAT];

test("no answer a minute after the wake: one reminder, never a second", async () => {
  const g = group();
  g.chat.push(said(1, "@leo look at the server", toMe));
  await g.round();
  await g.round(30_000);
  expect(g.woken).toHaveLength(1);
  await g.round(31_000);
  expect(g.woken).toHaveLength(2);
  expect(g.woken[1]).toContain("party send " + CHAT + " --reply-to om_msg1");
  await g.round(90_000);
  expect(g.woken).toHaveLength(2);
});

test("a wake that surely arrived is not repeated, one that did not is (#583)", async () => {
  for (const [code, parked, times] of [[0, false, 1], ["deferred", false, 1], [0, true, 2], [2, false, 2], [3, false, 2], ["timeout", false, 2]] as [Delivered, boolean, number][]) {
    let g: ReturnType<typeof group>;
    g = group({ roster: async () => new Map([[OWNER, OWNER]]), deliver: async (owner, text) => { g.woken.push(text); if (parked) noteWake(g.env, owner, "parked", g.at()); return code; } });
    g.chat.push(said(1, "@leo look at the server", toMe));
    await g.round();
    for (const ms of [61_000, 21_000, 61_000]) await g.round(ms);
    expect([code, parked, g.woken.length]).toEqual([code, parked, times]);
    expect(open(g)).toBeUndefined();
  }
});

test("it arrived, but its session was closed since: repeated once; closed and opened again, it is the same session", async () => {
  for (const back of [false, true]) {
    let live: Roster = new Map([[OWNER, OWNER]]);
    const woken: string[] = [], g = group({ roster: async () => live, deliver: async (_o, text) => { woken.push(text); return 0; } });
    g.chat.push(said(1, "@leo look at the server", toMe));
    await g.round();
    live = new Map();
    await g.round(61_000);
    expect(woken).toHaveLength(1); // one miss may be a mistake
    if (back) live = new Map([[OWNER, OWNER]]);
    await g.round(21_000);
    await g.round(21_000);
    expect(woken).toHaveLength(back ? 1 : 2);
  }
});

test("a word, a reaction or the user typing it themselves is an answer", async () => {
  const g = group();
  g.chat.push(said(1, "@leo look", toMe));
  await g.round();
  g.chat.push(said(2, "on it", { sender: { id: ME } })); // without quoting it
  await g.round(61_000);
  expect(open(g)).toBeUndefined();
  g.chat.push(said(3, "@leo and this", toMe));
  await g.round();
  noteReaction(CHAT, "om_msg3", "OK", g.env, g.at());
  await g.round(61_000);
  g.chat.push(said(4, "@leo last one", toMe));
  await g.round();
  g.reactions.push(ME); // by hand in Lark
  await g.round(61_000);
  expect(open(g)).toBeUndefined();
  expect(g.woken).toHaveLength(3);
});

test("talk nobody addressed to the user brings no reminder", async () => {
  const g = group();
  g.chat.push(said(1, "lunch?"));
  await g.round();
  await g.round(61_000);
  expect(g.woken).toHaveLength(1);
});

test("the newest message counts, the clock runs from it, and an old one is let go", async () => {
  const g = group();
  g.chat.push(said(1, "@leo a", toMe));
  await g.round();
  g.chat.push(said(2, "@leo b", toMe));
  await g.round(40_000);
  await g.round(40_000);
  expect(g.woken).toHaveLength(2);
  await g.round(11 * 60_000); // the Mac slept
  expect(g.woken).toHaveLength(2);
  expect(open(g)).toBeUndefined();
});

test("the reminder to answer says to ask how to write, if the user chose a voice", async () => {
  const g = group(), dir = tempDir("voice-");
  writeFileSync(join(dir, "SKILL.md"), "Short.");
  Object.assign(g.env, { SHIKIGAMI_HOME: dir });
  chooseVoice(g.env, join(dir, "SKILL.md"));
  dropVoice(g.env);
  g.chat.push(said(1, "@leo look at the server", toMe));
  await g.round();
  await g.round(61_000);
  expect(g.woken[1]).toContain("run shikigami voice show");
});
