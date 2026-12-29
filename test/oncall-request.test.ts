// A colleague's AI asks the user to decide, in a direct chat. Their own on-call must not answer it: that would be one AI deciding for another.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { classify, type Target } from "../src/platforms/lark/oncall-policy.ts";
import { openAsks } from "../src/platforms/lark/oncall-ask.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { MARKS } from "../src/mark.ts";
import type { LarkMessage } from "../src/platforms/lark/chat.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const ME = "ou_me", LIN = "ou_lin", before = process.env.OCS_HOME, ASK = "导出接口每页给 50 条还是 100 条？我建议 50 条";
const direct: Target = { chat: "oc_lin", scope: "person", peer: LIN, name: "林知夏", since: 1 };
let desk: Desk, chat: LarkMessage[], prompts: string[], sent: string[], told: string[], woken: string[][], answer: object, id = 0;
const msg = (content: string, from = LIN, sender = {}) => ({ message_id: "om_" + ++id, chat_id: "oc_lin", msg_type: "text", content, create_time: String(Date.now()), sender: { id: from, sender_type: "user", ...sender } }) as unknown as LarkMessage;
const hears = async (...m: LarkMessage[]) => { chat = [...m.reverse(), ...chat]; for (let i = 0; i < 3; i++) await desk.scan(desk.plan(), direct); await desk.alerts(); };
const room = () => desk.rooms()[0]!;

beforeEach(() => {
  process.env.OCS_HOME = tempDir("request-ocs-");
  chat = []; prompts = []; sent = []; told = []; woken = []; answer = { reply: "可以，就按 50 条", why: "", decide: false };
  const api = new OncallApi(ME);
  api.identity = () => ME;
  api.membership = async () => {};
  api.read = async () => ({ messages: chat, has_more: false });
  api.get = async (...a: string[]) => { const i = a.indexOf("--text"); if (i > 0) told.push(a[i + 1]!); return { message_id: "om_told" + told.length }; };
  api.send = (async (_t: unknown, _m: unknown, text: string, _r: string, guard: () => Promise<void>, noted: () => void) => { await guard(); noted(); sent.push(text); }) as never;
  desk = new Desk(api, tempDir("request-desk-"));
  desk.present = async () => false;
  desk.exec = async (...c) => { woken.push(c); return JSON.stringify({ v: 1, stored: true, wake: "sent" }); };
  desk.set("locale", "zh");
  desk.set("notify", { from: 0, to: 0 });
  desk.set("plan", { owner: ME, epoch: "one", allSince: 0, targets: { oc_lin: direct }, excluded: [] });
  // The chat has a session, which must not be woken to answer this.
  desk.set("session:oc_lin", { block: "b", id: "7a4bf056-0000-4000-8000-000000000000", cwd: "/" });
  desk.agent = (...a) => {
    if (a[0] === "spawn" || a[0] === "resume") { prompts.push(a.at(-1)!); return { id: a[a.indexOf("--run-id") + 1] }; }
    return { id: a[1], state: "ended", code: 0, residual: false, reply: JSON.stringify(answer) };
  };
});
afterEach(() => { desk.db.close(); if (before === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before; });
const onlyTold = (times = 1) => {
  expect(sent).toEqual([]);
  expect(woken).toEqual([]);
  expect(openAsks(desk)).toEqual([]);
  expect(room()).toMatchObject({ status: "silent", why: "request" });
  expect(told).toEqual(Array(times).fill("对方可能在请你拿主意，没有替你答，请你自己回 · 林知夏"));
};

test("what an AI is seen to have written gets no draft and no answer; the user is told", async () => {
  await hears(msg("[AI 代发] " + ASK));
  expect(prompts).toEqual([]);
  onlyTold();
});

test("every mark counts, also under a later message; in a group nothing changes", () => {
  const kind = (m: LarkMessage[], t = direct) => classify(m, ME, t, []);
  for (const m of Object.values(MARKS).flat()) expect(kind([msg(m + "50 or 100?")])).toBe("request");
  expect(kind([msg("50 or 100?", LIN, { is_agent: true })])).toBe("request");
  expect(kind([msg("谢谢"), msg("[AI 代发] " + ASK)])).toBe("request");
  expect(kind([msg("50 条", ME), msg("[AI 代发] " + ASK)])).toBe("handoff");
  expect(kind([msg(ASK)])).toBe("draft");
  expect(kind([msg("[AI 代发] " + ASK)], { chat: "oc_team", scope: "group", name: "星图", since: 1 })).toBe("draft");
});

test("without a mark the draft is asked, and one that is not sure or does not say is not sent", async () => {
  for (const a of [{ reply: null, why: "要你定", decide: true }, { reply: "我确认下，晚点回你", look: true, decide: true }, { reply: "可以，就按 50 条", why: "" }]) {
    answer = a; chat = []; told = [];
    await Bun.sleep(5);
    desk.set("room:oc_lin", null);
    await hears(msg(ASK));
    expect(prompts.at(-1)).toContain('"decide":true');
    onlyTold();
  }
});

test("a reminder after the request is left to the user too, until they write there", async () => {
  await hears(msg("[AI 代发] " + ASK));
  await hears(msg("上面这条方便看下吗"));
  expect(prompts).toEqual([]);
  onlyTold(); // once for one request
  await Bun.sleep(5);
  await hears(msg("[AI 代发] 那旧数据可以删吗"));
  onlyTold(2);
  await hears(msg("50 条", ME));
  expect(room().status).toBe("handoff");
  const r = room();
  desk.set("room:oc_lin", { ...r, spoke: { ...r.spoke!, at: Date.now() - 10 * 60_000 } });
  answer = { reply: "Yes, I am here", why: "", decide: false };
  await hears(msg("Are you there?"));
  expect(sent).toEqual(["Yes, I am here"]);
});

test("a day later the chat goes on", async () => {
  await hears(msg("[AI 代发] " + ASK));
  desk.set("room:oc_lin", { ...room(), request: Date.now() - 25 * 3_600_000 });
  answer = { reply: "Yes, I am here", why: "", decide: false };
  await hears(msg("Are you there?"));
  expect(sent).toEqual(["Yes, I am here"]);
});

test("the user's word on something earlier does not become the answer", async () => {
  await hears(msg("[AI 代发] " + ASK));
  desk.set("told:oc_lin", { words: null, at: Date.now() });
  await hears(msg("[AI 代发] 那旧数据可以删吗"));
  expect(prompts).toEqual([]);
  expect(sent).toEqual([]);
  expect(desk.get<{ end?: string }>("told:oc_lin")).toMatchObject({ end: "failed" });
});
