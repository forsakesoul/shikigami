import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addImpression, impressions, impressionsOf, mergeNotes, putFirst, setGist, setImpression, takeMoments, whoIs, type Shown } from "../src/platforms/lark/impression.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { apart, HIDDEN, setApart, unmeet } from "../src/platforms/lark/people.ts";
import { People, peopleView } from "../src/platforms/lark/people-view.ts";

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const desk = () => { const d = mkdtempSync(join(tmpdir(), "impression-")); dirs.push(d); return new Desk(undefined, d); };
const P = { key: "wechat:wxid_mu", name: "穆小雨" }, T = Date.parse("2026-11-20T10:00:00Z");
const line = (id: string, text: string, mine = false, more: Partial<Shown> = {}): Shown => ({ id, at: T, by: mine ? "me" : P.key, mine, text, ...more });
const lines = [line("m1", "我去年辞了职在清迈开了家陶瓷店"), line("m2", "上次一起去爬的那座山叫什么来着", true), line("m3", "鸡笼山，你还把水壶掉下去了"), line("m4", "收到", true, { agent: true })];
const take = (d: Desk, moments: unknown, gist: unknown = null, l = lines, chat: { name: string; group?: true } = { name: P.name }) => takeMoments(d, P, moments, gist, l, chat, T);
const texts = (d: Desk) => impressionsOf(d.db)([P.key]).moments.map((m) => m.text);

test("a concrete thing is kept with the lines it rests on", () => {
  const d = desk();
  expect(take(d, [{ text: "在清迈开了家陶瓷店", proof: [1], sure: true, weight: 3 }, { text: "一起爬鸡笼山，你把水壶掉下去了", proof: [2, 3], sure: false, weight: 2 }], "以前一起爬山的朋友，最近聊清迈的店")).toBe(2);
  const got = impressionsOf(d.db)([P.key]);
  expect(got.gist?.text).toBe("以前一起爬山的朋友，最近聊清迈的店");
  expect(got.moments.map((m) => [m.text, m.sure, m.quote?.length])).toEqual([["在清迈开了家陶瓷店", true, 1], ["一起爬鸡笼山，你把水壶掉下去了", false, 2]]);
});
test("without proof, with a number or words nobody wrote, or private: not kept", () => {
  const d = desk();
  expect(take(d, [{ text: "养了一只叫豆包的猫", proof: [] }, { text: "养了一只叫豆包的猫", proof: [9] }, { text: "回了句收到就没下文", proof: [4] }, { text: "在清迈开了3家陶瓷店", proof: [1] }, { text: "说过「人生就是一场旅行」", proof: [1] }, { text: "性格很随和", proof: [1] }, { text: "查出了糖尿病", proof: [1] }, { text: "月薪涨了不少", proof: [1] }, { text: "TA在清迈开店", proof: [1] }])).toBe(0);
});
test("in a group only what they said themselves", () => {
  const d = desk(), l = [line("g1", "穆小雨在清迈开店", false, { by: "wechat:wxid_other" }), line("g2", "对，开了家陶瓷店")];
  expect(take(d, [{ text: "在清迈开店的那位", proof: [1] }], null, l, { name: "爬山群", group: true })).toBe(0);
  expect(take(d, [{ text: "在清迈开陶瓷店", proof: [1, 2] }], null, l, { name: "爬山群", group: true })).toBe(1);
});
test("the same matter becomes one, with the older wording still found", () => {
  const d = desk();
  take(d, [{ text: "在清迈开了家陶瓷店", proof: [1] }]);
  const id = impressions(d.db)[0]!.id;
  take(d, [{ text: "清迈的店搬到了河边", proof: [1], same: id }], null, [line("m9", "店搬到河边了")]);
  expect(texts(d)).toEqual(["清迈的店搬到了河边"]);
  expect(impressions(d.db)[0]!.was).toEqual(["在清迈开了家陶瓷店"]);
  expect(whoIs(d, "开陶瓷店的那个")[0]?.name).toBe("穆小雨");
});
test("the user's own come first and the AI leaves them alone", () => {
  const d = desk();
  take(d, [{ text: "在清迈开了家陶瓷店", proof: [1], weight: 3 }]);
  const own = addImpression(d, P.key, P.name, "上次一起吃饭坐我旁边那个", T);
  take(d, [{ text: "吃饭坐旁边，还聊了陶瓷", proof: [3], same: own }]);
  expect(texts(d)).toEqual(["上次一起吃饭坐我旁边那个", "在清迈开了家陶瓷店"]);
  putFirst(d, impressions(d.db).find((i) => i.by === "read")!.id, T);
  expect(texts(d)[0]).toBe("在清迈开了家陶瓷店");
  expect(() => addImpression(d, P.key, P.name, "银行卡 6222 0212 3456 7890 123")).toThrow();
});
test("one that was taken away does not come back, and nothing of it is kept", () => {
  const d = desk();
  take(d, [{ text: "在清迈开了家陶瓷店", proof: [1] }]);
  setImpression(d, impressions(d.db)[0]!.id, "");
  expect(take(d, [{ text: "清迈那家陶瓷店是自己开的", proof: [1] }])).toBe(0);
  const kept = (d.db.query("select v from local where k glob 'impress*'").all() as { v: string }[]).map((r) => r.v).join();
  expect(kept).not.toContain("清迈");
  expect(kept).not.toContain("m1");
});
test("what was noted before becomes impressions, except how to talk to them", () => {
  const d = desk();
  setApart(d, P.key, P.name, "about", "一起钓鱼", T);
  setApart(d, P.key, P.name, "met", "大学室友", T);
  setApart(d, "wechat:wxid_b", "周远", "about", "跟我说话别用表情", T);
  mergeNotes(d, T);
  expect(texts(d)).toEqual(["一起钓鱼"]);
  expect(impressionsOf(d.db)([P.key]).gist?.text).toBe("大学室友");
  take(d, [], "最近在聊清迈的陶瓷店");
  expect(impressionsOf(d.db)([P.key]).gist?.text).toBe("大学室友 · 最近在聊清迈的陶瓷店");
  expect(apart(d.db).map((n) => [n.name, n.what, n.text])).toEqual([["周远", "tone", "跟我说话别用表情"]]);
});
test("the user's own sentence on who it is stays", () => {
  const d = desk();
  setGist(d, P.key, P.name, "爬山认识的", T);
  take(d, [], "在清迈开陶瓷店的朋友");
  expect(impressionsOf(d.db)([P.key]).gist).toEqual({ key: P.key, text: "爬山认识的", by: "said" });
});
test("somebody is found by what is remembered of them", () => {
  const d = desk();
  take(d, [{ text: "在清迈开了家陶瓷店", proof: [1] }]);
  addImpression(d, "wechat:wxid_b", "周远", "上次一起吃火锅，聊到清迈", T);
  expect(whoIs(d, "去清迈开店的那个是谁").map((x) => x.name)).toEqual(["穆小雨"]);
  expect(whoIs(d, "一起吃火锅那个").map((x) => x.name)).toEqual(["周远"]);
  expect(whoIs(d, "会弹钢琴的那个")).toEqual([]);
  d.set(HIDDEN, ["wechat"]);
  expect(whoIs(d, "一起吃火锅那个")).toEqual([]);
  expect(take(d, [{ text: "一起爬过鸡笼山", proof: [3] }])).toBe(0);
});
test("on the page: noted, changed, undone, and gone with the person", () => {
  const d = desk(), page = new People(d, () => [{ key: P.key, name: P.name, app: "wechat" as const }], () => T), shown = () => peopleView(d, [{ key: P.key, name: P.name, app: "wechat" as const }], T, "zh").people.find((p) => p.name === P.name) as { moments?: { id: string; text: string }[] };
  const done = page.set([P.key], "recall", "上次一起吃饭那个");
  expect(shown().moments?.map((m) => m.text)).toEqual(["上次一起吃饭那个"]);
  page.set([shown().moments![0]!.id], "moment", "在杭州一起吃饭那个");
  expect(shown().moments?.[0]?.text).toBe("在杭州一起吃饭那个");
  expect(page.undo(done.undo)).toBe(false);
  unmeet(d, P.key);
  expect(shown().moments).toBeUndefined();
});
