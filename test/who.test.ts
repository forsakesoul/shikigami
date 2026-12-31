// Whom a session is about to write to: what it gets to know about them, in every chat app, and what it does not.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setChatVoice } from "../src/chat-voice.ts";
import { CHAT_APPS, type ChatApp } from "../src/i18n.ts";
import { chatPlatform } from "../src/platforms/index.ts";
import { setTrait } from "../src/platforms/lark/card.ts";
import { addContact } from "../src/platforms/lark/contact.ts";
import { addImpression } from "../src/platforms/lark/impression.ts";
import { befriend } from "../src/platforms/lark/friends.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { HIDDEN, keyOf, link, metBeside, move, setApart, unmeet } from "../src/platforms/lark/people.ts";
import { setPronoun } from "../src/platforms/lark/pronoun.ts";
import { cmdWho, recipientLines } from "../src/platforms/who.ts";
import { lastTyped } from "../src/typed.ts";
import { readState, updateState } from "../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const ME = ["claude-0a0b0c0d", "tab"], ID: Record<ChatApp, string> = { lark: "ou_made_up_1", wechat: "wxid_madeup1", dingtalk: "DtMadeUp1", slack: "U0MADEUP1", telegram: "700000001", whatsapp: "15550100001@s.whatsapp.net" };
const kept = { home: process.env.SHIKIGAMI_HOME, ocs: process.env.OCS_HOME, claude: process.env.CLAUDE_CONFIG_DIR };
let desk: Desk;
beforeEach(() => {
  process.env.SHIKIGAMI_HOME = tempDir("who-home-"); process.env.OCS_HOME = tempDir("who-ocs-"); process.env.CLAUDE_CONFIG_DIR = tempDir("who-claude-");
  desk = new Desk();
});
afterEach(() => {
  desk.db.close();
  for (const [k, v] of [["SHIKIGAMI_HOME", kept.home], ["OCS_HOME", kept.ocs], ["CLAUDE_CONFIG_DIR", kept.claude]] as const) if (v === undefined) delete process.env[k]; else process.env[k] = v;
});
const ask = (name: string, typed = true, me: readonly string[] = ME, ...more: string[]) => { const out: string[] = []; expect(cmdWho([name, ...more], "en", chatPlatform, () => me, process.env, (l) => out.push(l), () => typed)).toBe(0); return out.join("\n"); };
/** Somebody at work with a name of their own, as that app keeps it. */
const colleague = (app: ChatApp, tone = "polite") => {
  const k = keyOf(app, ID[app]);
  if (app === "lark") { setTrait(desk, k, "Mara Quill", "title", "Designer"); setTrait(desk, k, "Mara Quill", "call", "Quill"); setTrait(desk, k, "Mara Quill", "tone", tone); }
  else { move(desk, k, "work"); setApart(desk, k, "Mara Quill", "relation", "colleague"); setApart(desk, k, "Mara Quill", "call", "Quill"); setApart(desk, k, "Mara Quill", "tone", tone); }
  return k;
};

for (const app of CHAT_APPS) {
  test(app + ": a colleague is told once, again when it changed, and with the command that writes to them", () => {
    colleague(app);
    const first = ask("Mara Quill", false);
    expect(first).toContain(app === "lark" ? "Designer" : "colleague");
    expect(first).toContain("politely and in full");
    expect(first).toContain('"Quill"');
    expect(first).toContain("shikigami " + app + " send -- ");
    expect(first).toContain(ID[app]);
    expect(first).toContain("What the user says about them now comes first");
    const again = ask("quill", false); // by what they are called
    expect(again).toContain("The same as you were told before");
    expect(again).not.toContain("politely");
    expect(again).toContain(ID[app]);
    expect(ask("Mara Quill", false, ["claude-11112222"])).toContain("politely"); // another session
    colleague(app, "brief");
    expect(ask("Mara Quill", false)).toContain("Changed since you were told");
  });
  test(app + ": --check says the same about the recipient, once, and nothing about somebody who is not noted", () => {
    const to = { person: ID[app] }, look = () => recipientLines(process.env, chatPlatform(app), to, ME, "en").join("\n");
    expect(look()).toBe("");
    colleague(app);
    expect(look()).toContain("politely and in full");
    expect(look()).toBe("");
    expect(ask("Mara Quill")).toContain("The same as you were told before");
    expect(recipientLines(process.env, chatPlatform(app), {}, ME, "en")).toEqual([]);
  });
  test(app + ": nobody of that name: no guess, and a hidden app says nothing", () => {
    expect(ask("Mara Quill")).toContain("Do not guess");
    colleague(app);
    expect(ask("Mara")).toContain("Names like it: Mara Quill");
    desk.set(HIDDEN, [app]);
    for (const n of ["Mara Quill", "Mara"]) { const out = ask(n); expect(out).toContain("Nothing is noted"); expect(out).not.toContain("Quill, "); expect(out).not.toContain("politely"); }
    expect(recipientLines(process.env, chatPlatform(app), { person: ID[app] }, ME, "en")).toEqual([]);
  });
}

for (const app of ["wechat", "telegram", "whatsapp"] as const) {
  const k = keyOf(app, ID[app]);
  const set = () => { for (const [w, v] of [["relation", "sister"], ["city", "Osaka"], ["met", "at school"], ["about", "keeps bees"], ["tone", "casual"], ["call", "Pip"], ["mention", "beekeeper"]] as const) setApart(desk, k, "Pia Lund", w, v); setPronoun(desk, k, "Pia Lund", "she"); };
  test(app + ": of private life only how to write to them, and only for what the user typed", () => {
    set();
    const out = ask("Pia Lund");
    for (const s of ["sister", "casually", "Pip", "she", "never put it into the message, and tell nobody"]) expect(out).toContain(s);
    for (const s of ["Osaka", "school", "bees", "beekeeper"]) expect(out).not.toContain(s);
    for (const n of ["Pia Lund", "Pip", "Pia", k]) { const woken = ask(n, false, ["claude-22223333"]); expect(woken).toContain("Nothing is noted"); for (const s of ["sister", "Lund,", "Names like", ID[app]]) if (n !== k || s !== ID[app]) expect(woken).not.toContain(s); }
    expect(ask("Pia")).not.toContain("Names like"); // no trying out of names
  });
  test(app + ": unsorted: what to call them and how, but nothing about what they are to the user", () => {
    setApart(desk, k, "Pia Lund", "call", "Pip"); setApart(desk, k, "Pia Lund", "relation", "landlady", Date.now(), "read");
    expect(ask("Pia Lund")).toContain("Pip");
    setPronoun(desk, k, "Pia Lund", "she");
    const out = ask("Pia Lund", true, ["claude-22223333"]);
    expect(out).toContain("Pip"); for (const s of ["landlady", "mention them"]) expect(out).not.toContain(s);
  });
}

for (const app of CHAT_APPS) test(app + ": how the user writes in that chat goes before the tone towards the person", () => {
  colleague(app);
  const chat = { lark: "oc_made_up_1", wechat: ID.wechat, dingtalk: "cidMadeUp1", slack: "D0MADEUP1", telegram: ID.telegram, whatsapp: ID.whatsapp }[app], side = app === "lark" ? desk : new Desk(undefined, join(process.env.SHIKIGAMI_HOME!, "oncall", app));
  side.set("plan", { owner: "me", epoch: "e", allSince: 0, targets: { [chat]: { scope: "person", name: "Mara Quill", chat, peer: ID[app], since: 1 } }, excluded: [] });
  if (side !== desk) side.db.close();
  setChatVoice(chat, "one line, no greeting");
  const out = ask("Mara Quill");
  expect(out).toContain("one line, no greeting"); expect(out).toContain("Quill"); expect(out).not.toContain("politely");
  expect(ask("Mara Quill")).toContain("The same as you were told before");
  expect(recipientLines(process.env, chatPlatform(app), { chat }, ["claude-33334444"], "en").join()).toContain("one line, no greeting");
  setChatVoice(chat, "");
  expect(ask("Mara Quill")).toContain("politely");
});

test("send --check beside Lark: who it goes to, and nothing goes out", async () => {
  const { whatsappWake } = await import("../src/platforms/whatsapp/cli.ts"), { wakeCommand } = await import("../src/wake-cli.ts");
  colleague("whatsapp");
  const bin = tempDir("who-bin-"), path = process.env.PATH; // an ocs of the test, not the real one
  writeFileSync(join(bin, "ocs"), "#!/bin/sh\necho '{\"id\":\"claude-0a0b0c0d\"}'\n", { mode: 0o755 }); process.env.PATH = bin + ":" + path;
  const no = () => { throw Error("must not run"); }, said: string[] = [], log = console.log;
  console.log = (l: string) => { said.push(l); };
  try { for (const [flags, rest] of [[new Map([["check", true]]), []], [new Map(), ["--check"]]] as const) await wakeCommand({ ...whatsappWake("en"), binary: () => "made-up", runner: () => no as never, send: no as never }, { positional: ["send", "--chat", ID.whatsapp, "--text", "Hello there", ...rest], flags: flags as Map<string, string | true> }); } finally { console.log = log; process.env.PATH = path; }
  expect(said).toHaveLength(2);
  expect(JSON.parse(said[0]!)).toMatchObject({ sent: false, recipient: [expect.stringContaining("politely")] });
});

test("somebody who is not to be noted stays unknown", () => {
  metBeside(desk, "telegram:-100", "Chess", [{ who: "telegram:5", name: "Olle Brandt", last: 1 }]);
  expect(ask("Olle Brandt")).toContain("Only the name is noted");
  unmeet(desk, "telegram:5");
  expect(ask("Olle Brandt")).toContain("Nothing is noted");
});

test("several of one name: which one, not what each is to the user", () => {
  colleague("lark");
  setTrait(desk, "ou_made_up_2", "Mara Quill", "title", "Lawyer");
  setApart(desk, "wechat:wxid_other1", "Mara Quill", "relation", "aunt");
  const out = ask("Mara Quill");
  for (const s of ["More than one", "Designer", "Lawyer", "WeChat"]) expect(out).toContain(s);
  for (const s of ["aunt", "politely"]) expect(out).not.toContain(s);
  expect(ask("Mara Quill", false)).not.toContain("WeChat");
  expect(ask("Mara Quill", true, ME, "--app", "wechat")).toContain("aunt");
  expect(ask("ou_made_up_2")).toContain("Lawyer");
});

test("one person with two accounts: work first, and nothing of the private one", () => {
  const k = colleague("lark");
  setApart(desk, "wechat:wxid_other1", "Mara Quill", "tone", "casual");
  link(desk, { app: "lark", key: k, name: "Mara Quill" }, { app: "wechat", key: "wechat:wxid_other1", name: "Mara Quill" }, "said");
  const out = ask("Mara Quill");
  expect(out).toContain("politely"); expect(out).not.toContain("casually"); expect(out).toContain("also have an account on: WeChat");
  expect(ask("Mara Quill", false, ["claude-22223333"])).not.toContain("WeChat");
});

test("known by name and by id in one app is one person, and the chat tells who it is", () => {
  setApart(desk, "wechat:@pialund", "Pia Lund", "tone", "casual");
  expect(ask("Pia Lund")).toContain("no id is noted");
  befriend(desk, { key: "wechat:@pialund", chat: "wxid_pia001", name: "Pia Lund" }, true);
  expect(ask("Pia Lund")).toContain("--wxid wxid_pia001");
});

test("wrong use says how, and the user's own terminal remembers nothing", () => {
  const out: string[] = [], run = (...a: string[]) => cmdWho(a, "en", chatPlatform, () => [], process.env, (l) => out.push(l), () => true);
  const err = console.error; console.error = () => {};
  try { expect(run()).toBe(2); expect(run("Mara", "--app", "github")).toBe(2); expect(run("--what")).toBe(2); } finally { console.error = err; }
  expect(run("--help")).toBe(0);
  colleague("slack");
  for (let i = 0; i < 2; i++) { out.length = 0; run("Mara", "Quill"); expect(out.join("\n")).toContain("politely"); }
  expect(readState(process.env, chatPlatform("slack")).told).toBeUndefined();
});

test("after the context was compacted it is told again", () => {
  colleague("slack");
  ask("Mara Quill");
  const dir = join(process.env.CLAUDE_CONFIG_DIR!, "projects", "p");
  mkdirSync(dir, { recursive: true });
  const rec = (x: object, at: number) => JSON.stringify({ timestamp: new Date(at).toISOString(), ...x });
  writeFileSync(join(dir, "0a0b0c0d-0000-4000-8000-000000000000.jsonl"), [rec({ type: "user" }, 1), rec({ type: "system", subtype: "compact_boundary" }, Date.now() + 1000)].join("\n") + "\n");
  expect(ask("Mara Quill")).toContain("politely");
  updateState(process.env, chatPlatform("slack"), () => {});
});

test("only what the user typed counts as theirs", () => {
  const user = (kind: string | undefined, content: unknown = "hi", more = {}) => JSON.stringify({ type: "user", ...(kind ? { origin: { kind } } : {}), message: { content }, ...more });
  const queued = (kind: string) => JSON.stringify({ type: "attachment", attachment: { type: "queued_command", origin: { kind } } }), result = user(undefined, [{ type: "tool_result", content: "x" }]);
  expect(lastTyped([user("human"), result])).toBe(true);
  expect(lastTyped([user("peer"), queued("human"), result])).toBe(true);
  expect(lastTyped([user("human"), user("task-notification"), result])).toBe(true);
  expect(lastTyped([user("human"), user(undefined, "a hint", { isMeta: true })])).toBe(true);
  expect(lastTyped([user("human"), user("human", "x", { isSidechain: true }), user("peer")])).toBe(false);
  expect(lastTyped([user("human"), result, queued("peer"), result])).toBe(false);
  expect(lastTyped([user("human"), user(undefined, "[ocs wake] x", { isMeta: true })])).toBe(false);
  expect(lastTyped([user(undefined, "no word of where from")])).toBe(false);
  expect(lastTyped([])).toBe(false);
});

test("a number is given only when the user typed the request, and never by itself", () => {
  for (const app of CHAT_APPS) {
    const k = colleague(app);
    addContact(desk, k, "Mara Quill", "phone", "138 0000 1234");
    addImpression(desk, k, "Mara Quill", "Has a pottery shop in Chiang Mai");
    const plain = ask("Mara Quill", true, ME, "--app", app);
    expect(plain).not.toContain("1234");
    expect(plain).not.toContain("pottery");
    const asked = ask("Mara Quill", true, ME, "--app", app, "--contact");
    expect(asked.replace(/\D/g, "")).toContain("13800001234");
    expect(asked).toContain("Use it only for what the user asked now");
    // Woken by a message, or in an agent that cannot tell: not even that there is one.
    const other = ask("Mara Quill", false, ME, "--app", app, "--contact");
    expect(other).toBe(ask("Nobody Known", false, ME, "--contact"));
    expect(other).not.toContain("1234");
    desk.set(HIDDEN, [app]);
    expect(ask("Mara Quill", true, ME, "--app", app, "--contact")).not.toContain("1234");
    desk.set(HIDDEN, []);
  }
});
