// An answer that the user asks for in the app, reads and sends themselves. Made-up people; nothing was tried with a real account.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { answers, answerView, askAnswer, dropAnswer, goAnswer, pressAnswer, undoAnswer, UNDO_MS } from "../src/platforms/answer.ts";
import type { LarkMessage } from "../src/platforms/lark/chat.ts";
import { AppSession, type Deps } from "../src/platforms/lark/oncall-app.ts";
import { Kept, NotSent, OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { hear, waitOf } from "../src/platforms/waiting.ts";
import { updateState, type Watch } from "../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const ME = "ou_me", LIN = "ou_lin", CHAT = "oc_lin", NOW = new Date(2026, 11, 30, 10).getTime(), before = process.env.OCS_HOME;
let desk: Desk, chat: LarkMessage[], sent: string[], prompts: string[], reply: object, state: string, n: number, between: () => void, fail: Error | undefined, lost: boolean;
const add = (by: string, content: string) => { chat.unshift({ message_id: "om_" + ++n, chat_id: CHAT, msg_type: "text", content, create_time: String(Date.now()), sender: { id: by, name: by, sender_type: "user" } } as unknown as LarkMessage); };
const pass = (ms: number) => setSystemTime(Date.now() + ms);
const view = () => answerView(desk, CHAT, Date.now()), counts = () => desk.get<object>("answer-count");
const draft = async () => { expect(askAnswer(desk, CHAT, Date.now())).toBe(true); await answers(desk); await answers(desk); };
const send = async (text: string) => { const id = pressAnswer(desk, CHAT, text, Date.now())!; pass(UNDO_MS); expect(goAnswer(desk, CHAT, id, Date.now())).toBe(true); await answers(desk); };
beforeEach(() => {
  setSystemTime(NOW); process.env.OCS_HOME = tempDir("answer-ocs-");
  chat = []; sent = []; prompts = []; n = 0; reply = { reply: "At three", why: "" }; state = "ended"; between = () => {}; fail = undefined; lost = false;
  const api = new OncallApi(ME);
  api.identity = () => ME;
  api.membership = async () => {};
  api.read = async () => ({ messages: [...chat], has_more: false });
  api.get = async () => ({ messages: [], items: [] });
  api.send = (async (_t: unknown, _m: unknown, body: string, _id: string, guard: () => Promise<void>, mark: () => void) => { between(); await guard(); mark(); if (lost) throw Error("timeout"); if (fail) throw fail; sent.push(body); add(ME, body); return null; }) as never;
  desk = new Desk(api, join(tempDir("answer-"), "oncall"));
  desk.agent = ((...a: string[]) => {
    if (a[0] === "spawn") { prompts.push(a.at(-1)!); return { id: a[a.indexOf("--run-id") + 1] }; }
    return a[0] === "result" ? { id: a[1], state, code: 0, residual: false, cancel: 0, reply: state === "ended" ? JSON.stringify(reply) : undefined } : {};
  }) as never;
  desk.set("plan", { owner: ME, epoch: "one", allSince: 0, targets: {}, excluded: [] }); // nothing is covered
  desk.setTrial(true);
  add(LIN, "When do we meet?");
  hear(desk, [{ chat: CHAT, scope: "person", name: "Lin", mine: false, who: "", peer: LIN, text: "When do we meet?", type: "text", at: NOW }]);
});
afterEach(() => { desk.db.close(); setSystemTime(); if (before === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before; });

test("an uncovered chat, while on-call only tries out: written when asked, sent when pressed, and gone from the list", async () => {
  await answers(desk);
  expect(prompts).toEqual([]);
  await draft();
  expect(prompts).toHaveLength(1);
  expect(prompts[0]).toContain("When do we meet?");
  expect(view()).toMatchObject({ state: "draft", text: "At three", trouble: "" });
  pass(1_000);
  expect(sent).toEqual([]);
  await send("At three");
  expect(sent).toEqual(["At three"]);
  expect([view(), waitOf(desk, CHAT)?.mine !== undefined]).toEqual([undefined, true]);
  expect(counts()).toEqual({ asIs: 1 });
  await answers(desk);
  expect(sent).toHaveLength(1);
});

test("changed, written without a draft, or put away: only the numbers are kept", async () => {
  await draft();
  await send("At four");
  expect(counts()).toEqual({ changed: 1 });
  pass(60_000); add(LIN, "Where?");
  hear(desk, [{ chat: CHAT, scope: "person", name: "Lin", mine: false, who: "", peer: LIN, text: "Where?", type: "text", at: Date.now() }]);
  reply = { reply: null, why: "the place is not known" };
  await draft();
  expect(view()).toMatchObject({ state: "draft", text: "", why: "the place is not known" });
  await send("At mine");
  expect(sent).toEqual(["At four", "At mine"]);
  pass(60_000); add(LIN, "Which floor?");
  hear(desk, [{ chat: CHAT, scope: "person", name: "Lin", mine: false, who: "", peer: LIN, text: "Which floor?", type: "text", at: Date.now() }]);
  reply = { reply: "The second", why: "" };
  await draft();
  dropAnswer(desk, CHAT, Date.now());
  expect(view()).toBeUndefined();
  expect(counts()).toEqual({ changed: 1, own: 1, unused: 1 });
});

test("ten seconds to take it back; the app or the Mac gone meanwhile means not sent", async () => {
  await draft();
  const id = pressAnswer(desk, CHAT, "At four", Date.now())!;
  await answers(desk);
  expect([sent, view()?.state]).toEqual([[], "sending"]);
  expect(undoAnswer(desk, CHAT, Date.now())).toBe(true);
  expect(goAnswer(desk, CHAT, id, Date.now())).toBe(false);
  expect(view()).toMatchObject({ state: "draft", text: "At four" });
  // Nobody comes to say go.
  pressAnswer(desk, CHAT, "At four", Date.now());
  pass(60_000);
  await answers(desk);
  expect([sent, view()?.state, view()?.text]).toEqual([[], "draft", "At four"]);
  // The Mac wakes, and the timer of the app fires late.
  expect(goAnswer(desk, CHAT, id, Date.now())).toBe(false);
  // The service was not running when it was time.
  const again = pressAnswer(desk, CHAT, "At four", Date.now())!;
  pass(UNDO_MS); goAnswer(desk, CHAT, again, Date.now());
  pass(60_000);
  await answers(desk);
  expect([sent, view()?.trouble]).toEqual([[], "stopped"]);
});

test("they write again, or the user has answered elsewhere: nothing goes out", async () => {
  await draft();
  add(LIN, "Or tomorrow?");
  await send("At three");
  expect([sent, view()]).toMatchObject([[], { state: "draft", text: "At three", trouble: "changed" }]);
  // Seen, and sent all the same. This time it comes in the last moment.
  between = () => { add(LIN, "Hello?"); between = () => {}; };
  await send("At three");
  expect([sent, view()?.trouble]).toEqual([[], "changed"]);
  await send("At three"); // it is shown first
  expect([sent, view()?.trouble]).toEqual([[], "changed"]);
  add(ME, "Three");
  await send("At three");
  expect([sent, view(), waitOf(desk, CHAT)?.mine !== undefined]).toEqual([[], undefined, true]);
});

test("a chat that is shut: no draft when asked for, and one that was there goes away unsent", async () => {
  const shut = (on: boolean) => desk.set("plan", { ...desk.plan(), excluded: on ? [CHAT] : [], exceptions: on ? { [CHAT]: { chat: CHAT, scope: "person", name: "Lin", since: NOW, byUser: true } } : {} });
  shut(true);
  expect(askAnswer(desk, CHAT, Date.now())).toBe(false);
  shut(false);
  await draft();
  const id = pressAnswer(desk, CHAT, "At three", Date.now())!;
  goAnswer(desk, CHAT, id, Date.now());
  shut(true);
  expect(view()).toBeUndefined();
  await answers(desk);
  shut(false);
  await answers(desk);
  expect([prompts.length, sent, view()]).toEqual([1, [], undefined]);
});

test("paused, or with a session: it stays a draft and says so", async () => {
  await draft();
  desk.set("paused", true);
  await send("At three");
  expect([sent, view()?.trouble]).toEqual([[], "paused"]);
  desk.set("paused", false);
  updateState(process.env, (s) => { s.watches.push({ id: "om_1", chat: CHAT, owner: "claude-aaaa0001", as: "user", created: Date.now(), expires: Date.now() + 3_600_000, p2p: true, chatWide: true, position: null, thread: null, replies: [] } as unknown as Watch); });
  await send("At three");
  expect([sent, view()?.trouble]).toEqual([[], "session"]);
});

test("not sent, too many, or perhaps sent: each says what it was", async () => {
  await draft();
  fail = new NotSent("offline");
  await send("At three");
  expect(view()?.trouble).toBe("failed");
  fail = new Kept("pace");
  await send("At three");
  expect(view()?.trouble).toBe("pace");
  lost = true;
  await send("At three");
  expect([sent, view()?.trouble]).toEqual([[], "unsure"]);
});

test("the AI does not answer, or cannot be started: the user can still write", async () => {
  state = "running";
  await draft();
  expect(view()?.state).toBe("writing");
  pass(181_000);
  await answers(desk);
  expect(view()).toMatchObject({ state: "draft", trouble: "ai" });
  desk.agent = (() => { throw Error("no codex"); }) as never;
  await draft();
  expect(view()).toMatchObject({ state: "draft", trouble: "ai" });
  await send("At three");
  expect(sent).toEqual(["At three"]);
});

test("the app: draft, send, undo, and the ten seconds end in its own process", async () => {
  const deps: Deps = { now: Date.now, mayAct: async () => true, run: async () => "", running: () => true, touched: () => {}, tabs: () => ({}), hasRex: () => true, sessions: () => undefined as never };
  const s = new AppSession(desk, deps), act = (what: string, text?: string) => s.handle(JSON.stringify({ id: 1, do: "act", act: { do: what, id: CHAT, app: "lark", text } })) as Promise<any>, row = () => (s.state() as any).waiting[0].answer;
  desk.set("heartbeat", Date.now()); desk.set("lastPoll", Date.now());
  s.undoMs = 5;
  expect(await act("wt-send", "x")).toMatchObject({ error: "gone" }); // nothing was read there yet
  expect(await act("wt-write")).toEqual({ id: 1, ok: {} });
  expect(row()).toMatchObject({ state: "writing" });
  await answers(desk); await answers(desk);
  expect(row()).toMatchObject({ state: "draft", text: "At three" });
  expect(await act("wt-send", " ")).toMatchObject({ error: "unknown" });
  await act("wt-send", "At four");
  expect(row()).toMatchObject({ state: "sending", text: "At four" });
  await act("wt-undo");
  await Bun.sleep(20);
  expect(row()).toMatchObject({ state: "draft", text: "At four" });
  await act("wt-send", "At four");
  await Bun.sleep(20);
  await answers(desk);
  expect(sent).toEqual(["At four"]);
});

test("for the anonymous count: that something was sent, or could not be, and nothing for what was kept back", async () => {
  const home = process.env.SHIKIGAMI_HOME, dir = tempDir("answer-home-"), noted = () => (existsSync(join(dir, "lately")) ? readdirSync(join(dir, "lately")).sort() : []);
  process.env.SHIKIGAMI_HOME = dir;
  try {
    writeFileSync(join(dir, "stats.json"), '{"on":true,"asked":2,"seen":1}');
    await draft();
    fail = new Kept("pace"); await send("At three");
    between = () => { add(LIN, "Or at four?"); }; await send("At three"); // they wrote meanwhile
    expect(noted()).toEqual([]);
    between = () => {}; fail = new NotSent("offline");
    askAnswer(desk, CHAT, Date.now()); await answers(desk); await answers(desk);
    await send("At three");
    expect(noted()).toEqual(["send"]);
    fail = undefined; await send("At three");
    expect([sent, noted()]).toEqual([["At three"], ["send", "sent"]]);
  } finally { if (home === undefined) delete process.env.SHIKIGAMI_HOME; else process.env.SHIKIGAMI_HOME = home; }
});
