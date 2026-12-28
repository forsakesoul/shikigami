// Questions without hurry (#192): nothing rings, they wait on the list, and several answers make one wake.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { join } from "node:path";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { AppSession } from "../src/platforms/lark/oncall-app.ts";
import { ask, decide, drop, instead, openAsks, pollAsks, postpone, yesAtOnce, type Ask } from "../src/platforms/lark/oncall-ask.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { notices } from "../src/platforms/lark/notify.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const A = "claude-aaaa0001", B = "claude-bbbb0002", DAY = 86_400_000, before = process.env.OCS_HOME;
let desk: Desk, sent: string[], woken: string[][], now: number;
beforeEach(() => {
  const home = tempDir("calm-");
  process.env.OCS_HOME = join(home, "ocs");
  sent = []; woken = []; now = Date.parse("2026-12-28T12:00:00");
  const api = new OncallApi("ou_me");
  api.identity = () => "ou_me";
  api.self = async () => [];
  api.get = (async (_: string, what: string, ...args: string[]) => { if (what === "+messages-send") { sent.push(args[args.indexOf("--text") + 1]!); return { message_id: "om_" + sent.length }; } return { items: [] }; }) as never;
  desk = new Desk(api, join(home, "oncall"));
  desk.set("plan", { owner: "ou_me", epoch: "one", allSince: 0, targets: {}, excluded: [] });
  desk.set("notify", { from: 0, to: 0 });
  desk.set("locale", "zh");
  desk.present = async () => false;
  desk.exec = async (...c) => { woken.push(c); return JSON.stringify({ v: 1, wake: "delivered", exit: 0 }); };
});
afterEach(() => { desk.db.close(); if (before === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before; });
const calm = (owner: string, text: string) => ask(desk, owner, text, now, undefined, { calm: true });
const stored = (id: string) => desk.get<Ask>("ask:" + id)!;

test("nothing is sent and nothing rings, however long it waits; a list only says how many there are", async () => {
  const a = await calm(A, "Shall I refund these two players?");
  expect((await calm(A, "Shall I refund these two players?")).id).toBe(a.id);
  for (let i = 0; i < 5; i++) await pollAsks(desk, (now += DAY));
  expect([sent, notices(desk), woken]).toEqual([[], [], []]);
  expect(stored(a.id).state).toBe("open");
  expect([yesAtOnce(stored(a.id)), postpone(desk, a.id, now + DAY)]).toEqual([false, false]);
  await ask(desk, B, "Restart the test server", now);
  await ask(desk, B, "Restart the build server", now);
  await ask(desk, B, "Restart the mail server", now);
  await pollAsks(desk, (now += 3 * 3_600_000));
  expect(sent.at(-1)).toContain("1 个不急的问题");
  expect(sent.join()).not.toContain("refund");
  expect((desk.status().asks as { id: string }[]).at(-1)!.id).toBe(a.id); // after the urgent ones
});

test("several answers wake their session once, each with its question", async () => {
  const a = await calm(A, "Blue or green?"), b = await calm(A, "Ten minutes for a phone test?"), c = await calm(B, "List skipped tests?");
  decide(desk, a.id, "words", "tab", "Blue", now);
  decide(desk, b.id, "words", "tab", "At three", now);
  decide(desk, c.id, "words", "tab", "No", now);
  await pollAsks(desk, now);
  expect(woken.map((w) => w.at(-2))).toEqual([A, B]);
  for (const x of ["Blue or green?", "> Blue", "Ten minutes", "> At three"]) expect(woken[0]!.at(-1)).toContain(x);
  expect(woken[0]!.at(-1)).not.toContain("skipped");
  await pollAsks(desk, (now += 120_000));
  expect(woken).toHaveLength(2);
});

test("the session takes back only its own; without an answer it is told after two weeks", async () => {
  const a = await calm(A, "Blue or green?"), b = await calm(A, "Round corners?"), urgent = await ask(desk, A, "Restart the test server", now);
  expect([drop(desk, a.id, B, now), drop(desk, urgent.id, A, now), drop(desk, a.id, A, now), drop(desk, a.id, A, now)]).toEqual([false, false, true, false]);
  decide(desk, urgent.id, "no", "tab", undefined, now);
  await pollAsks(desk, now);
  woken = [];
  await pollAsks(desk, (now += 15 * DAY));
  expect(stored(b.id).state).toBe("expired");
  expect(woken.map((w) => w.at(-1)).join()).toContain("两周没有答复");
  expect(woken.join()).not.toContain("Blue");
});

test("not a way round: at most ten wait, and it needs no other command first", async () => {
  for (let i = 0; i < 10; i++) await calm(A, "Question " + i);
  expect(calm(A, "One more")).rejects.toThrow("--drop");
  await calm(B, "Another session");
  expect(instead(desk, A, "Is this read-only page fine?", { calm: true }, now)).toBeUndefined();
  expect(openAsks(desk)).toHaveLength(11);
});

test("the app: words answer a question without hurry, once; other requests still need the yes to the whole text", async () => {
  let may = true;
  const s = new AppSession(desk, { now: () => now, mayAct: async () => may, run: async () => "", running: () => true, touched: () => {}, tabs: () => ({}), hasRex: () => false, sessions: () => ({}) as never });
  const reply = (id: string, text: string) => s.handle(JSON.stringify({ id: 1, do: "act", act: { do: "reply", id, text } })) as Promise<{ ok?: object; error?: string }>;
  const a = await calm(A, "Blue or green?"), urgent = await ask(desk, A, "Delete the old table", now);
  expect((s.state() as { asks: object[] }).asks.at(-1)).toMatchObject({ id: a.id, calm: true, text: "Blue or green?" });
  expect(await reply(urgent.id, "yes")).toMatchObject({ error: "gone" });
  expect((await reply(a.id, "  ")).error).toBeDefined();
  may = false;
  expect(await reply(a.id, "Blue")).toMatchObject({ error: "readonly" });
  may = true;
  expect((await reply(a.id, "Blue")).error).toBeUndefined();
  expect(stored(a.id)).toMatchObject({ state: "words", words: "Blue", via: "tab" });
  expect(await reply(a.id, "Green")).toMatchObject({ error: "gone" });
  expect(stored(urgent.id).state).toBe("open");
});
