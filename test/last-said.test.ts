import { afterEach, beforeEach, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { AGAIN_MS, LastSaid, lastOf, REST_MS, type Wanted } from "../src/platforms/last-said.ts";
import type { LarkMessage } from "../src/platforms/lark/chat.ts";
import { AppSession, PROTOCOL, type Deps } from "../src/platforms/lark/oncall-app.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import type { Plan, Target } from "../src/platforms/lark/oncall-policy.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { hear } from "../src/platforms/waiting.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const T = Date.now() - 3_600_000;
const m = (id: string, content: string, more: object = {}) => ({ message_id: "om_" + content, chat_id: "oc_lin", msg_type: "text", content, time: T, sender: { id, name: id === "ou_me" ? "我" : "小林", sender_type: "user" }, ...more }) as unknown as LarkMessage;
const target = (chat: string, scope: Target["scope"] = "person"): Target => ({ chat, scope, name: chat, since: 1, ...(scope === "person" ? { peer: "ou_" + chat } : {}) });
const before = process.env.OCS_HOME;
let dir: string, desk: Desk, reads: string[], said: Record<string, LarkMessage[] | Error>, now: number, last: LastSaid;
beforeEach(() => {
  process.env.OCS_HOME = tempDir("last-said-ocs-");
  const api = new OncallApi("");
  api.get = async () => { throw Error("offline"); }; // never the real account
  api.read = async (t) => { reads.push(t.chat); const x = said[t.chat] ?? []; if (x instanceof Error) throw x; return { messages: x, has_more: false }; };
  desk = new Desk(api, (dir = tempDir("last-said-")));
  const chats = [target("oc_lin"), target("oc_zhou"), target("oc_g", "group")];
  desk.set("plan", { owner: "ou_me", epoch: "one", allSince: 0, targets: Object.fromEntries(chats.map((t) => [t.chat, t])), excluded: [] } satisfies Plan);
  desk.set("heartbeat", Date.now()); desk.set("lastPoll", Date.now());
  reads = []; now = Date.now(); last = new LastSaid(() => now);
  said = { oc_lin: [m("ou_lin", "明天几点")], oc_zhou: [m("ou_me", "好的")], oc_g: [m("ou_lin", "都看一下")] };
});
afterEach(() => { desk.db.close(); if (before === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before; });
const want = (chat: string, news = 0): Wanted => ({ desk, target: target(chat, chat === "oc_g" ? "group" : "person"), news });

test("the newest that somebody wrote, on one line and cut", () => {
  expect(lastOf([m("", "x"), m("ou_lin", "收回了", { deleted: true }), m("ou_lin", "进群了", { msg_type: "system" }), m("ou_lin", " 第一行\n\n第二行 ")], "ou_me", "person")).toEqual({ from: "", mine: false, text: "第一行 第二行", type: "text", at: T });
  expect(lastOf([m("ou_lin", "都看一下")], "ou_me", "group")).toMatchObject({ from: "小林", mine: false });
  expect(lastOf([m("ou_me", "好的")], "ou_me", "group")).toMatchObject({ from: "", mine: true });
  expect(lastOf([m("ou_lin", "[Image: img_1]", { msg_type: "image" })], "ou_me", "person")).toMatchObject({ text: "", type: "image" });
  expect([...lastOf([m("ou_lin", "😀".repeat(200))], "ou_me", "person")!.text]).toHaveLength(80);
  expect(lastOf([], "ou_me", "person")).toBeNull();
});

test("a chat is read again after news or a while, not each time", async () => {
  expect(await last.look([want("oc_lin"), want("oc_zhou")], 1_000)).toMatchObject([{ text: "明天几点" }, { mine: true }]);
  await last.look([want("oc_lin"), want("oc_zhou")], 1_000);
  expect(reads).toEqual(["oc_lin", "oc_zhou"]);
  said.oc_lin = [m("ou_lin", "在吗")];
  expect(await last.look([want("oc_lin", now), want("oc_zhou")], 1_000)).toMatchObject([{ text: "在吗" }, { mine: true }]);
  expect(reads).toHaveLength(3);
  now += AGAIN_MS;
  await last.look([want("oc_lin", now - AGAIN_MS)], 1_000);
  expect(reads).toHaveLength(4);
});

test("a slow app holds nobody up, and rows out of sight are not read", async () => {
  let go = () => {};
  const read = desk.api.read;
  desk.api.read = async (t, seen) => { await new Promise<void>((r) => { go = r; }); return read.call(desk.api, t, seen); };
  expect(await last.look([want("oc_lin"), want("oc_zhou")], 5)).toEqual([undefined, undefined]);
  expect(await last.look([want("oc_lin")], 5)).toEqual([undefined]);
  desk.api.read = read;
  go();
  expect(await last.look([want("oc_lin")], 1_000)).toMatchObject([{ text: "明天几点" }]);
  expect(reads).not.toContain("oc_zhou");
});

test("what cannot be read is empty; after two failures the app has a rest, and what was known stays", async () => {
  await last.look([want("oc_g")], 1_000);
  said = { oc_lin: Error("no"), oc_zhou: Error("no"), oc_g: Error("no") };
  expect(await last.look([want("oc_lin"), want("oc_zhou"), want("oc_g", now)], 1_000)).toMatchObject([null, null, { text: "都看一下" }]);
  expect(reads).toEqual(["oc_g", "oc_lin", "oc_zhou"]);
  now += REST_MS;
  said = { oc_lin: [m("ou_lin", "回来了")] };
  expect(await last.look([want("oc_lin")], 1_000)).toMatchObject([{ text: "回来了" }]);
});

test("a chat that the user switched off is not read, and what was known of it goes", async () => {
  await last.look([want("oc_lin")], 1_000);
  desk.set("plan", { ...desk.plan(), excluded: ["oc_lin"], exceptions: { oc_lin: { ...target("oc_lin"), byUser: true } } });
  expect(await last.look([want("oc_lin", now)], 1_000)).toEqual([null]);
  expect(reads).toHaveLength(1);
});

test("another account is not read", async () => {
  desk.api.owner = "ou_other";
  expect(await last.look([want("oc_lin")], 1_000)).toEqual([null]);
  expect(reads).toEqual([]);
});

test("the app gets it for chats in its list, a phone and a foreign program never, and nothing is written down", async () => {
  let may = true;
  const deps = { now: Date.now, mayAct: async () => may, run: async () => "", running: () => true, touched: () => {}, tabs: () => ({}), hasRex: () => true, sessions: () => ({}) } as unknown as Deps;
  const s = new AppSession(desk, deps), send = (x: object) => s.handle(JSON.stringify({ id: 1, ...x })) as Promise<any>;
  const ask = { do: "said", chats: [{ app: "lark", id: "oc_lin" }, { app: "lark", id: "oc_strange" }, { app: "wechat", id: "oc_zhou" }, null, 3] };
  await send({ do: "hello", protocol: PROTOCOL }); // a phone's greeting
  expect(await send(ask)).toMatchObject({ error: "unknown" });
  await send({ do: "hello", protocol: PROTOCOL, people: true });
  may = false;
  expect(await send(ask)).toMatchObject({ error: "readonly" });
  expect(reads).toEqual([]);
  may = true;
  expect((await send(ask)).ok).toEqual({ items: [{ app: "lark", id: "oc_lin", last: { from: "", mine: false, text: "明天几点", type: "text", at: new Date(T).toISOString() } }] });
  expect(await send({ do: "said" })).toMatchObject({ error: "unknown" });
  hear(desk, [{ chat: "oc_lin", scope: "person", name: "小林", mine: true, who: "", text: "", type: "text", at: Date.now() }]);
  said.oc_lin = [m("ou_me", "九点")];
  expect((await send(ask)).ok.items[0].last).toMatchObject({ mine: true, text: "九点" });
  expect(JSON.stringify(s.state())).not.toContain("九点");
  for (const name of readdirSync(dir)) expect(readFileSync(join(dir, name)).includes("九点")).toBe(false);
});
