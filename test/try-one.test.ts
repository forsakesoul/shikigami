// The first draft at the end of the set-up: which message it is for, and that nothing of it goes anywhere. Made-up people.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { join } from "node:path";
import type { LarkMessage } from "../src/platforms/lark/chat.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { askTry, endTry, startTry, tryOut, tryView } from "../src/platforms/try-one.ts";
import { waitOf } from "../src/platforms/waiting.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const ME = "ou_me", NOW = new Date(2026, 11, 30, 10).getTime(), before = process.env.OCS_HOME;
let desk: Desk, chats: Record<string, LarkMessage[]>, sent: string[], prompts: string[], reply: object, state: string, n: number, reads: string[];
const add = (chat: string, by: string, content: string, ago: number, more: object = {}) => { (chats[chat] ??= []).unshift({ message_id: "om_" + ++n, chat_id: chat, msg_type: "text", content, time: NOW - ago * 60_000, sender: { id: by, name: by, sender_type: "user" }, ...more } as unknown as LarkMessage); };
const target = (chat: string, scope: "person" | "group" = "person") => ({ chat, scope, name: chat, since: NOW });
const plan = (targets: string[], more: object = {}) => desk.set("plan", { owner: ME, epoch: "one", allSince: 0, targets: Object.fromEntries(targets.map((c) => [c, target(c, c.startsWith("group") ? "group" : "person")])), excluded: [], ...more });
const view = () => tryView(desk, Date.now())!;
const kept = () => desk.db.query("select k from local where k glob 'answer*' or k glob 'waits:*' or k glob 'room:*'").all();
beforeEach(() => {
  setSystemTime(NOW); process.env.OCS_HOME = tempDir("try-ocs-");
  chats = {}; sent = []; prompts = []; reads = []; n = 0; reply = { reply: "At three", why: "" }; state = "ended";
  const api = new OncallApi(ME);
  api.identity = () => ME;
  api.membership = async () => {};
  api.read = async (t) => { reads.push(t.chat); return { messages: [...(chats[t.chat] ?? [])], has_more: false }; };
  api.get = async () => ({ messages: [], items: [] });
  api.send = (async (_t: unknown, _m: unknown, body: string) => { sent.push(body); return null; }) as never;
  desk = new Desk(api, join(tempDir("try-"), "oncall"));
  desk.agent = ((...a: string[]) => {
    if (a[0] === "spawn") { prompts.push(a.at(-1)!); return { id: a[a.indexOf("--run-id") + 1] }; }
    return a[0] === "result" ? { id: a[1], state, code: 0, residual: false, cancel: 0, reply: state === "ended" ? JSON.stringify(reply) : undefined } : {};
  }) as never;
});
afterEach(() => { desk.db.close(); setSystemTime(); if (before === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before; });

test("a question that is there gets a draft, which is only shown", async () => {
  add("lin", "ou_lin", "When do we meet?", 30); add("lin", ME, "SECRET ANSWER", 20); add("kim", "ou_kim", "The file is there now", 5);
  plan(["lin", "kim"]);
  startTry(desk, NOW);
  expect(view().state).toBe("look");
  await tryOut(desk);
  expect(view()).toMatchObject({ state: "ready", app: "lark", name: "lin", text: "When do we meet?" });
  expect(prompts).toEqual([]); // no AI before it is asked for
  expect(askTry(desk, NOW)).toBeTrue();
  expect(view().state).toBe("reading");
  state = "running";
  await tryOut(desk); await tryOut(desk);
  expect(view().state).toBe("writing");
  expect(view().slow).toBeUndefined();
  setSystemTime(NOW + 31_000);
  expect(view().slow).toBeTrue();
  state = "ended";
  await tryOut(desk);
  expect(view()).toMatchObject({ state: "draft", draft: "At three", trouble: "" });
  expect(prompts).toHaveLength(1);
  expect(prompts[0]).toContain("When do we meet?");
  expect(prompts[0]).not.toContain("SECRET ANSWER"); // what the user wrote after it
  expect([sent, kept(), waitOf(desk, "lin")]).toEqual([[], [], undefined]);
});

test("another one, then the made-up one, for which no chat is read", async () => {
  add("lin", "ou_lin", "When do we meet?", 30); add("kim", "ou_kim", "Is it done?", 5); add("kim", "ou_kim", "ok", 4); add("group1", "ou_x", "Lunch is here", 1);
  plan(["lin", "kim", "group1"]);
  startTry(desk, NOW); await tryOut(desk);
  expect(view().text).toBe("Is it done?");
  expect(startTry(desk, NOW, true)).toBeTrue(); await tryOut(desk);
  expect(view().text).toBe("When do we meet?");
  startTry(desk, NOW, true); await tryOut(desk);
  expect(view()).toMatchObject({ state: "ready", made: true });
  reads = [];
  askTry(desk, NOW); await tryOut(desk); await tryOut(desk);
  expect(view()).toMatchObject({ state: "draft", draft: "At three" });
  expect(reads).toEqual([]);
  startTry(desk, NOW, true); await tryOut(desk);
  expect(view().text).toBe("Is it done?");
});

test("chats that were not picked, or are switched off, are not read", async () => {
  add("lin", "ou_lin", "When do we meet?", 30); add("off", "ou_off", "Private?", 1);
  plan([], { allSince: NOW, excluded: ["off"] });
  for (const [chat, at] of [["lin", 1], ["off", 2]] as const) desk.set("waits:" + chat, { chat, scope: "person", name: chat, at: NOW - at, from: NOW, mine: 0, drop: 0, text: "", type: "text", thanks: false });
  startTry(desk, NOW); await tryOut(desk);
  expect([view().text, reads]).toEqual(["When do we meet?", ["lin"]]);
  plan([]); reads = [];
  startTry(desk, NOW); await tryOut(desk);
  expect(view()).toMatchObject({ made: true });
  expect(reads).toEqual([]);
});

test("no draft: the reason is said, and it can be asked for again; nothing is left at the end", async () => {
  plan([]);
  startTry(desk, NOW); await tryOut(desk);
  reply = { reply: null, why: "only you know" };
  askTry(desk, NOW); await tryOut(desk); await tryOut(desk);
  expect(view()).toMatchObject({ state: "draft", draft: "", why: "only you know", trouble: "" });
  expect(askTry(desk, NOW)).toBeFalse();
  startTry(desk, NOW, true); await tryOut(desk);
  desk.agent = (() => { throw Error("no AI"); }) as never;
  askTry(desk, NOW); await tryOut(desk);
  expect(view()).toMatchObject({ state: "draft", trouble: "ai" });
  expect(askTry(desk, NOW)).toBeTrue();
  endTry(desk);
  expect(tryView(desk, NOW)).toBeUndefined();
});

test("without the service the example shows, and a draft does not hang", () => {
  plan([]);
  startTry(desk, NOW);
  expect(tryView(desk, NOW + 21_000)).toMatchObject({ state: "ready", made: true });
  expect(askTry(desk, NOW + 21_000)).toBeTrue();
  expect(tryView(desk, NOW + 90_000)).toMatchObject({ state: "draft", trouble: "stopped" });
});

test("the example also gets a draft where Lark was never connected", async () => {
  startTry(desk, NOW); await tryOut(desk);
  askTry(desk, NOW); await tryOut(desk); await tryOut(desk);
  expect(view()).toMatchObject({ made: true, state: "draft", draft: "At three" });
});
