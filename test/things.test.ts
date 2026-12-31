// #573: one person deals with the sessions of two projects in one direct chat, and nobody hands the chat to and fro.
import { afterEach, beforeEach, expect, setSystemTime, spyOn, test } from "bun:test";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { wakeMessages } from "../src/i18n-wake.ts";
import type { ChatApp } from "../src/i18n.ts";
import { chatPlatform } from "../src/platforms/index.ts";
import { release } from "../src/platforms/lark/handoff.ts";
import { gate } from "../src/platforms/oncall-gate.ts";
import { aimOf, nods } from "../src/platforms/said.ts";
import { moveHost, moveMatter, type MoveDeps } from "../src/platforms/move.ts";
import { take, takeCommand, type TakeDeps } from "../src/platforms/take.ts";
import { telegramWake } from "../src/platforms/telegram/cli.ts";
import type { ChatPlatform, CliRun, Message } from "../src/platforms/types.ts";
import { answering, chatView, othersLine } from "../src/things.ts";
import { codeStamp, wakeCommand } from "../src/wake-cli.ts";
import { pollerPath, pollOnce, readState, registerWatch, updateState, type Delivered } from "../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const NOON = new Date(2026, 11, 29, 12).getTime(), MIN = 60_000, HOUR = 60 * MIN, ME = "me0001", KIM = "kim0001";
/** One works on the shop, the other on the timetable. */
const SHOP = "claude-aaaa0001", TIMES = "claude-bbbb0002";
const IDS: Record<ChatApp, [string, (n: number) => string]> = {
  lark: ["oc_direct001", (n) => "om_said" + (1000 + n)], wechat: ["wxid_zhou1", (n) => String(1000000000 + n)], dingtalk: ["cidZhou0123456789==", (n) => "msg000" + (1000 + n)],
  slack: ["D0123ABCD", (n) => "D0123ABCD/1712345678." + (100000 + n)], telegram: ["700000001", (n) => "700000001/" + n], whatsapp: ["15550100001@s.whatsapp.net", (n) => "15550100001@s.whatsapp.net/3EB0A1" + (1000 + n)],
};
const APPS = Object.keys(IDS) as ChatApp[], QUOTES = APPS.filter((a) => a !== "wechat");
const old = { ...process.env }, no = async (): Promise<never> => { throw Error("The app was called"); };
let app: ChatApp, CHAT = "", P: ChatPlatform, rows: Message[], n: number, woken: { owner: string; text: string }[], codes: Delivered[];
beforeEach(() => { setSystemTime(NOON); process.env.OCS_HOME = tempDir("things-ocs-"); process.env.SHIKIGAMI_HOME = tempDir("things-home-"); rows = []; woken = []; codes = []; n = 0; });
afterEach(() => { setSystemTime(); for (const k of ["OCS_HOME", "SHIKIGAMI_HOME", "PATH"]) if (old[k] === undefined) delete process.env[k]; else process.env[k] = old[k]; });
function start(which: ChatApp): void {
  app = which; CHAT = IDS[app][0];
  P = { ...chatPlatform(app), source: () => ({ lookup: async (_a, ids) => ({ ok: true, value: rows.filter((m) => ids.includes(m.message_id!)) }), chatMode: async () => ({ ok: true, value: "p2p" }),
    listChat: async (_a, _c, from) => ({ ok: true, value: { messages: rows.filter((m) => m.time! >= Date.parse(from)), hasMore: false } }), listThread: async () => ({ ok: true, value: [] }) }) };
}
const add = (by: string, content: string, reply_to: string | null = null) => { const id = IDS[app][1](++n); rows.push({ chat_id: CHAT, message_id: id, msg_type: "text", content, create_time: String(Date.now()), time: Date.now(), message_position: n, sender: { id: by, name: by === KIM ? "Kim" : "Me", sender_type: "user" }, reply_to, thread_id: null }); return id; };
/** What `send` and `reply` do once the message is out. */
const send = (owner: string, text: string, work = "", answers?: string) => { const id = add(ME, text, answers ?? null); registerWatch({ id, chat: CHAT, as: "user", owner, ttlMs: 24 * HOUR, chatWide: false, position: n, sent: true, said: { text, work, answers } }, process.env, Date.now(), P); return id; };
const live = new Map([SHOP, TIMES].map((x) => [x, x])), deliver = async (owner: string, text: string): Promise<Delivered> => { woken.push({ owner, text }); return codes.shift() ?? 0; };
const NAME = { en: "App", zh: "App", ja: "App", es: "App" }, NONE = { en: "", zh: "", ja: "", es: "" };
/** One round. Who was woken by it. */
const poll = async (ms = MIN) => {
  setSystemTime(Date.now() + ms);
  const from = woken.length;
  await pollOnce({ env: process.env, platform: P, run: no, now: Date.now, log: () => {}, selfIds: { user: ME }, deliver, roster: async () => live,
    text: { ...wakeMessages("en", { id: app, name: NAME, cli: "x", install: NONE, login: NONE, idHint: NONE, passThrough: "" } as never), others: (t: never, id: string) => othersLine(app, t, id, false) } as never });
  return woken.slice(from).map((w) => w.owner);
};
const state = () => readState(process.env, P), view = () => chatView(state(), app, CHAT);
const as = (me: string): TakeDeps & { said: string[] } => { const said: string[] = []; return { env: process.env, P, lang: "en", run: no, self: async () => [ME], me: me ? [me] : [], live: async () => live, deliver, find: async () => undefined, say: (x) => { said.push(x); }, said }; };
const host = (owner: string) => take(as(owner), CHAT).then(() => { woken.length = 0; });

for (const which of APPS) {
  test(which + ": the 29th of December again: two sessions, one person, and no handoff", async () => {
    start(which);
    const first = send(TIMES, "Which week does the timetable start?", "Timetable");
    setSystemTime(Date.now() + 3 * MIN);
    const second = send(SHOP, "Is the price of the blue lamp still 40?", "Lamp shop");
    expect(view().things.map((t) => [t.title, t.session, t.waits, t.asked])).toEqual([["Timetable", TIMES, "them", "Which week does the timetable start?"], ["Lamp shop", SHOP, "them", "Is the price of the blue lamp still 40?"]]);
    if (which === "wechat") {
      // Nothing can be quoted, and two wait: whoever wrote last gets it, and is told what the other one asked.
      const id = add(KIM, "week 3");
      expect(await poll()).toEqual([SHOP]);
      expect(woken[0]!.text).toContain('"Timetable" is with ' + TIMES + ", which asked: Which week does the timetable start?");
      expect(woken[0]!.text).toContain("shikigami wechat pass " + id + " --to " + TIMES);
      await takeCommand(as(SHOP), "pass", [id], { all: false, to: TIMES });
      expect(woken.at(-1)).toMatchObject({ owner: TIMES });
      expect(view().things.map((t) => [t.session, t.waits])).toEqual([[TIMES, "us"], [SHOP, "them"]]);
      woken.length = 0;
    } else {
      add(KIM, "week 3", first);
      expect(await poll()).toEqual([TIMES]);
      expect(view().things.map((t) => t.waits)).toEqual(["us", "them"]);
    }
    // Now one question is open: what quotes nothing answers it, unless a session or the user wrote since.
    add(KIM, "yes, 40");
    expect(await poll()).toEqual([SHOP]);
    send(TIMES, "Thanks, week 3 it is.");
    send(SHOP, "Good, then it stays.", "", second);
    expect(view().things.map((t) => [t.session, t.waits])).toEqual([[TIMES, null], [SHOP, null]]);
    expect(state().watches.some((w) => w.sole !== undefined)).toBe(false);
    expect(woken.map((w) => w.text).join("\n")).not.toContain(" handoff ");
    expect(await poll()).toEqual([]);
  });

  test(which + ": another session asks in a chat that one hosts: its answer comes to it, everything else goes to the host", async () => {
    start(which);
    add(KIM, "hello");
    if (which === "lark") updateState(process.env, P, (s) => { s.watches.push({ id: rows[0]!.message_id!, chat: CHAT, as: "user", owner: SHOP, created: NOON, expires: NOON + 100 * HOUR, position: 1, thread: null, chatWide: true, p2p: true, replies: [], sole: { at: NOON, seen: NOON, name: "Kim", peer: KIM } }); s.handled.push(rows[0]!.message_id!); });
    else await host(SHOP);
    setSystemTime(NOON + MIN);
    const asked = send(TIMES, "Which week does the timetable start?", "Timetable");
    expect(view()).toMatchObject({ app, host: { session: SHOP }, things: [{ title: "Timetable", session: TIMES, waits: "them" }] });
    add(KIM, "week 3");
    expect(await poll()).toEqual([TIMES]);
    // Nobody waits for them now: something new is the host's, which hears of the other matter.
    add(KIM, "Can you send me the bill for the lamp?");
    expect(await poll()).toEqual([SHOP]);
    expect(woken[1]!.text).toContain('"Timetable" is with ' + TIMES + ", which still has to answer");
    expect(view().things.map((t) => [t.session, t.waits])).toEqual([[TIMES, "us"], [SHOP, "us"]]);
    if (which !== "wechat") { add(KIM, "I meant week 4", asked); expect(await poll()).toEqual([TIMES]); }
    // The user wrote last: what comes then may answer them, so it is not taken for the answer to a session.
    send(TIMES, "Week 4 of which month?");
    add(ME, "by the way, lunch?");
    add(KIM, "yes, at one");
    expect(await poll()).toEqual([SHOP]);
    expect(view().host).toEqual({ session: SHOP });
    // The host stops: what the other session waits for goes on.
    release(process.env, CHAT, P, [SHOP]);
    expect(view()).toMatchObject({ host: null, things: [{ session: TIMES }] });
  });
}

for (const which of QUOTES.filter((a) => a !== "lark")) test(which + ": a message that another session answers is refused to the rest, also with --now, and one that is passed on belongs to one", async () => {
  start(which);
  add(KIM, "hello"); await host(SHOP); setSystemTime(NOON + MIN);
  const go = (who: string, id: string, now = false) => { const flag = which === "dingtalk" ? "--message-id" : "--reply-to"; return gate({ P, lang: "en", run: no, kind: "reply", args: [flag, id, "--text", "Yes"], owner: who, me: async () => [ME], self: () => [who], now }, process.env, undefined, () => false).catch(() => undefined); };
  const id = add(KIM, "When is the first lesson?");
  expect(await poll()).toEqual([SHOP]);
  for (const now of [false, true]) expect(await go(TIMES, id, now)).toContain(id + " is for " + SHOP);
  // Only who has it may give it away. A receiver that is not reached changes nothing.
  await expect(takeCommand(as(TIMES), "pass", [id], { all: false, to: TIMES })).rejects.toThrow("that is this session");
  const before = state();
  codes = [1];
  await expect(takeCommand(as(SHOP), "pass", [id], { all: false, to: TIMES })).rejects.toThrow("still yours");
  expect(state().things).toEqual(before.things);
  const d = as(SHOP);
  await takeCommand(d, "pass", [id], { all: false, to: TIMES, note: "yours: the timetable" });
  expect(d.said[0]).toContain("shikigami " + which + ": " + id + " is with " + TIMES);
  expect(woken.at(-1)!.text).toContain("shikigami " + which + " reply -- ");
  expect(woken.at(-1)!.text).toContain("yours: the timetable");
  expect(view().things.map((t) => [t.session, t.waits])).toEqual([[TIMES, "us"]]); // the host has none left of it
  expect(await go(SHOP, id)).toContain(id + " is for " + TIMES);
  expect(answering(state(), id)).toBe(TIMES);
});

test("whose turn it is, by the words; in doubt a matter stays open", () => {
  for (const x of ["周几能定？", "麻烦发我一份名单", "Is it ready?"]) expect([x, aimOf(x)]).toEqual([x, "asks"]);
  for (const x of ["收到，我查一下", "我看下再回你", "明天给你"]) expect([x, aimOf(x)]).toEqual([x, "owes"]);
  expect(aimOf("第三周开始")).toBeUndefined();
  expect([nods("好的"), nods("收到，谢谢"), nods("好的，第三周"), nods("week 3")]).toEqual([true, true, false, false]);
  start("telegram");
  send(TIMES, "课表从第几周开始？");
  send(TIMES, "是给新同事看的。");
  expect(view().things).toMatchObject([{ waits: "them", asked: "课表从第几周开始？", title: "课表从第几周开始？" }]);
  send(TIMES, "收到，我查一下");
  expect(view().things).toMatchObject([{ waits: "us" }]);
  expect(view().things[0]!.asked).toBeUndefined();
  send(TIMES, "x".repeat(300) + "？");
  expect([...view().things[0]!.asked!]).toHaveLength(200);
});

test("a quiet day, a chat nobody waits in, or the end of it by the session: put away, with what was asked", async () => {
  start("telegram");
  send(TIMES, "Which week?", "Timetable");
  const lamp = send(SHOP, "Is it 40?", "Lamp shop");
  updateState(process.env, P, (s) => { for (const w of s.watches) w.expires += 100 * HOUR; });
  await poll(23 * HOUR);
  expect(view().things).toHaveLength(2);
  await poll(2 * HOUR);
  expect(state().things).toEqual({});
  // An answer that quotes it still finds its session, and the matter is open again.
  add(KIM, "Yes, and is there a red one?", lamp);
  expect(await poll()).toEqual([SHOP]);
  expect(view().things).toMatchObject([{ session: SHOP, waits: "us" }]);
  updateState(process.env, P, (s) => { s.watches = []; });
  await poll();
  expect(state().things).toEqual({});
});

test("a session's message that is read before it is noted is not the user's: what another one owes stays open", async () => {
  start("telegram");
  add(KIM, "hello"); await host(SHOP); setSystemTime(NOON + MIN);
  send(TIMES, "Which week?", "Timetable");
  const owes = () => view().things.filter((t) => t.session === SHOP).map((t) => t.waits);
  add(KIM, "week 3"); await poll(20_000);
  add(KIM, "Can you send me the bill for the lamp?"); await poll(20_000);
  expect(owes()).toEqual(["us"]);
  // It is out, the poller reads it, and only then the session notes it.
  const id = add(ME, "Thanks!");
  await poll(5_000);
  registerWatch({ id, chat: CHAT, as: "user", owner: TIMES, ttlMs: 24 * HOUR, chatWide: false, position: n, sent: true, said: { text: "Thanks!" } }, process.env, Date.now(), P);
  await poll(); await poll();
  expect(owes()).toEqual(["us"]);
  // The user writes, and Kim asks once more before anybody looks: that is still open.
  add(ME, "I'll bring it"); add(KIM, "And a red lamp, do you have one?");
  await poll(20_000); await poll(); await poll();
  expect(owes()).toEqual(["us"]);
  add(ME, "Yes, we do");
  await poll(20_000);
  expect(owes()).toEqual(["us"]); // not sure yet
  await poll();
  expect(owes()).toEqual([null]);
  expect(state().typed).toEqual({});
});

test("one matter moves to another session and back; the chat stays with its host", async () => {
  start("telegram");
  add(KIM, "hello"); await host(SHOP); setSystemTime(NOON + MIN);
  const asked = send(SHOP, "Which week?", "Timetable");
  send(TIMES, "Is it 40?", "Lamp shop");
  const ran: string[][] = [], d: MoveDeps = { env: process.env, lang: "en", live: async () => live, deliver, self: async (args) => { ran.push(args); return true; } }, id = view().things[0]!.id, move = (to: string) => moveMatter("telegram", id, to, d);
  const before = state();
  codes = [1];
  await expect(move(TIMES)).rejects.toThrow("Everything is as it was");
  expect([state().things, state().senders, state().watches]).toEqual([before.things, before.senders, before.watches]);
  await expect(move("claude-gone0009")).rejects.toThrow("not running");
  await expect(moveMatter("telegram", "nothing0", TIMES, d)).rejects.toThrow("already settled");
  woken.length = 0;
  expect(await move(TIMES)).toEqual({ from: SHOP });
  expect(woken).toMatchObject([{ owner: TIMES }]);
  expect(woken[0]!.text).toContain("They were asked: Which week?");
  expect(woken[0]!.text).toContain("shikigami telegram send -- --chat 700000001");
  // That session has two there now, told apart by their ids.
  expect(view()).toMatchObject({ host: { session: SHOP }, things: [{ id, session: TIMES, moved: { from: SHOP } }, { session: TIMES }] });
  add(KIM, "week 3", asked);
  expect(await poll()).toEqual([TIMES]);
  expect(await move(SHOP)).toEqual({ from: TIMES });
  add(KIM, "or 4", asked);
  expect(await poll()).toEqual([SHOP]);
  // The chat itself: over the command that sessions use, and back to nobody.
  expect(await moveHost("telegram", CHAT, TIMES, d)).toEqual({ from: SHOP });
  expect(ran).toEqual([["telegram", "handoff", CHAT, "--to", TIMES]]);
  woken.length = 0;
  expect(await moveHost("telegram", CHAT, null, d)).toEqual({ from: SHOP });
  expect(woken.map((w) => w.owner)).toEqual([SHOP]);
  expect(view()).toMatchObject({ host: null, things: [{ session: TIMES }] });
  expect(state().tell ?? []).toEqual([]); // it was told just now
});

test("another host: what the last one had there goes along, the rest stays; a hand-over that fails leaves all as it was", async () => {
  start("telegram");
  add(KIM, "hello"); await host(SHOP); setSystemTime(NOON + MIN);
  send(SHOP, "Is it 40?", "Lamp shop"); const mine = send(TIMES, "Which week?", "Timetable"), third = "claude-cccc0003", d = { ...as(SHOP), live: async () => new Map([...live, [third, third]]) }, before = state();
  codes = [1];
  await expect(take(d, CHAT, { to: third })).rejects.toThrow("back to where it was");
  expect([state().things, state().senders]).toEqual([before.things, before.senders]);
  await take(d, CHAT, { to: third });
  expect(view()).toMatchObject({ host: { session: third }, things: [{ title: "Lamp shop", session: third }, { title: "Timetable", session: TIMES }] });
  add(KIM, "week 3", mine);
  expect(await poll()).toEqual([TIMES]);
});

test("on the command line: what a session sends is noted, and `list` shows whose it is", async () => {
  const bin = tempDir("ocs-bin-"), ocs = join(bin, "ocs"), now = Math.floor(Date.now() / 1000);
  writeFileSync(ocs, "#!/bin/sh\n[ \"$1\" = whoami ] && echo '{\"id\":\"" + SHOP + "\",\"name\":\"one\"}'\nexit 0\n"); chmodSync(ocs, 0o755);
  process.env.PATH = bin + ":" + old.PATH;
  start("telegram"); P = chatPlatform("telegram");
  const run: CliRun = async (a) => ({ code: 0, stderr: "", stdout: JSON.stringify(a[0] === "send" ? { chat: CHAT, message: { id: 41, date: now, text: "x", out: true, sender: { id: "700000009" }, reply_to: null, service: false } } : a[0] === "me" ? { id: "700000009" } : { messages: [], more: false }) });
  // One runs already, as far as the command can see: none is started.
  mkdirSync(dirname(pollerPath(process.env, "telegram")), { recursive: true });
  writeFileSync(pollerPath(process.env, "telegram"), JSON.stringify({ pid: process.pid, interval: 5, started: Date.now(), lastPoll: Date.now(), code: codeStamp() }));
  const cli = { ...telegramWake("en"), binary: () => "telegram", runner: () => run };
  const out: string[] = [], log = spyOn(console, "log").mockImplementation((x) => { out.push(String(x)); }), error = spyOn(console, "error").mockImplementation(() => {});
  try {
    updateState(process.env, P, (s) => { s.watches.push({ id: "700000001/40", chat: CHAT, as: "user", owner: TIMES, created: Date.now(), expires: Date.now() + HOUR, position: 40, thread: null, chatWide: true, p2p: true, replies: [], sole: { at: Date.now(), seen: Date.now(), name: "Kim" } }); });
    await wakeCommand(cli, { positional: ["send", "--chat", CHAT, "--text", "Is it 40?"], flags: new Map() }).catch(() => {});
    expect(view()).toMatchObject({ host: { session: TIMES }, things: [{ session: SHOP, waits: "them", asked: "Is it 40?" }] });
    expect(state().senders!["700000001/41"]).toMatchObject({ owner: SHOP });
    out.length = 0;
    await wakeCommand(cli, { positional: ["list", CHAT], flags: new Map() });
    expect(out.join("\n")).toContain('"Is it 40?"  → ' + SHOP + "  waits for them: Is it 40?");
    expect(out.join("\n")).toMatch(/claude-bbbb0002.*whole chat/);
  } finally { log.mockRestore(); error.mockRestore(); }
}, 120_000);
