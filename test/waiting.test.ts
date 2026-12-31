// Who waits for the user's answer: made of what is read anyway, and gone as soon as they answer.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { join } from "node:path";
import { MARKS } from "../src/mark.ts";
import type { LarkMessage } from "../src/platforms/lark/chat.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { dropWaiting, everyMs, hear, heardIn, lookForWaiting, onlyThanks, tidyWaiting, waitingView, wantWaiting, type Heard } from "../src/platforms/waiting.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const ME = "ou_me", LIN = "ou_lin", NOW = new Date(2026, 11, 30, 10).getTime(), MIN = 60_000, DAY = 86_400_000;
let desk: Desk, api: OncallApi, calls: string[][], pages: Record<string, object[]>, id = 0;
const said = (text: string, at: number, more: Partial<Heard> = {}): Heard => ({ chat: "oc_lin", scope: "person", name: "林知夏", mine: false, who: "", peer: LIN, text, type: "text", at, ...more });
const mine = (at: number, chat = "oc_lin") => said("", at, { mine: true, chat });
const view = (now = Date.now(), tags: Record<string, string[]> = {}, asking = new Set<string>()) => waitingView([desk], now, (_, p) => tags[p] ?? [], asking);
const open = (now?: number) => view(now).filter((x) => !x.idle).map((x) => x.text), idle = (now?: number) => view(now).filter((x) => x.idle).map((x) => [x.text, x.idle]);
const found = (content: string, at: number, from = LIN, more: object = {}) => ({ message_id: "om_" + ++id, chat_id: "oc_lin", chat_type: "p2p", chat_name: "林知夏", msg_type: "text", content, time: at, sender: { id: from, name: "林知夏", sender_type: "user" }, ...more });
const cover = (allSince = 0) => desk.set("plan", { owner: ME, epoch: "one", allSince, targets: {}, excluded: [] });
beforeEach(() => {
  setSystemTime(NOW); calls = []; pages = {}; id = 0;
  api = new OncallApi(ME);
  api.identity = () => ME;
  api.get = async (...a: string[]) => { calls.push(a); return { messages: pages[a.includes("--is-at-me") ? "at" : a.includes("p2p") ? "p2p" : a.includes("--sender") ? "own" : "all"] ?? [], has_more: false }; };
  desk = new Desk(api, join(tempDir("waiting-"), "oncall"));
  cover();
});
afterEach(() => { setSystemTime(); desk.db.close(); });

test("whoever wrote last waits, until the user answers from wherever", () => {
  hear(desk, [said("对账查到了吗", NOW - 5 * MIN)]);
  expect(view()).toEqual([{ id: "oc_lin", app: "lark", scope: "person", name: "林知夏", who: "", peer: "ou_lin", text: "对账查到了吗", type: "text", at: NOW - 5 * MIN, from: NOW - 5 * MIN }]);
  hear(desk, [mine(NOW - MIN)]);
  expect(view()).toEqual([]);
  // What was read before is read again.
  hear(desk, [said("对账查到了吗", NOW - 5 * MIN)]);
  expect(view()).toEqual([]);
  hear(desk, [said("那第三笔呢", NOW)]);
  expect(open()).toEqual(["那第三笔呢"]);
});

test("the order in which it is heard does not matter, and they wait since the first question", () => {
  hear(desk, [said("还在吗", NOW - MIN), mine(NOW - 9 * MIN), said("周四能给吗", NOW - 6 * MIN), said("旧的", NOW - 10 * MIN)]);
  expect(view()).toMatchObject([{ text: "还在吗", from: NOW - 6 * MIN, at: NOW - MIN }]);
});

test("thanks need no answer, but do not answer the question before them", () => {
  hear(desk, [said("好的，谢谢！", NOW - 5 * MIN)]);
  expect([open(), idle()]).toEqual([[], [["好的，谢谢！", "thanks"]]]);
  hear(desk, [said("对了，几点开会？", NOW - 4 * MIN), said("谢谢", NOW - 3 * MIN)]);
  expect(open()).toEqual(["对了，几点开会？"]);
  expect(view()[0]!.from).toBe(NOW - 4 * MIN);
  for (const x of ["收到", "OK", "ok 👍", "Thanks a lot!", "got it, thanks", "ありがとうございます。", "了解です", "vale, gracias", "[OK]", "👍", "理解了", "可以了,谢谢", "好的好的", "没问题", "嗯嗯，小林在查了", "我在看了", "@Lin 收到", "sounds good", "I'm on it"]) expect([x, onlyThanks("text", x)]).toEqual([x, true]);
  for (const x of ["好的吗？", "收到了吗", "ok?", "谢谢，另外发票呢", "Thanks, and the invoice?", "了解ですか？", "vale, ¿y mañana?", "", "行程发我一下", "?", "嗯嗯，小林在查吗", "老板在看了", "你在处理了吗", "好的，那报价单什么时候能给我", "可以了，再加一行标题", "他在问了", "在查了，你先把账号发我"]) expect([x, onlyThanks("text", x)]).toEqual([x, false]);
  expect([onlyThanks("sticker", ""), onlyThanks("image", "[image]")]).toEqual([true, false]);
});

test("no answer needed: it leaves the list, and comes back when they write again", () => {
  hear(desk, [said("在吗", NOW - 5 * MIN)]);
  expect(dropWaiting(desk, "oc_lin")).toBe(true);
  expect([open(), idle(), dropWaiting(desk, "oc_lin")]).toEqual([[], [["在吗", "dropped"]], false]);
  hear(desk, [said("在吗", NOW - 5 * MIN)]);
  expect(open()).toEqual([]);
  hear(desk, [said("帮我看下这个", NOW)]);
  expect(open()).toEqual(["帮我看下这个"]);
  expect(dropWaiting(desk, "oc_nobody")).toBe(false);
});

test("in a group only what names the user or answers them counts; everybody at once does not, nor does a bot", () => {
  const t = { chat: "oc_team", scope: "group" as const, name: "上线群" };
  const m = (content: string, at: number, more: object = {}) => ({ ...found(content, at, LIN, more), chat_id: t.chat }) as unknown as LarkMessage;
  const own = m("明天十点发", NOW - 9 * MIN, { sender: { id: ME, sender_type: "user" } });
  const heard = heardIn(t, [m("@我 几点？", NOW - 5 * MIN, { mentions: [{ id: ME, name: "我" }] }), m("@所有人 开会", NOW - 4 * MIN, { mentions: [{ id: "all", name: "所有人" }] }), m("改到十一点吧", NOW - 3 * MIN, { reply_to: own.message_id }), m("随便聊聊", NOW - 2 * MIN), m("构建失败", NOW - MIN, { mentions: [{ id: ME }], sender: { id: "cli_1", sender_type: "app" } }), own], ME);
  expect(heard.map((x) => [x.text, x.mine, x.who])).toEqual([["@我 几点？", false, "林知夏"], ["改到十一点吧", false, "林知夏"], ["", true, ""]]);
});

test("Lark tells only the minute: within it the place in the chat decides", () => {
  const t = { chat: "oc_lin", scope: "person" as const, name: "林知夏" }, m = (content: string, place: number, from = LIN) => ({ message_id: "om_p" + place, chat_id: t.chat, msg_type: "text", content, create_time: "2026-12-30 09:58", message_position: String(place), sender: { id: from, sender_type: "user" } }) as unknown as LarkMessage;
  hear(desk, heardIn(t, [m("在的", 8, ME), m("在吗", 7)], ME));
  expect(open()).toEqual([]);
  hear(desk, heardIn(t, [m("几点开会？", 9), m("在的", 8, ME), m("在吗", 7)], ME));
  expect(open()).toEqual(["几点开会？"]);
});

test("the mark of an AI is not shown, a picture shows as its kind, and what was taken back is not heard", () => {
  hear(desk, [said(MARKS.zh[0] + "几点开会？", NOW - MIN)]);
  expect(open()).toEqual(["几点开会？"]);
  hear(desk, [said("[Image: img_1]", NOW, { type: "image" })]);
  expect(view()).toMatchObject([{ type: "image", text: "" }]);
  expect(heardIn({ chat: "oc_lin", scope: "person", name: "" }, [{ ...found("算了", NOW), deleted: true } as unknown as LarkMessage], ME)).toEqual([]);
});

test("where only the chat list is read: unread waits, and a chat that went on was answered", () => {
  const at = NOW - 5 * MIN;
  hear(desk, [said("", at, { unsure: true })]);
  expect(view()).toEqual([]); // who wrote last is not known
  hear(desk, [said("晚上吃饭吗", at)]);
  hear(desk, [said("", at, { unsure: true })]);
  expect([open(), idle(NOW + 2 * DAY)]).toEqual([["晚上吃饭吗"], [["晚上吃饭吗", "seen"]]]);
  hear(desk, [said("", NOW, { unsure: true })]);
  expect(view()).toEqual([]);
  // The chat itself says that it was the other one who went on.
  hear(desk, [said("七点？", NOW)]);
  expect(open()).toEqual(["七点？"]);
});

test("a boss or a customer comes first, then who has waited longest; a question with options stands elsewhere", () => {
  hear(desk, [said("一", NOW - 9 * MIN, { chat: "oc_1", peer: "ou_1" }), said("二", NOW - 20 * MIN, { chat: "oc_2", peer: "ou_2" }), said("三", NOW - MIN, { chat: "oc_3", peer: "ou_3" }), said("四", NOW - MIN, { chat: "oc_4", peer: "ou_4" })]);
  expect(view(NOW, { ou_3: ["重要客户"] }, new Set(["oc_4"])).map((x) => x.text)).toEqual(["三", "二", "一"]);
});

test("nothing older than a week is shown or kept", () => {
  hear(desk, [said("旧事", NOW - 6 * DAY), said("更旧", NOW - 8 * DAY, { chat: "oc_old" })]);
  expect(open()).toEqual(["旧事"]);
  expect(open(NOW + 2 * DAY)).toEqual([]);
  tidyWaiting(desk, NOW + 2 * DAY);
  expect(desk.db.query("select count(*) as n from local where k glob 'waits:*'").get()).toEqual({ n: 0 });
});

test("Lark: three short searches while the app is in front, none otherwise, and none twice in two minutes", async () => {
  pages = { p2p: [found("对账查到了吗", NOW - 5 * MIN), found("在", NOW - 3 * MIN, LIN, { chat_id: "oc_bob", chat_name: "Bob" })], at: [found("@我 几点？", NOW - 2 * MIN, LIN, { chat_id: "oc_team", chat_type: "group", chat_name: "上线群", mentions: [{ id: ME }] })], own: [found("在的", NOW - MIN, ME, { chat_id: "oc_bob" })] };
  await lookForWaiting(desk, NOW);
  expect(calls).toEqual([]);
  wantWaiting(desk, NOW);
  await lookForWaiting(desk, NOW);
  expect(calls).toHaveLength(3);
  expect(view()).toMatchObject([{ text: "对账查到了吗" }, { text: "@我 几点？", scope: "group", who: "林知夏", name: "上线群" }]);
  await lookForWaiting(desk, NOW + MIN);
  expect(calls).toHaveLength(3);
  // Nobody looks any more.
  await lookForWaiting(desk, NOW + 10 * MIN);
  expect(calls).toHaveLength(3);
  wantWaiting(desk, NOW + 10 * MIN);
  await lookForWaiting(desk, NOW + 10 * MIN);
  expect(calls).toHaveLength(6);
  expect(calls[3]![calls[3]!.indexOf("--start") + 1]).toBe(new Date(NOW - MIN).toISOString().slice(0, 19) + "Z");
});

test("Lark under cover all: its own search brings it, and nothing more is asked than what was there before, once", async () => {
  cover(NOW);
  wantWaiting(desk, NOW);
  await lookForWaiting(desk, NOW);
  expect(calls).toHaveLength(3);
  pages = { all: [found("对账查到了吗", NOW + 4 * MIN)] };
  setSystemTime(NOW + 5 * MIN);
  wantWaiting(desk, NOW + 5 * MIN);
  await lookForWaiting(desk, NOW + 5 * MIN);
  expect(calls).toHaveLength(3);
  await api.discover(NOW, NOW + 5 * MIN);
  expect(open()).toEqual(["对账查到了吗"]);
});

test("a chat that is shut waits like any other, whatever is covered: on-call answers nothing there, and the user is still shown it", async () => {
  for (const allSince of [0, NOW - DAY]) {
    desk.db.run("delete from local");
    desk.set("plan", { owner: ME, epoch: "one", allSince, targets: {}, excluded: ["oc_lin", "oc_team"] });
    pages = { p2p: [found("对账查到了吗", NOW - 5 * MIN)], at: [found("@我 几点？", NOW - 2 * MIN, LIN, { chat_id: "oc_team", chat_type: "group", chat_name: "上线群", mentions: [{ id: ME }] })] };
    pages.all = [...pages.p2p!, ...pages.at!];
    if (allSince > 0) await desk.tick().catch(() => {});
    else { wantWaiting(desk, NOW); await lookForWaiting(desk, NOW); }
    expect(open()).toEqual(["对账查到了吗", "@我 几点？"]);
  }
});

test("an app that does not answer is left alone as long as one that does", async () => {
  hear(desk, [said("在吗", NOW - MIN)]);
  api.get = async (...a) => { calls.push(a); throw Error("offline"); };
  for (const at of [NOW, NOW + MIN]) { wantWaiting(desk, at); await lookForWaiting(desk, at); }
  expect([calls.length, open()]).toEqual([3, ["在吗"]]); // its three searches go out at once
  wantWaiting(desk, NOW + everyMs("lark"));
  await lookForWaiting(desk, NOW + everyMs("lark"));
  expect(calls).toHaveLength(6);
});
