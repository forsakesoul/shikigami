// The session of somebody who is away asks the user. It is listed for them, their own answer goes out, and no AI answers it.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { join } from "node:path";
import { message, questions, read, whole, type Choice } from "../src/choices.ts";
import { MARKS } from "../src/mark.ts";
import { answerAsking, askingView, noteAsking } from "../src/platforms/lark/asked-of-me.ts";
import type { LarkMessage } from "../src/platforms/lark/chat.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { AppSession, type Deps } from "../src/platforms/lark/oncall-app.ts";
import { perform } from "../src/platforms/lark/oncall-controls.ts";
import { classify } from "../src/platforms/lark/oncall-policy.ts";
import { screen } from "../src/platforms/lark/oncall-screen.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { hear } from "../src/platforms/waiting.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const ME = "ou_me", LIN = "ou_lin", CHAT = { chat: "oc_lin", name: "林知夏" }, NOW = new Date(2026, 11, 29, 10).getTime();
const PAGE: Choice = { background: "100 条要 3 秒", options: ["50 条", "100 条"], best: 0, otherwise: "先停着" }, TEXT: Choice = { background: "周三要提测", options: ["用旧的", "等设计稿"], best: 1, otherwise: "晚一天" };
const TWO = message([{ n: 1, text: whole("每页给多少条？", PAGE, "zh") }, { n: 2, text: whole("先用旧文案吗？", TEXT, "zh") }], "zh"), ONE = message([{ n: 1, text: whole("每页给多少条？", PAGE, "zh") }], "zh");
let desk: Desk, sent: string[][], chat: LarkMessage[], reactions: object[], fails: boolean, id: number;
const msg = (content: string, from = LIN, more = {}) => { const m = { message_id: "om_" + ++id, chat_id: CHAT.chat, msg_type: "text", content, create_time: String(Date.now()), sender: { id: from, sender_type: "user" }, ...more } as unknown as LarkMessage; chat.unshift(m); return m; };
const look = () => noteAsking(desk, CHAT, chat, Date.now()), open = () => askingView(desk).map((x) => x.id);
beforeEach(() => {
  setSystemTime(NOW); sent = []; chat = []; reactions = []; fails = false; id = 0;
  const api = new OncallApi(ME);
  api.identity = () => ME;
  api.get = async (...a: string[]) => { if (a[1] === "reactions") return { items: reactions }; sent.push(a); if (fails) throw Error("offline"); return { message_id: "om_sent" + sent.length }; };
  desk = new Desk(api, join(tempDir("asked-"), "oncall"));
  desk.set("plan", { owner: ME, epoch: "one", allSince: 0, targets: {}, excluded: [] });
  desk.set("locale", "zh");
});
afterEach(() => { setSystemTime(); desk.db.close(); });
const text = (n = 0) => JSON.parse(sent[n]![sent[n]!.indexOf("--content") + 1]!).text as string;

test("what one side writes the other side reads, in all four languages, and nothing else is taken for it", () => {
  for (const l of ["zh", "en", "ja", "es"] as const) {
    const one = message([{ n: 1, text: whole("Which\nheader?", PAGE, l) }], l), two = message([{ n: 1, text: whole("Which header?", PAGE, l) }, { n: 2, text: whole("Which footer?", TEXT, l) }], l);
    expect(questions(one)).toEqual([{ ...PAGE, n: 1, of: 1, question: "Which header?" }]);
    expect(questions(two)).toEqual([{ ...PAGE, n: 1, of: 2, question: "Which header?" }, { ...TEXT, n: 2, of: 2, question: "Which footer?" }]);
  }
  for (const x of ["A. 50 条\nB. 100 条", "你选 A 还是 B？", whole("每页给多少条？", PAGE, "zh")]) expect(questions(x)).toEqual([]);
});

test("it is listed with or without a mark, and on-call drafts no answer", async () => {
  const marked = msg("[AI 代发] " + TWO);
  await look(); await look();
  expect(askingView(desk)).toMatchObject([{ id: marked.message_id + "#1", name: "林知夏", question: "每页给多少条？", options: ["50 条", "100 条"], best: 0 }, { id: marked.message_id + "#2", best: 1, otherwise: "晚一天" }]);
  expect(classify([msg(TWO)], ME, { ...CHAT, scope: "person", peer: LIN, since: 1 }, [])).toBe("request");
  msg(TWO, ME); // what the user's own sessions ask is not for them
  await look();
  expect(new Set(askingView(desk).map((x) => x.who))).toEqual(new Set([LIN]));
});

test("the choice goes out once, as an answer that the other side reads", async () => {
  const m = msg(TWO);
  await look();
  expect(await answerAsking(desk, m.message_id + "#1", { pick: 0 })).toBeTrue();
  expect(await answerAsking(desk, m.message_id + "#1", { pick: 1 })).toBeFalse();
  expect(await answerAsking(desk, m.message_id + "#2", { pick: 3 })).toBeFalse();
  expect(sent).toHaveLength(1);
  expect(sent[0]).toContain(m.message_id!);
  expect([read(text(), PAGE, 1, 2), read(text(), TEXT, 2, 2)]).toEqual([{ kind: "pick", at: 0, text: "A. 50 条" }, undefined]);
  await answerAsking(desk, m.message_id + "#2", { said: "先用旧的，我去催" });
  expect(read(text(1), TEXT, 2, 2)).toEqual({ kind: "words", text: "先用旧的，我去催" });
  expect(open()).toEqual([]);
  const one = msg(ONE);
  await look();
  await answerAsking(desk, one.message_id + "#1", { pick: 1 });
  expect(read(text(2), PAGE, 1, 1)).toEqual({ kind: "pick", at: 1, text: "B. 100 条" });
});

test("a send that fails leaves it open, and the second try cannot arrive twice", async () => {
  const m = msg(ONE);
  await look();
  fails = true;
  await expect(answerAsking(desk, m.message_id + "#1", { pick: 0 })).rejects.toThrow("offline");
  expect(open()).toHaveLength(1);
  fails = false;
  await answerAsking(desk, m.message_id + "#1", { pick: 0 });
  const key = (x: string[]) => x[x.indexOf("--idempotency-key") + 1];
  expect(key(sent[1]!)).toBe(key(sent[0]!)!);
});

test("answered in Lark it leaves the list: by letter, by reaction, or taken back", async () => {
  const a = msg(TWO);
  await look();
  setSystemTime(NOW + 60_000);
  msg("1A", ME);
  await look();
  expect(open()).toEqual([a.message_id + "#2"]);
  msg("晚上一起吃饭吗", ME); // about something else
  await look();
  expect(open()).toHaveLength(1);
  reactions = [{ reaction_type: { emoji_type: "THUMBSUP" }, operator: { operator_id: ME }, action_time: String(NOW + 60_000) }];
  await look();
  expect(open()).toHaveLength(1); // looked at a minute ago
  setSystemTime(NOW + 6 * 60_000);
  await look();
  expect(open()).toEqual([]);
  reactions = [];
  const b = msg(ONE);
  await look();
  expect(open()).toHaveLength(1);
  (b as { deleted?: boolean }).deleted = true;
  await look();
  expect(open()).toEqual([]);
});

test("the tab and the app show it, and only who may act there answers", async () => {
  const m = msg(TWO), deps: Deps = { now: Date.now, mayAct: async () => false, run: async () => "", running: () => true, touched: () => {}, tabs: () => ({}), hasRex: () => true, sessions: () => undefined as never };
  await look();
  const v = screen(desk.status(), "zh", { icon: () => undefined, pane: () => undefined, names: new Map() });
  expect(v.text).toContain("替 林知夏 决定");
  const pick = v.buttons.flatMap((x) => (x.target.kind === "act" && x.target.act.do === "decide-for" ? [x.target.act] : []));
  expect(pick).toHaveLength(4);
  const s = new AppSession(desk, deps), act = (what: string, more: object) => s.handle(JSON.stringify({ id: 1, do: "act", act: { do: what, ...more } })) as Promise<any>;
  desk.set("heartbeat", Date.now()); desk.set("lastPoll", Date.now());
  expect((s.state() as any).decide).toHaveLength(2);
  expect(await act("de-pick", { id: m.message_id + "#2", text: "A" })).toMatchObject({ error: "readonly" });
  expect(sent).toEqual([]);
  deps.mayAct = async () => true;
  for (const t of ["", "AB", "E", "x"]) expect(await act("de-pick", { id: m.message_id + "#2", text: t })).toMatchObject({ error: "unknown" });
  expect(await act("de-pick", { id: m.message_id + "#2", text: "A" })).toEqual({ id: 1, ok: {} });
  expect(await act("de-pick", { id: m.message_id + "#2", text: "A" })).toMatchObject({ error: "gone" });
  await perform(desk, pick[0]!, undefined);
  expect(sent.map((_, i) => text(i)).map((x) => x.slice(0, 2))).toEqual(["2A", "1A"]);
  const b = msg(ONE);
  await look();
  await act("de-drop", { id: b.message_id + "#1" });
  expect(open()).toEqual([]);
  expect(sent).toHaveLength(2);
});

test("the app gets who waits, without those whose question has options, and puts one away until they write again", async () => {
  const deps: Deps = { now: Date.now, mayAct: async () => true, run: async () => "", running: () => true, touched: () => {}, tabs: () => ({}), hasRex: () => true, sessions: () => undefined as never };
  const s = new AppSession(desk, deps), act = (id: string) => s.handle(JSON.stringify({ id: 1, do: "act", act: { do: "wt-drop", id, app: "lark" } })) as Promise<any>, waits = () => (s.state() as any).waiting as any[];
  desk.set("heartbeat", Date.now()); desk.set("lastPoll", Date.now());
  expect(waits()).toEqual([]);
  const said = (chat: string, name: string, text: string, at: number) => hear(desk, [{ chat, scope: "person", name, mine: false, who: "", peer: "ou_" + name, text, type: "text", at }]);
  msg(TWO); await look();
  said(CHAT.chat, "lin", TWO, NOW - 1000);
  said("oc_gu", "gu", "几点开会？", NOW - 60_000);
  expect(waits()).toMatchObject([{ id: "oc_gu", app: "lark", name: "gu", text: "几点开会？", from: new Date(NOW - 60_000).toISOString() }]);
  expect(await act("oc_gu")).toEqual({ id: 1, ok: {} });
  expect(waits()).toMatchObject([{ id: "oc_gu", idle: "dropped" }]);
  expect(await act("oc_gu")).toMatchObject({ error: "gone" });
  said("oc_gu", "gu", "人呢", NOW);
  expect(waits()[0]!.idle).toBeUndefined();
});
