// Japanese has Han characters too, and must not need the checker for Chinese.
import { expect, test } from "bun:test";
import { passesChatCheck, slopHits } from "../src/chat-check.ts";
import { isChinese } from "../src/chinese.ts";
import { briefInput } from "../src/conversation-brief.ts";
import type { Locale } from "../src/i18n.ts";
import { tongue } from "../src/mark.ts";
import { textHits } from "../src/platforms/lark/oncall-deputy.ts";
import { chineseStyle } from "../src/reply-style.ts";

const on = (l: Locale) => ({ locale: () => l }), none = { HOME: "/nonexistent", OCS_STOP_SLOP: "/nonexistent" };

test("Japanese is not Chinese, on any computer", () => {
  for (const l of ["en", "zh", "ja", "es"] as const) for (const x of ["確認しました。明日の午前中に修正版を送ります。", "了解です", "お疲れ様です", "刘さん、確認済、明日対応予定です", "「没问题」は中国語で大丈夫という意味です", "データを確認中", "OK, thanks", ""])
    expect([l, x, isChinese(x, on(l))]).toEqual([l, x, false]);
});
test("Chinese stays Chinese, also with some Japanese in it", () => {
  for (const l of ["en", "zh", "ja", "es"] as const) for (const x of ["收到，明天上午发你", "把「お知らせ」改成公告，其他的不动", "你看下 `ありがとう` 这个文案", "這個我看一下", "日文那句「確認しました」我来改", "请把按钮改成 はい", "接口在预发布环境已经改好", "明天上午十点前把文案和截图一起交上来，中午以前能看完"])
    expect([l, x, isChinese(x, on(l))]).toEqual([l, x, true]);
  expect(isChinese("我到渋谷了", on("zh"))).toBeTrue();
  expect(isChinese("老王の店", on("zh"))).toBeTrue();
});
test("a few Han characters alone: the chat decides, then the language of the user", () => {
  for (const x of ["了解", "承知", "明日午前"]) {
    expect([x, isChinese(x, on("en")), isChinese(x, on("zh")), isChinese(x, on("ja"))]).toEqual([x, true, true, false]);
    expect([x, isChinese(x, { near: ["いつ届きますか"], ...on("zh") }), isChinese(x, { near: ["什么时候发"], ...on("ja") })]).toEqual([x, false, true]);
    // Nothing to learn from English or from the same few characters: the message before it.
    expect(isChinese(x, { near: ["ok", "了解", "いつですか", "什么时候发"], ...on("en") })).toBeFalse();
  }
  expect(isChinese("確認済", on("en"))).toBeFalse();
});
test("a Japanese reply passes without stop-slop, a Chinese one does not", () => {
  expect(passesChatCheck("確認しました。明日の午前中に修正版を送ります。", [], none)).toBeTrue();
  expect(passesChatCheck("了解", [], none, { near: ["明日の午前でいいですか"] })).toBeTrue();
  expect(passesChatCheck("了解", ["今日中に見ます"], none)).toBeTrue();
  expect(passesChatCheck("了解", [], none, { near: ["明天上午行吗"], ...on("ja") })).toBeFalse();
  expect(passesChatCheck("收到，明天发你", [], none, on("ja"))).toBeFalse();
  expect(slopHits("確認しました", none)).toBeNull();
  expect(textHits("テスト環境を切り替えてもいいですか", [], [], "ja", [], none)).toEqual([]);
  expect(textHits("测试页换成新版行吗？", [], [], "ja", [], none).join()).toContain("stop-slop");
});
test("what is written around it follows: the mark, the hints and the style", () => {
  expect([tongue("確認済"), tongue("把「お知らせ」改成公告"), tongue("了解です"), tongue("可以")]).toEqual(["ja", "zh", "ja", "zh"]);
  const brief = (...texts: string[]) => briefInput({ chat: "c", me: "me", group: false, history: texts.map((content) => ({ content, sender: { id: "peer" } })) });
  expect(brief("いつ届きますか", "至急")).toBeUndefined();
  expect(brief("什么时候发", "加急")).toBeDefined();
  expect(chineseStyle("確認済")).toBe("");
  expect(chineseStyle("把「お知らせ」改成公告")).not.toBe("");
});
