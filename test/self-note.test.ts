import { afterEach, beforeEach, expect, test } from "bun:test";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { cardOf, traitsIn } from "../src/platforms/lark/card.ts";
import { learn, start } from "../src/platforms/lark/know.ts";
import { apart } from "../src/platforms/lark/people.ts";
import { readSent, recordSent } from "../src/platforms/lark/sent-log.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const before = process.env.OCS_HOME, ME = "ou_me", GU = "ou_gu";
let desk: Desk, self: object[], told: string[], n = 0;
beforeEach(() => {
  process.env.OCS_HOME = tempDir("self-note-ocs-");
  const api = new OncallApi(ME);
  api.identity = () => ME;
  desk = new Desk(api, tempDir("self-note-"));
  desk.set("plan", { owner: ME, epoch: "one", allSince: 0, targets: { oc_gu: { chat: "oc_gu", scope: "person", peer: GU, name: "顾言", since: 1 } }, excluded: [] });
  desk.set("self", "oc_self"); desk.set("locale", "zh"); desk.set("lastSelf", "om_a");
  told = []; self = [{ message_id: "om_a" }];
  api.self = async () => self as never;
  api.get = async (...a: string[]) => { if (a[1] === "+messages-send") told.push(a[a.indexOf("--text") + 1]!); return {}; };
});
afterEach(() => { desk.db.close(); if (before === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before; });
const write = async (content: string, more: object = {}) => {
  self = [{ message_id: "om_n" + ++n, chat_id: "oc_self", msg_type: "text", content, create_time: "2026-12-28 12:00", sender: { id: ME }, ...more }, ...self];
  (desk as any).selfRead = undefined;
  await desk.control();
};
const city = () => cardOf(traitsIn(desk.db), GU, Date.now()).city?.text;

test("a sentence to oneself is noted, said back, and taken back with a word", async () => {
  await write("顾言调到上海了");
  expect(city()).toBe("上海");
  expect(told).toEqual(["已记下：顾言 · 城市 上海。不对就回「撤销」。"]);
  await write(told[0]!); // its own answer, seen in the same chat
  expect(told).toHaveLength(1);
  await write("撤销");
  expect(city()).toBeUndefined();
  expect(told).toHaveLength(2);
  await write("撤销");
  expect(told).toHaveLength(2);
  await write("式神 记住顾言调到上海了");
  expect(city()).toBe("上海");
});

test("a command sent just before such a sentence is still done", async () => {
  self = [{ message_id: "om_cmd", chat_id: "oc_self", msg_type: "text", content: "式神 帮助", create_time: "2026-12-28 12:00", sender: { id: ME } }, ...self];
  await write("顾言调到上海了");
  expect(city()).toBe("上海");
  expect(told).toHaveLength(2);
});

test("other notes stay the user's own business", async () => {
  for (const x of ["这是我朋友", "买牛奶", "顾言调到上海了？", "顾言调到上海了，记得改表", "老王搬到上海了", "明天提醒我\n顾言调到上海了"]) await write(x);
  expect(told).toEqual([]);
  expect([traitsIn(desk.db), apart(desk.db)]).toEqual([[], []]);
});

test("what a session wrote there is not the user's word", async () => {
  recordSent(process.env, { ids: ["om_agent1"], text: "顾言调到上海了" });
  await write("顾言调到上海了", { message_id: "om_agent1" });
  await write("顾言调到上海了", { sender: { id: GU } });
  expect(city()).toBeUndefined();
});

test("a message the user corrected after an agent sent it shows how they write", async () => {
  recordSent(process.env, { ids: ["om_x1", "om_x2"], text: "您好，麻烦您看一下" });
  const log = readSent(process.env);
  expect([log.changed("om_x1", "看一下"), log.changed("om_x1", "您好，麻烦您看一下"), log.changed("om_other", "看一下")]).toEqual([true, false, false]);
  const prompts: string[] = [], now = Date.now(), row = (id: string, content: string, i: number) => ({ message_id: id, chat_id: "oc_gu", msg_type: "text", content, time: now - i * 1000, sender: { id: i % 2 ? ME : GU, name: i % 2 ? "我" : "顾言", sender_type: "user" } });
  const rows = [row("om_x1", "看一下", 1), row("om_b", "好", 2), row("om_x2", "您好，麻烦您看一下", 3), ...[4, 5, 6, 7].map((i) => row("om_c" + i, "行 " + i, i))];
  desk.agent = (...a: string[]) => { if (a[0] === "spawn") { prompts.push(a.at(-1)!); return { id: a[a.indexOf("--run-id") + 1] }; } return {}; };
  start(desk, now);
  const reader = { chats: async () => [{ chat: "oc_gu", name: "顾言" }], read: async () => rows as never, agent: (m: any) => log.has(m.message_id, m.content, m.time), changed: (m: any) => log.changed(m.message_id, m.content) };
  await learn(desk, reader, now); await learn(desk, reader, now);
  expect(prompts[0]).toContain('"edited":true,"text":"看一下"');
  expect(prompts[0]).toContain('"agent":true,"text":"您好，麻烦您看一下"');
});
