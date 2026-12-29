// What people write back to a question with options, alone and among several.
import { expect, test } from "bun:test";
import { choiceFrom, lacks, message, read, whole, type Choice, type Read } from "../src/choices.ts";

const C: Choice = { background: "100 条要 3 秒，50 条 1 秒", options: ["50 条", "100 条"], best: 0, otherwise: "先停着" };
const pick = (at: number, more = ""): Read => ({ kind: "pick", at, text: ["A. 50 条", "B. 100 条"][at]! + more });

test("all four parts are needed", () => {
  const all = { background: "why", options: ["x", "y"], recommend: "b", otherwise: "it waits" };
  expect(lacks(all)).toEqual([]);
  expect(choiceFrom(all).best).toBe(1);
  expect(lacks({ options: ["x"] })).toEqual(["--background", "--option", "--recommend", "--otherwise"]);
  for (const recommend of ["C", "", "AB", "1"]) expect(lacks({ ...all, recommend })).toEqual(["--recommend"]);
  expect(lacks({ ...all, options: ["a", "b", "c", "d", "e"] })).toEqual(["--option"]);
});

test("one question reads as people write it", () => {
  const text = whole("每页给多少条？", C, "zh");
  expect(text).toBe("每页给多少条？\n100 条要 3 秒，50 条 1 秒\nA. 50 条（建议）\nB. 100 条\n不答的话：先停着");
  expect(message([{ n: 1, text }], "zh")).toContain("回「A」这样就行");
  expect(message([{ n: 1, text }, { n: 2, text }], "zh")).toMatch(/^有 2 件事要你定：\n\n1\. 每页[\s\S]*\n\n2\. 每页/);
  // One of them was settled meanwhile: the number stays.
  expect(message([{ n: 2, text }], "en")).toContain("\n\n2. ");
});

test("an answer to one question", () => {
  const r = (x: string) => read(x, C, 1, 1);
  for (const x of ["A", "a", "A。", "选A", "就A吧", "1A", "Aで", "option A"]) expect([x, r(x)]).toEqual([x, pick(0)]);
  expect(r("B，明天再调一次")).toEqual(pick(1, "\n明天再调一次"));
  for (const x of ["按建议来", "好的", "as advised", "おすすめどおりで", "lo recomendado"]) expect([x, r(x)]).toEqual([x, { kind: "yes" }]);
  for (const x of ["先别做", "不行", "no"]) expect([x, r(x)]).toEqual([x, { kind: "no" }]);
  // Not an option that is there, and not a letter that begins a sentence.
  for (const x of ["C", "A minute, please", "都不合适，给 80 条", "2 天后再说"]) expect([x, r(x)]).toEqual([x, { kind: "words", text: x }]);
});

test("an answer to several: each gets its own part, and what could be about any is unclear", () => {
  const r = (x: string, of = 2) => Array.from({ length: of }, (_, i) => read(x, C, i + 1, of));
  for (const x of ["1A 2B", "1A2B", "1. A\n2. B", "1a，2b", "第1件A，第2件B", "1：A；2：B"]) expect([x, r(x)]).toEqual([x, [pick(0), pick(1)]]);
  expect(r("1A，2 等设计稿吧，我去催一下")).toEqual([pick(0), { kind: "words", text: "等设计稿吧，我去催一下" }]);
  expect(r("2B")).toEqual([undefined, pick(1)]);
  expect(r("1 用 50 条，2 天内给，2 先别做")).toEqual([{ kind: "words", text: "用 50 条，2 天内给" }, { kind: "no" }]);
  expect(r("都按建议来")).toEqual([{ kind: "yes" }, { kind: "yes" }]);
  expect(r("都先别做")).toEqual([{ kind: "no" }, { kind: "no" }]);
  for (const x of ["A", "第一个用旧的", "3A", "周四给我看看"]) expect([x, r(x)]).toEqual([x, ["unclear", "unclear"]]);
});
