import { afterEach, beforeEach, expect, test } from "bun:test";
import { answers, askAnswer, LINE_GAP_MS, LINE_HOUR, lineEnds, lineView, sendInTurn, sendLine, stopLine, answerView, UNDO_MS } from "../src/platforms/answer.ts";
import { alike, calledBy, greetingRules, greets, massy, wishes } from "../src/platforms/greetings.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { setTrait } from "../src/platforms/lark/card.ts";
import { hear, waitingView, type Heard } from "../src/platforms/waiting.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

test("only good wishes are a greeting, in four languages", () => {
  for (const x of ["新年快乐！", "元旦快乐，身体健康，万事如意[烟花]", "小满，新年好呀~", "祝您和家人春节愉快、阖家幸福", "恭喜发财，蛇年大吉", "新年快乐哥", "王总新年快乐", "老王，元旦快乐哈哈哈", "新年快樂，萬事如意", "新的一年祝你身体健康，工作顺利！", "2027 新年快乐🎉", "给您拜年了", "新年快乐，谢谢", "Happy New Year! Wishing you and your family all the best", "Hi Remy, happy new year!", "あけましておめでとうございます。今年もよろしくお願いします", "¡Feliz año nuevo! Mucha salud"]) expect([x, greets("text", x, ["林小满", "Remy"])]).toEqual([x, true]);
  expect(greets("image", "新年快乐")).toBe(false);
});
test("one word that is no wish keeps it out", () => {
  for (const x of ["新年快乐 在吗", "新年快乐，有空聊聊", "新年快乐，借我点钱", "新年快乐，我离职了", "新年快乐哥，那个事咋样了", "元旦快乐 出来喝酒", "新年快乐，欠你的饭补上", "Happy New Year! are you free", "新年快乐，合同发我一下", "新年好，明天上班吗？", "春节快乐 顺便把发票寄过来", "过年期间谁值班", "好的", "Happy New Year, please send me the file", "新年快乐，3点开会", "新年快乐，老房子那边漏水漏得厉害了", "新年快乐，在", "新年快乐，你", "新年快乐，你呢", "新年快乐，小区停电", "新年快乐，找老师", "新年快乐，生病了", "新年快乐，分手了", "[红包]新年快乐", "Happy new year, all good with you", "Happy new year, call me", "Happy new year, I miss you", "あけましておめでとう、明日どう", "Feliz año, llámame"]) expect([x, greets("text", x, ["林小满", "Remy"])]).toEqual([x, false]);
  // Sent by the user, it is a greeting all the same.
  expect(wishes("text", "新年快乐，改天一起吃饭")).toBe(true);
});
test("what reads as sent to many, and two drafts that are nearly one", () => {
  expect(massy("新年快乐")).toBe(false);
  expect(massy("值此新春佳节来临之际，谨祝您和您的家人新年快乐，身体健康，工作顺利，万事如意，阖家幸福！")).toBe(true);
  for (const x of ["辞旧迎新，岁序更替，华章日新，祝您新年快乐", "新年快乐，身体健康，工作顺利，万事如意，心想事成"]) expect([x, massy(x), greets("text", x)]).toEqual([x, true, true]);
  expect(massy("新年快乐，身体健康，万事如意")).toBe(false);
  expect(alike("新年快乐，今年一起再爬一次山", "新年快乐！今年一起再爬一次山吧")).toBe(true);
  expect(alike("新年快乐，今年一起再爬一次山", "谢谢王老师，也祝您新的一年身体好")).toBe(false);
});
test("a name is used only when it is noted", () => {
  expect(greetingRules("王老师")).toContain('"王老师"');
  expect(greetingRules(undefined)).toContain("use no name");
});

const ME = "ou_me";
let desk: Desk, now: number, out: { chat: string; text: string }[], broken: Set<string>;
beforeEach(() => {
  const api = new OncallApi(ME);
  api.identity = () => ME;
  api.owner = ME;
  desk = new Desk(api, tempDir("greetings-"));
  now = Date.now(); out = []; broken = new Set();
  desk.set("plan", null);
  desk.plan = (() => ({ owner: ME, targets: {}, allSince: 0, excluded: [] })) as unknown as Desk["plan"];
  desk.press = async (t, _upTo, text) => { if (broken.has(t.chat)) return { trouble: "changed", upTo: "om_new" }; out.push({ chat: t.chat, text }); return {}; };
});
afterEach(() => desk.db.close());
const said = (chat: string, text: string, more: Partial<Heard> = {}): Heard => ({ chat, scope: "person", name: "编造" + chat, mine: false, who: "", peer: "ou_" + chat, text, type: "text", at: now - 60_000, ...more });
const list = () => waitingView([desk], now, () => [], new Set());
const draft = (chat: string, text: string) => { askAnswer(desk, chat, now, true); desk.set("answer:" + chat, { ...desk.get<object>("answer:" + chat)!, state: "draft", upTo: "om_1", draft: text }); };

test("greetings are told apart, and never hide a request before them", () => {
  hear(desk, [said("a", "新年快乐"), said("b", "合同什么时候能签", { at: now - 120_000 }), said("b", "新年快乐"), said("g", "新年快乐", { scope: "group" }), said("m1", "祝大家新年快乐身体健康万事如意"), said("m2", "祝大家新年快乐，身体健康，万事如意！")]);
  const by = Object.fromEntries(list().map((w) => [w.id, w.greeting]));
  expect(by).toEqual({ a: {}, b: undefined, g: undefined, m1: { mass: true }, m2: { mass: true } });
});
test("an answer to the user's own greeting waits for nothing", () => {
  hear(desk, [said("a", "", { mine: true, wished: true, at: now - 120_000 }), said("a", "新年快乐，谢谢")]);
  expect(list()[0]).toMatchObject({ idle: "wished" });
  expect(list()[0]!.greeting).toBeUndefined();
});
test("where on-call answers by itself, a greeting is not collected", () => {
  desk.plan = (() => ({ owner: ME, targets: { a: { chat: "a" } }, allSince: 0, excluded: [] })) as unknown as Desk["plan"];
  hear(desk, [said("a", "新年快乐")]);
  expect(list()[0]!.greeting).toBeUndefined();
});
test("what the user calls them is looked up", () => {
  setTrait(desk, "ou_a", "编造", "call", "小编", now);
  expect(calledBy(desk)("lark", "ou_a")).toBe("小编");
  expect(calledBy(desk)("lark", "ou_b")).toBeUndefined();
});

const go = async (at: number) => { sendInTurn(desk, at); await answers(desk); };
test("they go out one after the other, with ten seconds to take them back", async () => {
  hear(desk, ["a", "b"].map((c) => said(c, "新年快乐")));
  draft("a", "一"); draft("b", "二");
  expect(sendLine(desk, [{ desk, chat: "a", text: "一" }, { desk, chat: "b", text: "二" }], now)).toBe(2);
  expect(lineView(desk, now)).toMatchObject({ left: 2, soon: now + UNDO_MS });
  await go(now + 1_000);
  expect(out).toEqual([]);
  await go(now + UNDO_MS + 10);
  expect(out).toEqual([{ chat: "a", text: "一" }]);
  await go(now + UNDO_MS + 1_000);
  expect(out).toHaveLength(1);
  await go(now + UNDO_MS + LINE_GAP_MS + 20);
  expect(out.map((x) => x.chat)).toEqual(["a", "b"]);
  sendInTurn(desk, now + UNDO_MS + LINE_GAP_MS + 1_000);
  expect(lineView(desk, now)).toBeUndefined();
});
test("they can be stopped, and are drafts again with what the user wrote", () => {
  hear(desk, [said("a", "新年快乐")]);
  draft("a", "一");
  sendLine(desk, [{ desk, chat: "a", text: "改过的" }], now);
  expect(stopLine(desk, now + 1)).toBe(1);
  expect(answerView(desk, "a", now + 2)).toMatchObject({ state: "draft", text: "改过的" });
});
test("somebody who wrote again gets nothing, and the others do", async () => {
  hear(desk, ["a", "b"].map((c) => said(c, "新年快乐")));
  draft("a", "一"); draft("b", "二"); broken.add("a");
  sendLine(desk, [{ desk, chat: "a", text: "一" }, { desk, chat: "b", text: "二" }], now);
  await go(now + UNDO_MS + 10);
  await go(now + UNDO_MS + LINE_GAP_MS + 20);
  expect(out.map((x) => x.chat)).toEqual(["b"]);
  expect(answerView(desk, "a", Date.now())).toMatchObject({ state: "draft", trouble: "changed" });
});
test("after so many in an hour the others wait for the next one", () => {
  const noon = new Date(now).setHours(12, 0, 0, 0);
  hear(desk, [said("a", "新年快乐")]);
  draft("a", "一");
  sendLine(desk, [{ desk, chat: "a", text: "一" }], now);
  desk.set("greet-sent", Array.from({ length: LINE_HOUR }, (_, i) => now - 60_000 + i));
  sendInTurn(desk, now + UNDO_MS + 60_000);
  expect(answerView(desk, "a", now)).toMatchObject({ state: "queued" });
  expect(lineView(desk, now)!.by).toBeGreaterThan(now + 50 * 60_000);
  expect(new Date(lineEnds(noon)).getHours()).toBe(22);
  expect(lineEnds(new Date(now).setHours(23, 0, 0, 0)) - new Date(now).setHours(23, 0, 0, 0)).toBe(3_600_000);
});
test("after a long sleep, or too late in the evening, they are drafts again and the user hears of it", () => {
  for (const [more, trouble] of [[{ seen: 31 * 60_000 }, "slept"], [{ until: 1 }, "late"]] as const) {
    hear(desk, [said("a", "新年快乐")]);
    draft("a", "一");
    sendLine(desk, [{ desk, chat: "a", text: "一" }], now);
    const line = desk.get<{ seen: number; until: number }>("greet-line")!;
    desk.set("greet-line", { ...line, ...("seen" in more ? { seen: now - more.seen } : { until: now }) });
    sendInTurn(desk, now + 1);
    expect(answerView(desk, "a", now + 2)).toMatchObject({ state: "draft", trouble });
    expect(out).toEqual([]);
  }
});
