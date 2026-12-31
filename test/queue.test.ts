// #573: what a session wants to say waits while another one's matter is half said in the same chat.
import { expect, setSystemTime, spyOn, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { decide, openAsks } from "../src/platforms/lark/oncall-ask.ts";
import { setReview } from "../src/platforms/lark/know.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { dropWaiting, moveMatter, sendNow, type MoveDeps } from "../src/platforms/move.ts";
import { gate } from "../src/platforms/oncall-gate.ts";
import { take } from "../src/platforms/take.ts";
import { telegramWake } from "../src/platforms/telegram/cli.ts";
import type { CliRun } from "../src/platforms/types.ts";
import { whatsappWake } from "../src/platforms/whatsapp/cli.ts";
import { enqueue, halfSaid, queueRound, type QueueDeps, type Turn } from "../src/queue.ts";
import { wakeCommand, type WakeCli } from "../src/wake-cli.ts";
import { updateState } from "../src/wake.ts";
import { autoCleanupTempDirs } from "./tmp";
import { add, app, APPS, around, as, CHAT, codes, deliver, host, HOUR, KIM, live, ME, MIN, no, NOON, onPath, P, poll, send, SHOP, start, state, TIMES, told, view, woken } from "./two-sessions.ts";
autoCleanupTempDirs();
around();

const LAMP = "Is the blue lamp still 40?";
const turn = (owner: string, text = LAMP, answers?: string): Turn => ({ env: process.env, P, run: no, owner, to: { chat: CHAT, text }, answers, sub: answers ? "reply" : "send", flags: new Map([["need", "looked it up"]]), args: ["--text", text] });
/** What a session's command does: the id in the queue, or undefined when it may go out. */
const says = async (owner: string, text = LAMP, answers?: string) => { const o = turn(owner, text, answers), half = await halfSaid(o); return half && enqueue(o, half, false); };
let went: { args: string[]; id: string }[] = [], result: { code: number | null; out: string };
const self: QueueDeps["self"] = async (args, more) => { went.push({ args, id: more.SHIKIGAMI_QUEUED! }); if (result.code === 0) send(args[args.indexOf("--to") + 1]!, args.at(-1)!); return result; };
/** A round of the poller, with the look at the queue at its end. What went out in it. */
const round = async (ms = MIN) => { await poll(ms); const from = went.length; await queueRound({ env: process.env, P, run: no, zh: false, name: app, deliver, log: () => {}, self }); return went.slice(from).map((x) => x.args.at(-1)); };
const begin = (which: Parameters<typeof start>[0]) => { start(which); went = []; result = { code: 0, out: "" }; send(TIMES, "Which week does the timetable start?", "Timetable"); setSystemTime(Date.now() + 3 * MIN); };

for (const which of APPS) test(which + ": it waits while the other matter is half said, and goes out by itself once that is settled", async () => {
  begin(which);
  const said = await says(SHOP);
  expect(said).toContain('"Timetable" of ' + TIMES + " is half said there, they were asked: Which week");
  expect(said).toContain("--urgent '<why>'");
  expect(await says(SHOP)).toContain("waits its turn already");
  expect(view().queue).toMatchObject([{ session: SHOP, text: LAMP, thing: null, after: view().things[0]!.id }]);
  expect(await round()).toEqual([]);
  add(KIM, "week 3");
  expect(await round()).toEqual([]); // that session still has to answer
  send(TIMES, "Thanks, that is all.");
  expect(await round()).toEqual([LAMP]);
  expect(went[0]!.args).toEqual([which, "send", "--need", "looked it up", "--to", SHOP, "--", "--text", LAMP]);
  expect(state().queue).toEqual([]);
  expect(view().things.map((t) => [t.session, t.waits])).toEqual([[TIMES, null], [SHOP, "them"]]);
  expect(woken.map((w) => w.owner)).toEqual([TIMES]); // nobody was woken for the waiting
});

test("nobody answers: it goes out after ten quiet minutes, one after the other", async () => {
  begin("telegram");
  await says(SHOP); await says(SHOP, "And the red one?");
  expect(await round(5 * MIN)).toEqual([]);
  expect(await round(2 * MIN)).toEqual([LAMP, "And the red one?"]);
});

test("what is an answer does not wait, nor does anything in a group", async () => {
  begin("telegram");
  const id = add(KIM, "Do you have a red lamp?", null);
  await host(SHOP); await poll();
  send(TIMES, "Which week is it now?");
  const asked = add(KIM, "Can you send the bill?", null);
  updateState(process.env, P, (s) => { s.things!.lamp = { id: "lamp", chat: CHAT, owner: SHOP, title: "Lamp", since: Date.now(), at: Date.now(), waits: "us", got: { id: asked } }; });
  expect(await says(SHOP, "Here it is.")).toBeUndefined();
  expect(await says(SHOP, "Here it is.", asked)).toBeUndefined();
  updateState(process.env, P, (s) => { delete s.things!.lamp; });
  expect(await says(SHOP, "One more thing.")).toContain("Not sent yet");
  updateState(process.env, P, (s) => { s.queue = []; for (const w of s.watches) w.p2p = false; });
  expect(await says(SHOP, "One more thing.")).toBeUndefined();
  expect(id).toBeString();
});

test("something new was said meanwhile and nobody knows what it is about: it goes back to its session", async () => {
  begin("telegram");
  add(KIM, "hello"); await host("claude-cccc0003"); live.set("claude-cccc0003", "claude-cccc0003");
  try {
    await says(SHOP);
    add(KIM, "week 3");
    expect(await round()).toEqual([]);
    send(TIMES, "Fine, thanks."); woken.length = 0;
    add(KIM, "By the way, can you send me the price of the blue lamp?");
    expect(await round()).toEqual([]);
    expect(woken.map((w) => w.owner)).toEqual(["claude-cccc0003"]);
    expect(await round(11 * MIN)).toEqual([]);
    expect(woken.map((w) => w.owner)).toEqual(["claude-cccc0003", SHOP]);
    expect(woken[1]!.text).toContain("> Kim: By the way, can you send me the price of the blue lamp?");
    expect(woken[1]!.text).toContain("Your message was: " + LAMP);
    expect(state().queue).toEqual([]);
    // The user wrote there: that is theirs to judge as well.
    send(TIMES, "Which room?"); await says(SHOP);
    add(ME, "I'll ask about the lamp myself");
    expect(await round(3 * MIN)).toEqual([]);
    expect(await round(11 * MIN)).toEqual([]);
    expect(woken.at(-1)).toMatchObject({ owner: SHOP });
    expect(woken.at(-1)!.text).toContain("I'll ask about the lamp myself");
    expect(went).toEqual([]);
  } finally { live.delete("claude-cccc0003"); }
});

test("a check stops it when its turn comes: the session hears why. Not known whether it went out: it is not sent again", async () => {
  begin("telegram");
  await says(SHOP);
  result = { code: 4, out: "shikigami telegram: Not sent: the user paused everything." };
  codes.push(1); // the session is not reached
  expect(await round(11 * MIN)).toHaveLength(1);
  expect(state().queue).toHaveLength(1);
  expect(await round()).toHaveLength(1);
  expect(woken.at(-1)!.text).toContain("the user paused everything");
  expect(state().queue).toEqual([]);
  await says(SHOP);
  updateState(process.env, P, (s) => { s.things!.t = { ...Object.values(s.things!)[0]!, id: "t", owner: TIMES, waits: "them", at: Date.now() }; });
  await says(SHOP);
  result = { code: null, out: "" };
  expect(await round(11 * MIN)).toHaveLength(1);
  expect(woken.at(-1)!.text).toContain("not known whether");
  // Ended in the middle of it, by a restart.
  result = { code: 0, out: "" };
  updateState(process.env, P, (s) => { s.things!.t!.at = Date.now(); });
  await says(SHOP);
  updateState(process.env, P, (s) => { s.queue![0]!.sending = Date.now(); });
  expect(await round(MIN)).toEqual([]);
  expect(await round(6 * MIN)).toEqual([]);
  expect(woken.at(-1)!.text).toContain("not known whether");
  expect(state().queue).toEqual([]);
});

test("the user sends it now or not at all; with its matter it moves to another session, and back when that fails", async () => {
  begin("telegram");
  send(SHOP, "Hello", "Lamp shop");
  updateState(process.env, P, (s) => { for (const t of Object.values(s.things!)) if (t.owner === TIMES) t.waits = "them"; });
  await says(SHOP);
  const d: MoveDeps = { env: process.env, lang: "en", live: async () => live, deliver, self: async () => true }, id = view().queue[0]!.id, mine = view().things.find((t) => t.session === SHOP)!.id;
  expect(view().queue[0]!.thing).toBe(mine);
  codes.push(1);
  await expect(moveMatter("telegram", mine, TIMES, d)).rejects.toThrow("as it was");
  expect(view().queue[0]!.session).toBe(SHOP);
  await moveMatter("telegram", mine, TIMES, d);
  expect(view().queue[0]!.session).toBe(TIMES);
  await moveMatter("telegram", mine, SHOP, d);
  result = { code: 4, out: "Not sent: paused" };
  await expect(sendNow("telegram", id, d, self)).rejects.toThrow("Not sent: paused");
  await expect(sendNow("telegram", id, d, self)).rejects.toThrow("not waiting any more");
  await says(SHOP); result = { code: 0, out: "" };
  await sendNow("telegram", view().queue[0]!.id, d, self);
  expect(view().queue).toEqual([]);
  updateState(process.env, P, (s) => { for (const t of Object.values(s.things!)) if (t.owner === TIMES) t.waits = "them"; });
  await says(SHOP, "And the red one?");
  await dropWaiting("telegram", view().queue[0]!.id, d);
  expect(woken.at(-1)!.text).toContain("does not want this message");
  await expect(dropWaiting("telegram", id, d)).rejects.toThrow("not waiting any more");
  // With the whole chat, what the host has in line goes along, unless the hand-over fails.
  await host(SHOP); await says(SHOP, "And the green one?");
  codes.push(1);
  await expect(take(as(SHOP), CHAT, { to: TIMES })).rejects.toThrow();
  expect(view().queue[0]!.session).toBe(SHOP);
  await take(as(SHOP), CHAT, { to: TIMES });
  expect(view().queue[0]!.session).toBe(TIMES);
});

/** `shikigami <app> send` as a session runs it. What the app was told to send, what was said, and the exit code. */
async function command(cli: WakeCli, chat: string, text: string, flags: [string, string | true][] = []) {
  const sent: string[][] = [], out: string[] = [], had = process.exitCode, run: CliRun = async (a) => {
    if (a[0] === "send" || a[0] === "messages" && a[1] === "send") sent.push([...a]);
    return { code: 0, stderr: "", stdout: JSON.stringify(a[0] === "send" ? { chat, message: { id: 41 + sent.length, date: Math.floor(Date.now() / 1000), text, out: true, sender: { id: "700000009" }, reply_to: null, service: false } } : a[0] === "me" ? { id: "700000009" } : a[0] === "auth" ? { success: true, data: { authenticated: true, linked_jid: "15550100009@s.whatsapp.net" }, error: null } : { success: true, data: { messages: [{ ChatJID: chat, MsgID: "AAAA1", SenderJID: chat, FromMe: false, Timestamp: new Date(NOON).toISOString(), Text: "hello", DisplayText: "hello" }] }, messages: [], more: false }) };
  };
  const log = spyOn(console, "log").mockImplementation((x) => { out.push(String(x)); }), error = spyOn(console, "error").mockImplementation((x) => { out.push(String(x)); });
  try {
    process.exitCode = 0;
    await wakeCommand({ ...cli, binary: () => "x", runner: () => run }, { positional: ["send", "--chat", chat, "--text", text], flags: new Map(flags) });
    return { sent: sent.length, out: out.join("\n"), code: Number(process.exitCode) };
  } finally { process.exitCode = had ?? 0; log.mockRestore(); error.mockRestore(); }
}
const URGENT: [string, string][] = [["urgent", "the shop closes in five minutes"]];

test("on the command line: it waits, an urgent one goes first and the other session hears of it", async () => {
  begin("telegram"); onPath(SHOP); await poll(0);
  const waits = await command(telegramWake("en"), CHAT, LAMP);
  expect(waits).toMatchObject({ sent: 0, code: 0 });
  expect(waits.out).toContain("Not sent yet");
  await expect(command(telegramWake("en"), CHAT, "Now?", [["urgent", ""]])).rejects.toThrow("needs the reason");
  const now = await command(telegramWake("en"), CHAT, "The shop closes, is it 40?", URGENT);
  expect(now).toMatchObject({ sent: 1, code: 0 });
  expect(told()).toContain(TIMES);
  expect(told()).toContain("because it is urgent: the shop closes in five minutes");
  // The one in line is sent by the same command, which does not queue it again.
  const id = view().queue[0]!.id;
  updateState(process.env, P, (s) => { s.queue![0]!.sending = Date.now(); });
  process.env.SHIKIGAMI_QUEUED = id;
  try { expect(await command(telegramWake("en"), CHAT, LAMP, [["to", SHOP]])).toMatchObject({ sent: 1 }); } finally { delete process.env.SHIKIGAMI_QUEUED; }
}, 60_000);

test("urgent gets by nothing else: a pause, the user's own words, a trial, 'show me first' and the hourly limit hold", async () => {
  begin("telegram"); onPath(SHOP);
  const main = new Desk(); main.set("locale", "en"); main.exec = async () => ""; main.present = async () => false; main.prepare();
  const dir = join(process.env.SHIKIGAMI_HOME!, "oncall", "telegram"); mkdirSync(dir, { recursive: true });
  const side = new Desk(undefined, dir);
  side.set("plan", { owner: "me", epoch: "e", allSince: 0, targets: { [CHAT]: { scope: "person", name: "Kim", chat: CHAT, peer: "p", since: 1 } }, excluded: [] });
  try {
    const go = () => command(telegramWake("en"), CHAT, LAMP, URGENT);
    side.set("paused", Date.now());
    expect(await go()).toMatchObject({ sent: 0, code: 4, out: expect.stringContaining("paused everything") });
    side.set("paused", null);
    setReview(side, CHAT, true);
    expect(await go()).toMatchObject({ sent: 0, code: 4, out: expect.stringContaining("wants to see messages to this chat first") });
    setReview(side, CHAT, false);
    // The user's own words, and a trial in a chat that a session has. Asked through the gate itself, with the same answer to "does it wait".
    const free = (run: CliRun) => gate({ P, lang: "en", run, kind: "send", args: ["--chat", CHAT, "--text", LAMP], owner: SHOP, me: async () => [ME], self: () => [SHOP], turn: async () => undefined }, process.env, () => main, () => true);
    add(ME, "I am on it");
    expect(await free(no)).toContain("it is theirs until");
    setSystemTime(Date.now() + HOUR);
    await host(SHOP);
    side.set("trial", true);
    expect(await free(no)).toContain("wants to see messages to this chat first");
  } finally { side.db.close(); main.db.close(); }
  begin("whatsapp"); onPath(SHOP);
  writeFileSync(join(process.env.OCS_HOME!, "whatsapp", "pace.json"), JSON.stringify(Array.from({ length: 20 }, (_, i) => ({ at: Date.now() - i * 1000, chat: "x", print: "" }))));
  expect(await command(whatsappWake("en"), CHAT, LAMP, URGENT)).toMatchObject({ sent: 0, code: 4, out: expect.stringContaining("20 messages went out within an hour") });
}, 60_000);

test("the user's yes to a message counts once: it is not used up while the message waits", async () => {
  begin("telegram");
  const main = new Desk(); main.set("locale", "en"); main.exec = async () => ""; main.present = async () => false; main.prepare();
  const dir = join(process.env.SHIKIGAMI_HOME!, "oncall", "telegram"); mkdirSync(dir, { recursive: true });
  const side = new Desk(undefined, dir);
  side.set("plan", { owner: "me", epoch: "e", allSince: 0, targets: { [CHAT]: { scope: "person", name: "Kim", chat: CHAT, peer: "p", since: 1 } }, excluded: [] });
  setReview(side, CHAT, true);
  setSystemTime(Date.now() + HOUR);
  try {
    const go = (waits: boolean) => gate({ P, lang: "en", run: no, kind: "send", args: ["--chat", CHAT, "--text", LAMP], owner: SHOP, me: async () => [ME], self: () => [SHOP], turn: async () => (waits ? "waits" : undefined) }, process.env, () => main, () => true);
    expect(await go(false)).toContain("wants to see");
    decide(main, openAsks(main)[0]!.id, "yes");
    expect(await go(true)).toBe("waits");
    expect(await go(false)).toBeUndefined();
    expect(await go(false)).toContain("wants to see");
  } finally { side.db.close(); main.db.close(); }
});
