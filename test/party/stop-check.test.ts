// #612: telling somebody to stop something needs --checked, reporting that it was stopped does not, and the refusal says that the words are fine.
import { expect, test } from "bun:test";
import { partyMessages } from "../../src/platforms/lark/party/i18n.ts";
import { haltHits } from "../../src/platforms/lark/request.ts";

test("a report of what was stopped or deleted passes", () => {
  for (const s of ["把老服务关闭了，大家可以重试", "你那台的端口断开了", "都清掉了", "可以重试了，把老规则清空了", "刚把任务停了，你看下还报错吗", "我帮你把它停了", "你申请的密钥停用了", "请知悉，旧服务都关闭了", "The old server is shut down, you can retry now"]) expect([s, haltHits(s)]).toEqual([s, []]);
});

test("having it done is still an order, also when it is worded as done", () => {
  for (const s of ["直接删掉就行", "把服务关了吧", "可以把它关闭了", "请把老服务关闭了", "麻烦把它停了", "尽快把它清空", "请先把它断开了再试", "please shut down the old server"]) expect([s, haltHits(s).length]).toEqual([s, 1]);
});

test("the refusal asks for the flag and not for other words", () => {
  for (const [lang, words] of [["en", "do not rewrite it"], ["zh", "不用改写"]] as const) {
    const said = partyMessages(lang).partyHalt("· x");
    expect(said).toContain(words);
    expect(said).toContain("--checked '");
  }
});
