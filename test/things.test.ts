// #573: one person deals with the sessions of two projects in one direct chat, and nobody hands the chat to and fro.
import { expect, setSystemTime, spyOn, test } from "bun:test";
import { release } from "../src/platforms/lark/handoff.ts";
import { gate } from "../src/platforms/oncall-gate.ts";
import { aimOf, nods } from "../src/platforms/said.ts";
import { moveHost, moveMatter, type MoveDeps } from "../src/platforms/move.ts";
import { take, takeCommand } from "../src/platforms/take.ts";
import { telegramWake } from "../src/platforms/telegram/cli.ts";
import type { CliRun } from "../src/platforms/types.ts";
import { answering } from "../src/things.ts";
import { wakeCommand } from "../src/wake-cli.ts";
import { registerWatch, updateState } from "../src/wake.ts";
import { autoCleanupTempDirs } from "./tmp";
import { add, app, APPS, around, as, CHAT, codes, deliver, host, HOUR, KIM, live, ME, MIN, n, no, NOON, onPath, P, poll, QUOTES, rows, send, SHOP, start, state, TIMES, view, woken } from "./two-sessions.ts";
autoCleanupTempDirs();
around();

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
  codes.push(1);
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
  codes.push(1);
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
  codes.push(1);
  await expect(take(d, CHAT, { to: third })).rejects.toThrow("back to where it was");
  expect([state().things, state().senders]).toEqual([before.things, before.senders]);
  await take(d, CHAT, { to: third });
  expect(view()).toMatchObject({ host: { session: third }, things: [{ title: "Lamp shop", session: third }, { title: "Timetable", session: TIMES }] });
  add(KIM, "week 3", mine);
  expect(await poll()).toEqual([TIMES]);
});

test("on the command line: what a session sends is noted, and `list` shows whose it is", async () => {
  start("telegram");
  onPath(SHOP);
  const run: CliRun = async (a) => ({ code: 0, stderr: "", stdout: JSON.stringify(a[0] === "send" ? { chat: CHAT, message: { id: 41, date: Math.floor(Date.now() / 1000), text: "x", out: true, sender: { id: "700000009" }, reply_to: null, service: false } } : a[0] === "me" ? { id: "700000009" } : { messages: [], more: false }) });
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
