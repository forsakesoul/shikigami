// All of WeChat at once: who is counted, whom the AI reads about, and what sessions wrote is not taken for the user's.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { appendFileSync, mkdirSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { LarkMessage } from "../src/platforms/lark/chat.ts";
import { ASKS_A_DAY, befriend, befriended, friend, friends } from "../src/platforms/lark/friends.ts";
import type { GroupReader } from "../src/platforms/lark/groups.ts";
import { forget } from "../src/platforms/lark/know.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { apart, metIn, setApart, unmeet } from "../src/platforms/lark/people.ts";
import { People, peopleView } from "../src/platforms/lark/people-view.ts";
import { catchUp, sessionsSince } from "../src/platforms/lark/session-lines.ts";
import { MOST, progress, sweep, sweepStep, unsweep, type Room } from "../src/platforms/lark/sweep.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const DAY = 86_400_000, NOW = new Date(2026, 11, 30, 12).getTime(), LIN = "wechat:wx_lin", MUM = "wechat:wx_mum";
let main: Desk, chats: Record<string, LarkMessage[]>, rooms: Room[], prompts: string[], answer: (prompt: string) => object[], id: string, cuts: Record<string, number>, n = 0;
const said = (who: string, at: number, content: string, name = who) => ({ message_id: "m" + ++n, time: at, msg_type: "text", content, sender: { id: who, name } }) as unknown as LarkMessage;
/** So many days of talk, two lines from each side a day. */
const talk = (who: string, days: number) => Array.from({ length: days }, (_, d) => [said("wx_me", NOW - d * DAY - 1, "明天去吗 " + d), said(who, NOW - d * DAY - 2, "去 " + d), said("wx_me", NOW - d * DAY - 3, "几点 " + d), said(who, NOW - d * DAY - 4, "九点 " + d)]).flat();
const person = (who: string, days: number) => { chats[who] = talk(who, days); rooms.push({ chat: who, name: "名字" + who, group: false, at: NOW - 1 }); };
const reader: GroupReader = { owner: "wx_me", ours: () => false, past: async (c, k) => { if (!chats[c]) throw Error("closed"); return chats[c]!.slice(0, k); }, group: async (c) => chats[c]!, size: async () => undefined, title: async () => "", cut: (c) => cuts[c] };
/** As the program does it, every 20 seconds. */
const run = async (steps = 300, from = NOW) => { for (let i = 0; i < steps; i++) { const at = from + i * 20_000; await sweepStep(main, reader, async () => rooms, at, () => false); await befriended(main, reader, at); } };
beforeEach(() => {
  chats = {}; rooms = []; prompts = []; cuts = {}; answer = () => [];
  main = new Desk(undefined, tempDir("sweep-"));
  main.set("locale", "zh");
  main.agent = (...a: string[]) => {
    if (a[0] === "spawn") { prompts.push(a.at(-1)!); id = a[a.indexOf("--run-id") + 1]!; return { id }; }
    return a[0] === "result" ? { id, state: "ended", code: 0, residual: false, reply: JSON.stringify({ about: answer(prompts.at(-1)!) }) } : {};
  };
});
afterEach(() => main.db.close());

test("a WeChat that cannot say whether it is up to date costs no chat its tries", async () => {
  person("wx_lin", 5); sweep(main, true, NOW);
  const read = reader.past; let asked = 0;
  reader.past = async () => { asked++; throw Object.assign(Error("x"), { later: true }); };
  try { await run(30); } finally { reader.past = read; }
  expect(asked).toBeGreaterThan(3);
  expect(main.get("sweep")).toMatchObject({ left: [{ chat: "wx_lin" }], missed: 0 });
});
test("nothing is read before the user says yes", async () => {
  person("wx_lin", 5);
  await run(5);
  expect([progress(main), prompts, metIn(main.db)]).toEqual([undefined, [], []]);
});
test("reads about those talked with on most days, and tells who had nothing to note", async () => {
  person("wx_lin", 9); person("wx_he", 5);
  chats.wx_shop = [said("wx_shop", NOW - 1, "大促"), said("wx_shop", NOW - 2, "大促"), said("wx_shop", NOW - 3, "大促"), said("wx_shop", NOW - 4, "大促")]; rooms.push({ chat: "wx_shop", name: "店", group: false, at: NOW });
  answer = (p) => (p.includes("明天去吗 8") ? [{ what: "about", value: "一起爬山", proof: [1, 2] }] : []);
  sweep(main, true, NOW);
  await run(2);
  expect(progress(main)).toMatchObject({ on: true, counted: [1, 3] });
  await run(20, NOW + 60_000);
  expect(friends(main).map((f) => [f.key, f.auto])).toEqual([[LIN, true], ["wechat:wx_he", true]]);
  expect(apart(main.db).map((x) => [x.key, x.text, x.by])).toEqual([[LIN, "一起爬山", "read"]]);
  expect(progress(main)).toMatchObject({ people: 2, learned: 1, none: 1, since: "2026-12-22" });
  const lin = peopleView(main, [], NOW, "zh", new Set(["wechat"])).people.find((p) => p.id === LIN)!;
  expect(lin.sides[0]!.parts.find((p) => p.what === "met")).toMatchObject({ text: "私聊", by: "group" });
});
test("so many people, and so many questions a day", async () => {
  for (let i = 0; i < MOST + 3; i++) person("wx_p" + i, 4);
  sweep(main, true, NOW);
  await run(300);
  expect([friends(main).length, prompts.length, metIn(main.db).length]).toEqual([MOST, ASKS_A_DAY, MOST + 3]);
  await run(100, NOW + DAY + 1000);
  expect(progress(main)).toMatchObject({ people: MOST, none: MOST });
});
test("of family only what they are is noted, and they are not read again", async () => {
  person("wx_mum", 9);
  answer = () => [{ what: "about", value: "聊做饭", proof: [1] }, { what: "relation", value: "妈妈", kind: "family", signs: ["address"], proof: [1] }];
  sweep(main, true, NOW);
  await run(10);
  chats.wx_mum = [...talk("wx_mum", 9).map((m) => ({ ...m, time: Number((m as { time?: number }).time) + 5 * DAY }) as unknown as LarkMessage), ...chats.wx_mum!];
  await run(10, NOW + 6 * DAY);
  expect([apart(main.db).map((x) => x.what), prompts.length, friend(main, MUM)!.kin]).toEqual([["relation"], 1, true]);
});
test("in groups it goes by who talks with the user, and a group is asked about once", async () => {
  const at = NOW - DAY;
  chats["1@chatroom"] = [...[0, 1].flatMap((d) => [0, 1, 2].flatMap((i) => [said("wx_me", at - d * DAY - i * 7_200_000, "周末去吗 " + i), said("wx_lin", at - d * DAY - i * 7_200_000 + 60_000, "去 " + i, "林秋"), said("wx_me", at - d * DAY - i * 7_200_000 + 120_000, "好 " + i)])),
    ...Array.from({ length: 30 }, (_, i) => said("wx_loud", at - 12 * 3_600_000 - i * 1000, "刷屏 " + i, "话多"))];
  rooms.push({ chat: "1@chatroom", name: "周末徒步", group: true, at });
  sweep(main, true, NOW);
  await run(10);
  expect(metIn(main.db).map((m) => [m.name, m.groups])).toEqual([["林秋", { "wechat:1@chatroom": "周末徒步" }]]);
  expect([prompts.length, progress(main)]).toMatchObject([1, { people: 1, none: 1 }]);
});
test("what sessions wrote is not the user's talk, and what came before it is", async () => {
  person("wx_lin", 9); person("wx_he", 9);
  cuts = { wx_lin: 0, wx_he: NOW - 3 * DAY };
  sweep(main, true, NOW);
  await run(10);
  expect(friends(main).map((f) => f.key)).toEqual(["wechat:wx_he"]);
  expect(prompts[0]).not.toContain("明天去吗 2");
  expect(prompts[0]).toContain("明天去吗 3");
});
test("stops, goes on, and is forgotten without the user's own words", async () => {
  person("wx_lin", 9);
  answer = () => [{ what: "about", value: "一起爬山", proof: [1] }];
  setApart(main, "wechat:wx_he", "何田", "relation", "朋友", NOW);
  sweep(main, true, NOW);
  await run(2);
  sweep(main, false);
  await run(10);
  expect(prompts).toEqual([]);
  sweep(main, true, NOW);
  await run(10);
  expect(prompts).toHaveLength(1);
  unsweep(main);
  expect([apart(main.db).map((x) => x.text), friends(main), metIn(main.db), progress(main)]).toEqual([["朋友"], [], [], undefined]);
  sweep(main, true, NOW); forget(main);
  expect(progress(main)).toBeUndefined();
});
test("whom the user left out or switched off does not come back", async () => {
  person("wx_lin", 9); person("wx_he", 9);
  unmeet(main, LIN);
  sweep(main, true, NOW);
  await run(10);
  expect(friends(main).map((f) => f.key)).toEqual(["wechat:wx_he"]);
  befriend(main, friend(main, "wechat:wx_he")!, false);
  for (const c in chats) chats[c] = chats[c]!.map((m) => ({ ...m, time: Number((m as { time?: number }).time) + 31 * DAY }) as unknown as LarkMessage);
  rooms = rooms.map((r) => ({ ...r, at: r.at + 31 * DAY }));
  await run(10, NOW + 31 * DAY);
  expect([friends(main), progress(main)!.people]).toEqual([[], 0]);
});
test("somebody found by it can be left out on their card", async () => {
  person("wx_lin", 9);
  sweep(main, true, NOW);
  await run(10);
  expect(peopleView(main, [], NOW, "zh").people[0]!.drop).toBe(true);
  new People(main, () => []).drop(LIN);
  expect([friends(main), peopleView(main, [], NOW, "zh").people]).toEqual([[], []]);
});
test("reads the transcripts once, then only what was added, and forgets them", async () => {
  const dir = tempDir("lines-"), line = (at: number, cmd: string, name = "Bash") => JSON.stringify({ timestamp: new Date(at).toISOString(), message: { content: [{ type: "tool_use", name, input: { command: cmd } }] } }) + "\n";
  const at = { claude: dir, codex: join(dir, "none") } as Parameters<typeof catchUp>[2], db = main.db, x = join(dir, "projects/a/b/x.jsonl"), old = join(dir, "projects/a/old.jsonl"), now = Date.now(), pace = { ms: 60_000, busy: () => false, rest: async () => {} };
  const lines = () => (db.query("select count(*) n from sent_lines").get() as { n: number }).n;
  mkdirSync(join(dir, "projects/a/b"), { recursive: true });
  writeFileSync(old, "{}\n"); utimesSync(old, new Date(now - 30 * DAY), new Date(now - 30 * DAY));
  writeFileSync(x, line(now - 2 * DAY, "./send.sh '到了吗\n\"我\"在门口'") + line(now - DAY, "wechat-use send --text='好' --wxid wx_he") + line(now - DAY, "wechat-use history wx_ma") + line(now - DAY, "wechat-use send wx_ma", "Write"));
  expect(await catchUp(db, now - 100 * DAY, at, pace)).toBe(true);
  const own = [{ at: now - 3 * DAY, text: "我自己打的" }, { at: now - 2 * DAY + 60_000, text: "到了吗 \"我\"在门口" }];
  expect([sessionsSince(db, "wx_lin", own), sessionsSince(db, "wx_he", []), sessionsSince(db, "wx_ma", own.slice(0, 1)), sessionsSince(db, "wx_ma", [], now - 5)]).toEqual([now - 2 * DAY + 60_000, now - DAY, undefined, now - 5]);
  // Only what was added: the part before it is not looked at again, so nothing is there twice.
  const size = statSync(x).size;
  writeFileSync(x, " ".repeat(size - 1) + "\n");
  appendFileSync(x, line(now - DAY / 2, "wechat-use send --wxid wx_ma") + line(now, "wechat-use send --wxid wx_half").slice(0, 40));
  expect([await catchUp(db, now - 100 * DAY, at, pace), lines(), sessionsSince(db, "wx_ma", [])]).toEqual([true, 3, now - DAY / 2]);
  appendFileSync(x, line(now, "wechat-use send --wxid wx_half").slice(40));
  expect([await catchUp(db, now - 100 * DAY, at, pace), lines()]).toEqual([true, 4]);
  // Shorter than before: that one is read anew. Gone: what it said still holds.
  writeFileSync(x, line(now - DAY, "wechat-use send --wxid wx_he"));
  expect([await catchUp(db, now - 100 * DAY, at, pace), lines()]).toEqual([true, 1]);
  rmSync(x);
  expect([await catchUp(db, now - 100 * DAY, at, pace), lines()]).toEqual([true, 1]);
  // As old as the oldest transcript: who knows what was before it.
  db.run("update sent_files set done=? where path=''", [now - 3 * DAY]);
  expect(sessionsSince(db, "wx_he", [])).toBe(0);
  forget(main);
  expect(lines()).toBe(0);
});
test("stops in between and goes on there, also while the computer is busy", async () => {
  const dir = tempDir("lines-"), at = { claude: dir, codex: join(dir, "none") } as Parameters<typeof catchUp>[2], now = Date.now(), rests: number[] = [], pace = { ms: -1, busy: () => true, rest: async (ms: number) => { rests.push(ms); } };
  mkdirSync(join(dir, "projects/a"), { recursive: true });
  const row = JSON.stringify({ timestamp: new Date(now).toISOString(), type: "tool_use", command: "wechat-use send --wxid wx_he" }) + "\n", fill = "x".repeat(1_000_000) + "\n";
  writeFileSync(join(dir, "projects/a/x.jsonl"), (row + fill.repeat(9)).repeat(2));
  let calls = 1;
  while (!(await catchUp(main.db, 0, at, pace))) calls++;
  expect([calls > 1, rests.length, (main.db.query("select count(*) n from sent_lines").get() as { n: number }).n]).toEqual([true, 3, 2]);
  expect(rests.every((ms) => ms > 0)).toBe(true);
});
test("on a busy computer it takes a step every five minutes", async () => {
  person("wx_lin", 5);
  sweep(main, true, NOW);
  for (let i = 0; i < 60; i++) await sweepStep(main, reader, async () => rooms, NOW + i * 20_000, () => true); // twenty minutes
  expect(friends(main)).toHaveLength(1);
});
test("a chat in which sessions wrote is not looked up again", async () => {
  person("wx_lin", 9);
  cuts = { wx_lin: NOW - DAY };
  let asked = 0;
  const from = { ...reader, cut: (c: string) => { asked++; return cuts[c]; } };
  for (let i = 0; i < 10; i++) { if (i === 0) sweep(main, true, NOW); await sweepStep(main, from, async () => rooms, NOW + i * 20_000, () => false); await befriended(main, from, NOW + i * 20_000); }
  await befriended(main, from, NOW + 2 * DAY);
  expect([asked, prompts.length]).toEqual([1, 1]);
});
test("says why it stands still, also before the first chat was counted", async () => {
  const wechat = new Desk(undefined, tempDir("sweep-wechat-")), why = (now = NOW) => { const p = progress(main, now)!; return [p.counted, p.why]; };
  Object.assign(wechat, { app: "wechat" }); main.others.push(wechat);
  wechat.set("plan", { owner: "wx_me", epoch: "e", allSince: 0, targets: {}, excluded: [] });
  try {
    person("wx_lin", 5); person("wx_he", 5);
    sweep(main, true, NOW);
    expect(why()).toEqual([[0, 0], undefined]);
    await sweepStep(main, reader, async () => { throw Error("closed"); }, NOW, () => false);
    expect(why()).toEqual([[0, 0], "unread"]);
    sweep(main, true, NOW);
    await sweepStep(main, reader, async () => rooms, NOW, () => false);
    expect(why()).toEqual([[0, 2], undefined]);
    await sweepStep(main, { ...reader, ready: async () => false }, async () => rooms, NOW, () => false);
    expect(why()).toEqual([[0, 2], "records"]);
    await sweepStep(main, reader, async () => rooms, NOW, () => true);
    expect(why()).toEqual([[0, 2], "busy"]);
    main.set("paused", { groups: [] });
    expect(why()).toEqual([[0, 2], "paused"]);
    main.set("paused", null); wechat.set("error", "closed");
    expect(why()).toEqual([[0, 2], "unread"]);
    wechat.set("error", null); wechat.set("plan", { ...wechat.plan()!, owner: "wx_other" });
    expect(why()).toEqual([[0, 2], "account"]);
    wechat.set("plan", { ...wechat.plan()!, owner: "wx_me" });
    await sweepStep(main, reader, async () => rooms, NOW + 6 * 60_000, () => false);
    expect(why(NOW + 6 * 60_000)).toEqual([[1, 2], undefined]);
  } finally { wechat.db.close(); }
});
