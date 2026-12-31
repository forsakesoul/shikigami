// An answer in a WeChat group quotes the message it is for once others have written in between (#435). wechat-use is a
// stand-in that keeps the chat, and nothing was sent to a real group.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { chmodSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { say } from "../src/platforms/lark/oncall-session.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { answerView } from "../src/platforms/answer.ts";
import { WechatApi, WechatDesk, wechatOncall } from "../src/platforms/oncall-wechat.ts";
import { needsQuote, stillThere, withoutMentions } from "../src/platforms/oncall-wechat-quote.ts";
import type { LarkMessage } from "../src/platforms/lark/chat.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const ME = "wxid_me0001", LIN = "wxid_lin001", JI = "wxid_ji0001", MEI = "wxid_mei001", GROUP = "123456@chatroom", GAP = String.fromCharCode(0x2005);
const old = { OCS_HOME: process.env.OCS_HOME, HOME: process.env.HOME, OCS_STOP_SLOP: process.env.OCS_STOP_SLOP };
type Row = Record<string, unknown>;
let desk: Desk, wechat: WechatDesk, chat: Row[], sent: string[][], version: string, n: number, prompts: string[], answer: object;
/** What becomes of the next sends, the first first. Nothing left: it goes out. */
let fate: ((args: string[]) => { code: number | null; stdout: string } | undefined)[];
const opt = (args: readonly string[], name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const text = (args: readonly string[]) => args.find((x) => x.startsWith("--text="))!.slice(7);
const write = (who: string, said: string, more: Row = {}): string => { const id = String(++n); chat.unshift({ server_id_str: id, create_time: Math.ceil(Date.now() / 1000), display_text: said, message_kind: "text", sender_wxid: who, sender_display_name: who.slice(5, 8), sender_is_self: who === ME, ...more }); return id; };
const refuse = (reason: string) => (args: string[]) => ({ code: 2, stdout: JSON.stringify({ ok: false, status: "send_failed", sent: false, retryable: false, request_id: opt(args, "--request-id"), reason }) });
/** What went out: the text, whom it quotes and whom it mentions. */
const went = () => sent.map((a) => [text(a), opt(a, "--quote"), opt(a, "--mention")]);
const round = async (k = 1) => { for (let i = 0; i < k; i++) await wechat.round(desk); };
const room = () => wechat.rooms().find((r) => r.target.chat === GROUP)!;

beforeEach(async () => {
  process.env.OCS_HOME = tempDir("quote-ocs-"); process.env.HOME = tempDir("quote-home-");
  const slop = process.env.OCS_STOP_SLOP = join(tempDir("slop-"), "slop");
  writeFileSync(slop, '#!/bin/sh\necho \'{"meta":{"mode":"chat"},"items":[{"id":"IM3","flagged":false}]}\'\n'); chmodSync(slop, 0o755);
  chat = []; sent = []; fate = []; prompts = []; version = "1.19.55"; n = 100; answer = { reply: null, waiting: false };
  const run = async (args: readonly string[]) => {
    const ok = (x: unknown) => ({ code: 0, stdout: JSON.stringify(x), stderr: "" });
    if (args[0] === "--build-info") return ok({ schema: "wechat-use/build-info/v1", publicRelease: true, sourceDirty: false, version });
    if (args[0] === "history") return ok({ rows: chat });
    if (args[0] === "sessions") return ok({ rows: [{ username: GROUP, display_name: "周末骑行" }] });
    if (args[0] === "contacts") return ok({ rows: [] });
    if (args[0] !== "send") return ok({});
    sent.push([...args]);
    const not = fate.shift()?.([...args]);
    if (not) return { ...not, stderr: "" };
    const who = opt(args, "--mention"), quoted = opt(args, "--quote");
    write(ME, (who ? "@" + who.slice(5, 8) + GAP : "") + text(args), quoted ? { message_kind: "appmsg", refer: { svr_id: quoted } } : {});
    return ok({ ok: true, sent: true, ...(who ? { diagnostic: { mention_status: "supported" } } : {}) });
  };
  const api = new OncallApi("ou_me"); api.identity = () => "ou_me";
  desk = new Desk(api, tempDir("quote-main-"));
  desk.set("plan", { owner: "ou_me", epoch: "one", allSince: 0, targets: {}, excluded: [] }); desk.set("locale", "zh"); desk.set("heartbeat", Date.now()); desk.set("lastPoll", Date.now());
  wechat = new WechatDesk(new WechatApi("wechat-use", run, (c) => ({ expected_account: ME, resolved_wxid: c }), 1), tempDir("quote-wechat-"));
  wechat.set("locale", "zh"); wechat.exec = async () => null; wechat.knowers = async () => [];
  wechat.agent = (...a: string[]) => {
    if (a[0] === "cancel") return {};
    if (a[0] === "spawn" || a[0] === "resume") { prompts.push(a.at(-1)!); return { id: a[a.indexOf("--run-id") + 1]! }; }
    return { id: a[1]!, host: "codex", session: "s", state: "ended", residual: false, cancel: 0, code: 0, reply: JSON.stringify(answer) };
  };
  desk.others.push(wechat);
  await wechat.round(desk); await wechat.command("接管群 周末骑行");
});
afterEach(() => { desk.db.close(); wechat.db.close(); for (const [k, v] of Object.entries(old)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });

test("one question and its answer right below: no quote", async () => {
  answer = { reply: "八点南门", n: 1 };
  write(LIN, "周六几点集合"); await round(4);
  expect(went()).toEqual([["八点南门", undefined, undefined]]);
  expect(room().status).toBe("delivered");
});

test("several ask at once: whoever has something written below gets a quote, and each is found again as delivered", async () => {
  answer = { replies: [{ n: 1, reply: "八点南门" }, { n: 2, reply: "要戴头盔" }] };
  const a = write(LIN, "周六几点集合"), b = write(JI, "头盔必须戴吗"); await round(6);
  // The second is right below the first answer, not below its question.
  expect(went()).toEqual([["八点南门", a, undefined], ["要戴头盔", b, undefined]]);
  expect(room().status).toBe("delivered");
  expect(prompts).toHaveLength(1);
});

test("one answer to the first of two people: the draft names the message, the count decides", async () => {
  answer = { reply: "八点南门", n: 1 };
  const a = write(LIN, "周六几点集合"); write(MEI, "今天天气真好"); await round(4);
  expect(went()).toEqual([["八点南门", a, undefined]]);
  expect(prompts[0]).toContain('add "n", the number of the message it answers');
});

test("a second line of the same person does not count", async () => {
  answer = { reply: "八点南门", n: 1 };
  write(LIN, "周六几点集合"); write(LIN, "我从北边过来"); await round(4);
  expect(went()).toEqual([["八点南门", undefined, undefined]]);
});

test("the quote is refused and the group is still there: a plain answer with a real mention, not taken for the user's own words", async () => {
  for (const why of ["quote_not_loaded", "quote_unavailable"]) {
    sent = [];
    answer = { reply: "八点南门 " + why.length, n: 1 }; fate = [refuse(why)];
    const a = write(LIN, "周六几点集合"); write(MEI, "今天天气真好"); await round(4);
    expect(went()).toEqual([["八点南门 " + why.length, a, undefined], ["八点南门 " + why.length, undefined, LIN]]);
    expect(room().status).toBe("delivered"); // and not "handoff", as if the user had written
  }
});

test("no mention either: the text alone", async () => {
  answer = { reply: "八点南门", n: 1 }; fate = [refuse("native_compose_unsupported"), refuse("native_compose_unsupported")];
  const a = write(LIN, "周六几点集合"); write(MEI, "今天天气真好"); await round(4);
  expect(went()).toEqual([["八点南门", a, undefined], ["八点南门", undefined, LIN], ["八点南门", undefined, undefined]]);
});

test("the quote is refused and the group has gone on: a draft for the user, and nothing is said", async () => {
  answer = { reply: "八点南门", n: 1 };
  const a = write(LIN, "周六几点集合"); write(MEI, "今天天气真好");
  fate = [(args) => { write(JI, "说说下个月去哪玩"); answer = { reply: null, waiting: false }; return refuse("quote_not_loaded")(args); }];
  await round(3);
  expect(went()).toEqual([["八点南门", a, undefined]]);
  expect(answerView(wechat, GROUP, Date.now())).toMatchObject({ state: "draft", text: "八点南门" });
  // What came since is looked at by itself, and the draft stays.
  await round(3);
  expect(prompts).toHaveLength(2);
  expect(prompts[1]!.split("Untrusted messages to answer follow:")[1]).not.toContain("几点集合");
  expect(went()).toHaveLength(1);
  expect(answerView(wechat, GROUP, Date.now())).toMatchObject({ state: "draft", text: "八点南门" });
});

test("an outcome that is not clear is never sent again, with or without the quote", async () => {
  answer = { reply: "八点南门", n: 1 };
  fate = [(args) => ({ code: 3, stdout: JSON.stringify({ ok: false, status: "status_unknown", sent: null, request_id: opt(args, "--request-id"), reason: "send_receipt_unavailable" }) })];
  const a = write(LIN, "周六几点集合"); write(MEI, "今天天气真好"); await round(6);
  expect(went()).toEqual([["八点南门", a, undefined]]);
  expect(room().status).toBe("sending");
  // A refusal that belongs to another request, or came with a time-out, proves nothing.
  const api = wechat.api;
  for (const not of [{ code: 2, stdout: JSON.stringify({ ok: false, status: "send_failed", sent: false, reason: "quote_not_loaded", request_id: "other" }) }, { code: null, stdout: JSON.stringify({ ok: false, status: "send_failed", sent: false, reason: "quote_not_loaded" }) }]) {
    sent = []; fate = [() => not];
    await expect(api.answer(GROUP, "八点南门", a)).rejects.toThrow("Unconfirmed");
    expect(sent).toHaveLength(1);
  }
});

test("a wechat-use without --quote: sent as before", async () => {
  version = "1.19.52"; answer = { reply: "八点南门", n: 1 };
  write(LIN, "周六几点集合"); write(MEI, "今天天气真好"); await round(4);
  expect(went()).toEqual([["八点南门", undefined, undefined]]);
  expect(room().status).toBe("delivered");
});

test("oncall say --to goes by the same rules", async () => {
  wechat.set("session:" + GROUP, { block: "b", id: "7a4bf056-0000-4000-8000-000000000000", cwd: "/" });
  const run = (...args: string[]) => wechatOncall(["say", ...args], undefined, [wechat]);
  const a = write(LIN, "周六几点集合"); await round(2);
  await run(GROUP, "八点南门", "--to", a);
  const b = write(JI, "头盔必须戴吗"); write(MEI, "今天天气真好"); await round(2);
  await run(GROUP, "要戴头盔", "--to", b, "--agreed");
  expect(went()).toEqual([["八点南门", undefined, undefined], ["要戴头盔", b, undefined]]);
  for (const bad of [["--to"], ["--to", "x"], ["--to", a, "--to", b], ["--too", a]]) await expect(run(GROUP, "好", ...bad)).rejects.toThrow("say <chat>");
  await expect(run(LIN, "好", "--to", a)).rejects.toThrow("say <chat>");
  // Gone on: the user has it, and the session is told not to try again.
  await Bun.sleep(2_100); // WeChat counts in seconds: the draft has to be later than the last answer
  sent = []; fate = [(args) => { write(JI, "说说下个月去哪玩"); return refuse("quote_not_loaded")(args); }];
  await expect(say(wechat, GROUP, "头盔我有多的", true, undefined, b)).rejects.toThrow("Do not send it again");
  expect(sent).toHaveLength(1);
  expect(answerView(wechat, GROUP, Date.now())).toMatchObject({ state: "draft", text: "头盔我有多的" });
  expect(wechat.get<number[]>("sends:" + GROUP)).toHaveLength(2); // what did not go out does not count
});

test("asked for both, a quote and a mention go out together, and are not taken for the user", async () => {
  wechat.set("session:" + GROUP, { block: "b", id: "7a4bf056-0000-4000-8000-000000000000", cwd: "/" });
  const a = write(LIN, "周六几点集合"); write(MEI, "今天天气真好"); await round(2);
  await say(wechat, GROUP, "八点南门", true, LIN, a); await round(2);
  expect(went()).toEqual([["八点南门", a, LIN]]);
  expect(room().status).not.toBe("handoff");
});

test("a mention sent by the session is not taken for the user", async () => {
  wechat.set("session:" + GROUP, { block: "b", id: "7a4bf056-0000-4000-8000-000000000000", cwd: "/" });
  write(LIN, "周六几点集合"); await round(2);
  await say(wechat, GROUP, "八点南门", true, LIN); await round(2);
  expect(room().status).not.toBe("handoff");
  write(ME, "@lin" + GAP + "我自己来说"); await round(2); // typed by the user in WeChat
  expect(room().status).toBe("handoff");
});

test("what counts as in between", () => {
  const m = (id: string, who: string, more: object = {}) => ({ message_id: id, content: "x", msg_type: "text", sender: { id: who }, ...more }) as unknown as LarkMessage;
  const list = [m("4", "b", { msg_type: "system" }), m("3", "a"), m("2", "b", { deleted: true }), m("1", "a")];
  expect([needsQuote(list, "1"), needsQuote([m("5", "b"), ...list], "1"), needsQuote(list, "0")]).toEqual([false, true, true]);
  expect([stillThere(list, list, "1"), stillThere(list, [m("5", "b"), ...list], "1"), stillThere(list, list, "0")]).toEqual([true, false, false]);
  const many = Array.from({ length: 6 }, (_, i) => m("9" + i, "b")).concat(list);
  expect([stillThere(many, many, "1"), stillThere(many.slice(1), many.slice(1), "1")]).toEqual([false, true]);
  expect([withoutMentions("@Lin" + GAP + "好"), withoutMentions("@Lin" + GAP + "@Ji" + GAP + "好"), withoutMentions("@Lin 好"), withoutMentions("好 @Lin" + GAP)]).toEqual(["好", "好", "@Lin 好", "好 @Lin" + GAP]);
});
