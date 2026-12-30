// Who does what, out of chats beside Lark: what of WeChat may be read, the questions to the AI, and Lark beside it.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { everyReader } from "../src/platforms/lark/beside.ts";
import type { LarkMessage } from "../src/platforms/lark/chat.ts";
import { ASKS_A_DAY, asked, befriend } from "../src/platforms/lark/friends.ts";
import { concerned, facts, learn, learning, start, type Reader } from "../src/platforms/lark/know.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { move } from "../src/platforms/lark/people.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const NOW = Date.now(), HOUR = 3_600_000, DAY = 24 * HOUR, OWN = "wx_me";
let home: string, main: Desk, read: string[], prompts: string[], targets: Record<string, object>, swept: object[], busy: boolean;
const rows = (chat: string, from = "wx_lin"): LarkMessage[] => Array.from({ length: 10 }, (_, i) => ({ message_id: chat + i, chat_id: chat, msg_type: "text", content: "Stock " + i, time: NOW - i * HOUR - 60_000, sender: { id: i % 2 ? OWN : from, name: i % 2 ? "Me" : "Lin", sender_type: "user" } }) as unknown as LarkMessage);
const lark: Reader = { chats: async () => Array.from({ length: 3 }, (_, i) => ({ chat: "oc_" + i, name: "Lark " + i })), read: async (chat) => { read.push(chat); return rows(chat, "ou_lin").map((m) => ({ ...m, sender: { ...m.sender, id: m.sender!.id === OWN ? "ou_me" : m.sender!.id } }) as LarkMessage); }, agent: (m) => m.marked === true };
beforeEach(() => {
  read = []; prompts = []; targets = {}; swept = []; busy = false;
  home = tempDir("beside-");
  main = new Desk(undefined, home + "/oncall");
  main.set("locale", "en");
  let id = "";
  main.agent = (...a: string[]) => { if (a[0] === "spawn") { prompts.push(a.at(-1)!); id = a[a.indexOf("--run-id") + 1]!; } return a[0] === "result" ? { id, state: "ended", code: 0, residual: false, reply: JSON.stringify({ facts: swept }) } : { id }; };
  main.others.push({ app: "wechat", ref: "wechat", acct: "", holds: () => true, get: () => null, plan: () => ({ allSince: 0, targets }), rooms: () => [], available: () => true, fromHere: () => false, ready() {},
    api: { owner: OWN, past: async (chat: string) => { read.push(chat); return rows(chat); } } } as never);
  start(main);
});
afterEach(() => main.db.close());
const steps = async (n: number, now = NOW) => { for (let i = 0; i < n; i++) await learn(main, everyReader(main, lark), now, () => busy); };
const cover = (...chats: string[]) => { targets = Object.fromEntries(chats.map((chat) => [chat, { scope: chat.endsWith("@chatroom") ? "group" : "person", chat, peer: chat, name: "Lin", since: 0 }])); };
const connect = () => main.set("plan", { owner: "ou_me", epoch: "e", allSince: 0, targets: {}, excluded: [] });

test("of WeChat only what was handed over, named or agreed to is read, and nobody of private life", async () => {
  await steps(4);
  expect(read).toEqual([]);
  cover("wx_covered", "wx_private");
  move(main, "wechat:wx_private", "life");
  befriend(main, { key: "wechat:wx_named", chat: "wx_named", name: "Kit" }, true);
  befriend(main, { key: "wechat:wx_auto", chat: "wx_auto", name: "Uma", auto: true }, true);
  main.set("know", { ...learning(main), at: 0 });
  await steps(12, NOW);
  expect(new Set(read)).toEqual(new Set(["wx_covered", "wx_named"])); // all of WeChat was not agreed to
  main.set("sweep", { on: true });
  await steps(12, NOW + 5 * HOUR);
  expect(read.filter((c) => c === "wx_auto")).toHaveLength(1);
  // That counts with the questions of the day which the user was told of.
  expect(main.get<{ n: number }>("asks")!.n).toBe(1);
  main.db.run("delete from local where k='learned:wechat:wx_auto'");
  for (let i = 0; i < ASKS_A_DAY; i++) asked(main, Date.now());
  await steps(12, NOW + 10 * HOUR);
  expect(read.filter((c) => c === "wx_auto")).toHaveLength(1);
});

test("in WeChat only words of others are proof, and in a group nothing is noted about private life", async () => {
  cover("team@chatroom");
  swept = [{ who: "p1", kind: "role", project: "Shop", text: "", proof: [1] }, { who: "p2", kind: "role", project: "Shop", text: "", proof: [2] }];
  await steps(3);
  // Whoever writes first is p1, the user is "me": only one of them is a person here.
  expect(facts(main).map((f) => f.who)).toEqual(["wechat:wx_lin"]);
  main.db.run("delete from local where k glob 'fact:*' or k glob 'learned:*'");
  swept = [{ who: "me", kind: "role", project: "Shop", text: "", proof: [1, 3, 5, 7, 9].map((n) => n) }, { who: "me", kind: "role", project: "Till", text: "", proof: [2, 4] }];
  await steps(3, NOW + 5 * HOUR);
  expect(facts(main).filter((f) => f.who === "me")).toHaveLength(1); // the user's own lines alone do not do
  main.db.run("delete from local where k glob 'fact:*' or k glob 'learned:*'");
  swept = [{ who: "p1", kind: "role", project: "Shop", text: "", proof: [1, 2] }, { who: "p2", kind: "role", project: "Shop", text: "", proof: [1, 2] }];
  move(main, "wechat:wx_lin", "life");
  await steps(3, NOW + 10 * HOUR);
  expect(facts(main)).toEqual([]);
});

test("with Lark: it comes first, both share the questions of a round, and WeChat stays out of Lark's groups", async () => {
  connect();
  cover("wx_covered");
  swept = [{ who: "p1", kind: "role", project: "Shop", text: "", proof: [1, 2, 3, 4] }, { who: "p2", kind: "role", project: "Shop", text: "", proof: [1, 2, 3, 4] }];
  await steps(9);
  expect(read).toEqual(["oc_0", "oc_1", "oc_2", "wx_covered"]);
  expect(prompts.filter((p) => p.includes("This chat may be private"))).toHaveLength(1);
  main.db.run("delete from local where k glob 'fact:ou*'");
  for (const f of facts(main)) main.set("fact:" + f.id, f.who.startsWith("wechat:") ? { ...f, state: "yes" } : null);
  expect(concerned({ SHIKIGAMI_HOME: home }, "Shop is down", "en")).toEqual([]);
  main.db.run("delete from local where k glob 'learned:*'");
  read = [];
  await steps(1, NOW + 5 * HOUR);
  main.set("know", { ...learning(main), asked: 38 });
  await steps(9, NOW + 5 * HOUR);
  expect(read).toEqual(["oc_0", "oc_1", "oc_2"]);
  expect(learning(main).queue).toEqual([]);
});

test("a busy computer goes first, but not for ever, and Lark's next round does not wait for it", async () => {
  connect();
  cover("wx_covered");
  busy = true;
  await steps(9);
  expect(read).toEqual(["oc_0", "oc_1", "oc_2"]);
  await steps(1, NOW + 6 * 60_000);
  expect(read.at(-1)).toBe("wx_covered");
  main.db.run("delete from local where k glob 'learned:*'");
  await steps(9, NOW + 5 * HOUR);
  const n = read.length;
  await steps(3, NOW + 10 * HOUR);
  expect(read.slice(n)).toEqual(["oc_0"]);
});

test("Lark alone: the chats and the question are what they were", async () => {
  connect();
  main.others.length = 0;
  await steps(9);
  expect(read).toEqual(["oc_0", "oc_1", "oc_2"]);
  expect(prompts.some((p) => p.includes("This chat may be private"))).toBeFalse();
});
