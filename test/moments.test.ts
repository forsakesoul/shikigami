// Comments on the user's own posts in WeChat Moments. Made-up people and posts; no real WeChat was read.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { join } from "node:path";
import { answers, answerView, askAnswer, dropAnswer, goAnswer, pressAnswer, UNDO_MS } from "../src/platforms/answer.ts";
import { type DeskApi, OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { WechatApi, WechatDesk } from "../src/platforms/oncall-wechat.ts";
import { dropWaiting, lookForWaiting, tidyWaiting, undropWaiting, waitingView, wantWaiting } from "../src/platforms/waiting.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const ME = "wxid_me0001", LIN = "wxid_lin001", KAI = "wxid_kai001", NOW = new Date(2026, 11, 30, 10).getTime(), DAY = 86_400_000, before = process.env.OCS_HOME;
let main: Desk, d: WechatDesk, notes: Record<string, unknown>[], feed: object[], history: object[], calls: string[][], prompts: string[], reply: object, fails: string[];
const note = (n: number, more: object = {}) => ({ id: String(n), from_wxid: LIN, from_nickname: "Lin", action_type: "comment", content: "Where is this?", create_time: NOW / 1000 - 600, post_id: "9001", post_author_wxid: ME, comment_id: String(n), reply_to_comment_id: null, reply_to_wxid: null, ...more });
const id = (n: number) => "sns:9001:" + n;
const look = async (after = 0) => { setSystemTime(NOW + after); wantWaiting(main, Date.now()); await lookForWaiting(main); };
const view = () => waitingView([d], Date.now(), () => [], new Set());
const written = async () => { expect(askAnswer(d, id(1), Date.now())).toBe(true); await answers(d); await answers(d); };
beforeEach(() => {
  setSystemTime(NOW); process.env.OCS_HOME = tempDir("moments-ocs-");
  notes = [note(1)]; feed = [{ id: "9001", wxid: ME, content_text: "A walk by the sea" }, { id: "9002", wxid: KAI, content_text: "not theirs" }]; history = []; calls = []; prompts = []; fails = [];
  reply = { reply: "At the old harbour", why: "" };
  const api = new WechatApi("wechat-use", async (args) => {
    calls.push([...args]);
    if (fails.includes(args[0]!)) return { code: 2, stdout: "", stderr: "unrecognized subcommand" };
    const rows = args[0] === "sns-notifications" ? notes : args[0] === "sns-feed" ? feed : args[0] === "contacts" ? [{ username: LIN, remark: "Lin Lin" }] : args[0] === "history" ? history : [];
    return { code: 0, stderr: "", stdout: JSON.stringify(rows) };
  }, (chat) => ({ expected_account: ME, resolved_wxid: chat }), 1);
  main = new Desk(new OncallApi("ou_me"), join(tempDir("moments-main-"), "oncall"));
  d = new WechatDesk(api, tempDir("moments-"));
  d.agent = ((...a: string[]) => {
    if (a[0] === "spawn") { prompts.push(a.at(-1)!); return { id: a[a.indexOf("--run-id") + 1] }; }
    return a[0] === "result" ? { id: a[1], state: "ended", code: 0, residual: false, cancel: 0, reply: JSON.stringify(reply) } : {};
  }) as never;
  main.others.push(d);
  d.ready();
});
afterEach(() => { main.db.close(); d.db.close(); setSystemTime(); if (before === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before; });

test("comments on the user's own posts wait, with the post; everything else there is left out", async () => {
  notes = [note(1), note(2, { action_type: "like", content: null, comment_id: null }), note(3, { post_author_wxid: KAI }), note(4, { post_author_wxid: null }), note(5, { from_wxid: ME }),
    note(6, { reply_to_comment_id: "77", reply_to_wxid: ME, content: "And who took it?" }), note(7, { reply_to_comment_id: "1", reply_to_wxid: KAI }), note(8, { create_time: NOW / 1000 - 5 * 86_400 }), note(9, { comment_id: null }), note(10, { content: "[强]" })];
  await look();
  expect(view().map((w) => [w.id, w.name, w.peer, w.text, w.idle, w.moment])).toEqual([
    [id(1), "Lin Lin", LIN, "Where is this?", undefined, { post: "A walk by the sea", mine: false, send: false }],
    [id(6), "Lin Lin", LIN, "And who took it?", undefined, { post: "A walk by the sea", mine: true, send: false }],
    [id(10), "Lin Lin", LIN, "[强]", "thanks", { post: "A walk by the sea", mine: false, send: false }],
  ]);
  // Nothing new: the posts are not read again, and nothing comes twice.
  await look(6 * 60_000);
  expect([calls.filter((c) => c[0] === "sns-feed").length, view().length]).toEqual([1, 3]);
  expect(calls.every((c) => !c.includes("--refresh"))).toBe(true);
});

test("an older wechat-use, or one without the command: no comments, and the chats are read as ever", async () => {
  notes = [note(1)].map(({ comment_id: _, ...x }) => x);
  await look();
  expect(view()).toEqual([]);
  fails = ["sns-notifications"];
  await look(6 * 60_000);
  expect([view(), calls.filter((c) => c[0] === "sessions").length > 0]).toEqual([[], true]);
});

test("without the post or the name that the user gave, the comment still shows", async () => {
  fails = ["sns-feed", "contacts"];
  await look();
  expect(view()).toMatchObject([{ name: "Lin", moment: { post: "" } }]);
});

test("put away and back, and forgotten after a week", async () => {
  await look();
  expect([dropWaiting(d, id(1)), dropWaiting(d, id(1)), view()[0]!.idle]).toEqual([true, false, "dropped"]);
  await look(6 * 60_000);
  expect(view()[0]!.idle).toBe("dropped"); // reading it again does not bring it back
  expect([undropWaiting(d, id(1)), view()[0]!.idle]).toEqual([true, undefined]);
  tidyWaiting(d, NOW + 8 * DAY);
  expect(view()).toEqual([]);
});

test("the AI gets the comment only when asked, with the post and how the user writes to them, and nothing is sent", async () => {
  history = [{ server_id: 1, server_id_str: "1", create_time: NOW / 1000 - 9_000, display_text: "haha sure", message_kind: "text", sender_wxid: ME, sender_is_self: true }, { server_id: 2, server_id_str: "2", create_time: NOW / 1000 - 9_100, display_text: "their own secret", message_kind: "text", sender_wxid: LIN, sender_is_self: false }];
  await look(); await answers(d);
  expect(prompts).toEqual([]);
  await written();
  expect(prompts).toHaveLength(1);
  for (const x of ["Where is this?", "A walk by the sea", "haha sure"]) expect(prompts[0]).toContain(x);
  expect(prompts[0]).not.toContain("their own secret");
  expect(answerView(d, id(1), Date.now())).toMatchObject({ state: "draft", text: "At the old harbour" });
  expect(answerView(d, LIN, Date.now())).toBeUndefined(); // the chat with them is another matter
  expect(pressAnswer(d, id(1), "At the old harbour", Date.now())).toBeUndefined();
  expect(calls.every((c) => ["sns-notifications", "sns-feed", "contacts", "sessions", "history", "--build-info"].includes(c[0]!))).toBe(true);
  dropWaiting(d, id(1)); dropAnswer(d, id(1), Date.now());
  expect([answerView(d, id(1), Date.now()), askAnswer(d, id(1), Date.now())]).toEqual([undefined, false]);
});

test("once it can be sent: only after a press, gone when sent, and never twice when that is not certain", async () => {
  const out: string[][] = [];
  let how: "sent" | "failed" | "unsure" | "throws" = "failed";
  (d.api as DeskApi).answersComments = async () => true;
  (d.api as DeskApi).answerComment = async (c, text, key) => { out.push([c.post, c.comment, text, key]); if (how === "throws") throw Error("timeout"); return how; };
  await look(); await written();
  expect(view()[0]!.moment!.send).toBe(true);
  const press = async () => { const x = pressAnswer(d, id(1), "The harbour", Date.now()); if (!x) return false; setSystemTime(Date.now() + UNDO_MS); goAnswer(d, id(1), x, Date.now()); await answers(d); return true; };
  expect(out).toEqual([]);
  expect([await press(), answerView(d, id(1), Date.now())?.trouble]).toEqual([true, "failed"]);
  how = "throws";
  expect([await press(), answerView(d, id(1), Date.now())?.trouble]).toEqual([true, "unsure"]);
  expect([await press(), askAnswer(d, id(1), Date.now()), out.length]).toEqual([false, false, 2]);
  notes = [note(2)]; how = "sent";
  await look(6 * 60_000);
  expect(askAnswer(d, id(2), Date.now())).toBe(true); await answers(d); await answers(d);
  const x = pressAnswer(d, id(2), "Here", Date.now())!; goAnswer(d, id(2), x, Date.now()); await answers(d);
  expect(out.at(-1)!.slice(0, 3)).toEqual(["9001", "2", "Here"]);
  await look(12 * 60_000);
  expect(view().map((w) => w.id)).toEqual([id(1)]);
});

const release = (version: string, more: object = {}) => ({ schema: "wechat-use/build-info/v1", publicRelease: true, sourceDirty: false, version, ...more });
/** One answer through WechatApi, with what wechat-use says to it, call after call. */
async function through(says: { code: number | null; stdout?: string; out?: object }[], build: object = release("1.19.57"), texts = ["Here"]) {
  const sent: string[][] = [], a = new WechatApi("wechat-use", async (args) => {
    if (args[0] === "--build-info") return { code: 0, stderr: "", stdout: JSON.stringify(build) };
    sent.push([...args]);
    const x = says[sent.length - 1]!, rid = args[args.indexOf("--request-id") + 1];
    return { code: x.code, stderr: "", stdout: x.stdout ?? JSON.stringify({ v: 1, request_id: rid, repeated: false, ...x.out }) };
  }, (chat) => ({ expected_account: ME, resolved_wxid: chat }), 0);
  a.owner = ME;
  const c = { id: id(1), post: "9001", comment: "1", who: LIN, name: "Lin", text: "Where?", at: NOW, said: "" }, how: string[] = [];
  for (const t of texts) how.push(await a.answerComment(c, t, "answer-1"));
  return { how, sent, ids: sent.map((x) => x[x.indexOf("--request-id") + 1]) };
}
test("an answer names the post and the comment, and is told by what wechat-use says", async () => {
  const ok = await through([{ code: 0, out: { state: "sent", comment_id: "77" } }]);
  expect([ok.how, ok.sent[0]!.slice(0, 3), ok.sent.length]).toEqual([["sent"], ["sns-comment", "9001", "--reply-to=1"], 1]);
  for (const [reason, how] of [["sns_comment_not_found", "gone"], ["sns_post_not_found", "gone"], ["sns_action_unsupported", "unsupported"], ["busy", "failed"], ["something_new", "failed"]] as const) expect((await through([{ code: 2, out: { state: "not_sent", reason, message: "x" } }])).how).toEqual([how]);
  expect((await through([{ code: 2, stdout: "" }])).how).toEqual(["failed"]);
  expect((await through([{ code: 1, stdout: JSON.stringify({ ok: false, error: "x", exit_code: 1 }) }])).how).toEqual(["failed"]);
});
test("whatever is not clear counts as maybe sent, and only a known request is looked up again, by the same id", async () => {
  for (const x of [{ code: null, stdout: "" }, { code: 0, stdout: "half {" }, { code: 1, out: {} }, { code: 2, out: { state: "sent" } }, { code: 2, out: { state: "not_sent", request_id: "another" } }]) { const r = await through([x]); expect([r.how, r.sent.length]).toEqual([["unsure"], 1]); }
  for (const [code, state] of [[0, "sent"], [3, "unknown"]] as const) {
    const missing = await through([{ code, stdout: JSON.stringify({ v: 1, state }) }]);
    expect([missing.how, missing.sent.length]).toEqual([["unsure"], 1]);
  }
  const later = await through([{ code: 3, out: { state: "unknown" } }, { code: 0, out: { state: "sent", repeated: true } }]);
  expect([later.how, later.ids[0] === later.ids[1], later.ids.length]).toEqual([["sent"], true, 2]);
  expect((await through([{ code: 3, out: { state: "unknown" } }, { code: 3, out: { state: "unknown" } }])).how).toEqual(["unsure"]);
  expect((await through([{ code: 3, out: { state: "unknown" } }, { code: 2, out: { state: "not_sent", reason: "busy" } }])).how).toEqual(["unsure"]);
});
test("the same words keep their request, other words are another one", async () => {
  const no = { code: 2, out: { state: "not_sent", reason: "busy" } }, r = await through([no, no, no], undefined, ["Here", "Here", "There"]);
  expect([r.ids[0] === r.ids[1], r.ids[1] === r.ids[2]]).toEqual([true, false]);
});
test("an older or private wechat-use is never asked to send", async () => {
  for (const b of [release("1.19.56"), release("1.19.57", { publicRelease: false }), {}]) { const r = await through([], b); expect([r.how, r.sent]).toEqual([["unsupported"], []]); }
});

import { momentPanel, toggleMoments } from "../src/platforms/moments.ts";

async function enabled() {
  const sent: string[] = [];
  (d.api as DeskApi).answersComments = async () => true;
  (d.api as DeskApi).answerComment = async c => { sent.push(c.comment); return "sent"; };
  await look();
  expect(toggleMoments(d, true, NOW)).toBe(false);
  await written();
  const token = pressAnswer(d, id(1), "Here", NOW)!;
  goAnswer(d, id(1), token, NOW);
  await answers(d);
  expect(momentPanel(d)).toMatchObject({ ready: true, enabled: false });
  expect(toggleMoments(d, true, NOW)).toBe(true);
  reply = { reply: "谢谢呀", why: "" };
  notes = ["漂亮！", "明天有时间吗", "借点钱", "住在哪", "真棒"].map((content, i) => note(i + 2, { content, create_time: NOW / 1000 + (i === 4 ? -10 : 30) }));
  setSystemTime(NOW + 360000);
  await lookForWaiting(main);
  await answers(d); await answers(d);
  return sent;
}
test("only a new simple reaction gets a reply in the background, once", async () => {
  const sent = await enabled();
  await answers(d); await answers(d);
  expect(sent).toEqual(["1", "2"]);
  expect(momentPanel(d).history).toMatchObject([{text:"谢谢呀", unsure:false}]);
});
test("switching off invalidates a reply before it leaves", async () => {
  const sent = await enabled();
  toggleMoments(d, false, Date.now());
  await answers(d);
  expect(sent).toEqual(["1"]);
});
test("an uncertain automatic reply stays blocked even after its draft is dismissed", async () => {
  const sent = await enabled();
  (d.api as DeskApi).answerComment = async c => { sent.push(c.comment); return "unsure"; };
  await answers(d);
  dropAnswer(d, id(2), Date.now());
  expect(askAnswer(d, id(2), Date.now())).toBe(false);
  await answers(d);
  expect(sent).toEqual(["1","2"]);
  expect(momentPanel(d).history[0]?.unsure).toBe(true);
});

test("a crash during an automatic send cannot unlock another reply when the draft is dismissed", async () => {
  const sent = await enabled();
  // A previous process committed the transition to out and stopped before recording the result.
  const key = "answer:" + id(2);
  const active = d.get<{state:string}>(key)!;
  expect(active.state).toBe("go");
  d.set(key, { ...active, state: "out" });
  setSystemTime(Date.now() + 16 * 60_000);
  await answers(d);
  expect(momentPanel(d).history[0]?.unsure).toBe(true);
  dropAnswer(d, id(2), Date.now());
  expect(askAnswer(d, id(2), Date.now())).toBe(false);
  expect(sent).toEqual(["1"]);
});

test("an old account's pending manual reply cannot send or unlock automatic replies for another account", async () => {
  const sent: string[] = [];
  (d.api as DeskApi).answersComments = async () => true;
  (d.api as DeskApi).answerComment = async c => { sent.push(c.comment); return "sent"; };
  await look(); await written();
  const token = pressAnswer(d, id(1), "Here", NOW)!;
  expect(goAnswer(d, id(1), token, NOW)).toBeTrue();
  d.api.owner = KAI;
  d.set("plan", { ...d.plan(), owner: KAI });
  await answers(d);
  expect(sent).toEqual([]);
  expect(momentPanel(d).ready).toBeFalse();
});

test("a truncated question or a reply with an unknown addressee cannot qualify as a simple reaction", async () => {
  const sent = await enabled();
  await answers(d); // finish the eligible reply before advancing the clock
  const at = Date.now() / 1000;
  notes = [note(11, { content: "漂亮" + " ".repeat(300) + "借点钱？", create_time: at }),
    note(12, { content: "漂亮", reply_to_comment_id: "1", create_time: at })];
  await look(12 * 60_000);
  await answers(d); await answers(d); await answers(d);
  expect(sent).toEqual(["1", "2"]);
});
