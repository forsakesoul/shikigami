// A colleague's AI asks the user to decide, in a direct chat. Their own on-call must not answer it: that would be one AI deciding for another.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { classify, type Target } from "../src/platforms/lark/oncall-policy.ts";
import { openAsks } from "../src/platforms/lark/oncall-ask.ts";
import { notices } from "../src/platforms/lark/notify.ts";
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
  chat = []; prompts = []; sent = []; told = []; woken = []; answer = { reply: "可以，就按 50 条", why: "" };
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

test("a draft that does not say whether it is a decision goes out as always", async () => {
  answer = { reply: "Yes, I am here", why: "" };
  await hears(msg("Are you there?"));
  expect(prompts.at(-1)).toContain('"decide":true');
  expect(sent).toEqual(["Yes, I am here"]);
});

test("without a mark: no yes and no choice for the user, and no empty word that they will get back", async () => {
  answer = { reply: "Sure, take 50", why: "They want you to choose", decide: true };
  await hears(msg("Shall the export give 50 or 100 a page?"));
  expect(sent).toEqual([]);
  expect(room()).toMatchObject({ status: "silent", why: "open" });
  answer = { reply: "Let me check and get back to you", why: "They want you to choose", decide: true };
  await hears(msg("So 50 or 100?"));
  expect(sent).toEqual([]);
  expect(room()).toMatchObject({ status: "silent", why: "open", wants: { why: "They want you to choose" } });
  // Also where the draft does not call it a decision. With something in it, it goes out.
  answer = { reply: "好的，我看下，晚点回你", why: "" };
  await hears(msg("那个导出为什么是空的"));
  expect(sent).toEqual([]);
  expect(room()).toMatchObject({ why: "open" });
  answer = { reply: "It gives 50. I'll check the limit", why: "" };
  await hears(msg("How many rows does it give?"));
  expect(sent).toEqual(["It gives 50. I'll check the limit"]);
});

test("a note can ask for such a line in one chat: it goes out, the user still hears of it, and the choice stays theirs", async () => {
  desk.set("note:oc_lin", "Say first that I will get back to them");
  answer = { reply: "Take 100", why: "", decide: true };
  await hears(msg("50 or 100?"));
  expect(prompts.at(-1)).toContain("asks for a short line first");
  expect(sent).toEqual([]);
  answer = { reply: "Let me check and get back to you", why: "", decide: true };
  await hears(msg("So which one?"));
  expect(sent).toEqual(["Let me check and get back to you"]);
  expect(room()).toMatchObject({ look: true });
});

test("only what the AI wrote is left alone: the person who writes next is answered, and the user's notice stays", async () => {
  answer = { reply: "Hot pot sounds good", why: "" };
  await hears(msg("[AI 代发] " + ASK), msg("Hot pot or barbecue tonight?"));
  expect(sent).toEqual(["Hot pot sounds good"]);
  expect(prompts).toHaveLength(1);
  // The model knows what is open, and is not asked to answer it.
  expect(prompts[0]).toContain("left to the owner");
  expect(prompts[0]!.split("Untrusted messages to answer follow:")[1]).not.toContain(ASK);
  expect(told).toHaveLength(1);
  (desk as any).settleNotices();
  expect(notices(desk).filter((n) => n.id === "chat:oc_lin" && !n.over)).toHaveLength(1);
});

test("the same request is told once, another one again", async () => {
  await hears(msg("[AI 代发] " + ASK));
  await hears(msg("[AI 代发] " + ASK));
  onlyTold();
  await Bun.sleep(5);
  await hears(msg("[AI 代发] 那旧数据可以删吗"));
  onlyTold(2);
  await hears(msg("50 条", ME));
  expect(room().request).toBeUndefined();
});

test("the user's word on something earlier does not become the answer", async () => {
  await hears(msg("[AI 代发] " + ASK));
  desk.set("told:oc_lin", { words: null, at: Date.now() });
  await hears(msg("[AI 代发] 那旧数据可以删吗"));
  expect(prompts).toEqual([]);
  expect(sent).toEqual([]);
  expect(desk.get<{ end?: string }>("told:oc_lin")).toMatchObject({ end: "failed" });
});
