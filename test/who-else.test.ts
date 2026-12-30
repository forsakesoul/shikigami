// Whoever a reply speaks of and nobody said how: a name, never "TA". All names are invented.
import { afterEach, expect, test } from "bun:test";
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { passesChatCheck, slopHits } from "../src/chat-check.ts";
import { wakeMessages } from "../src/i18n-wake.ts";
import { larkMessages } from "../src/platforms/lark/i18n.ts";
import { partyMessages } from "../src/platforms/lark/party/i18n.ts";
import { draftStyle, replyStyle, whoElse } from "../src/reply-style.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

test("every prompt that drafts says how to speak of somebody else, in each language", () => {
  const each = { en: "x", zh: "x", ja: "x", es: "x" };
  for (const l of ["zh", "en", "ja", "es"] as const)
    for (const text of [larkMessages(l).replyStyle!, wakeMessages(l, { id: "slack", name: each, install: each, login: each, idHint: each, passThrough: "", cli: "x" }).replyStyle!]) expect(text).toContain(l === "zh" ? whoElse.zh : whoElse.en);
  expect(["zh", "en", "ja", "es"].map((l) => partyMessages(l as "zh").partySilent.includes(l === "zh" ? whoElse.zh : whoElse.group))).toEqual([true, true, true, true]);
  expect([replyStyle.zh, replyStyle.en, draftStyle.rules].map((x) => x.includes(whoElse.zh) || x.includes(whoElse.en))).toEqual([true, true, true]);
});

test.skipIf(process.platform === "win32")("a Chinese reply with TA or both words is stopped, one with a name or a term is not", () => {
  const dir = tempDir("who-else-"), bin = join(dir, "stop-slop");
  writeFileSync(bin, '#!/bin/sh\ncat >/dev/null\necho \'{"meta":{"mode":"chat"},"items":[{"id":"IM3","level":"B","name":"n","advice":"a","flagged":false}]}\'\n'); chmodSync(bin, 0o755);
  const env = { ...process.env, HOME: dir, OCS_STOP_SLOP: bin }, zh = { locale: () => "zh" as const };
  for (const text of ["这个要问顾言，TA 下午在", "等TA回来再说", "我问下Ta吧", "让他/她先看", "你找她／他确认", "他（她）说行"]) {
    expect([text, slopHits(text, env, [], undefined, zh)?.length]).toEqual([text, 1]);
    expect(passesChatCheck(text, [], env, zh)).toBeFalse();
  }
  for (const text of ["这个要问顾言，下午在", "她下午在", "DATA 表已经改了", "用 TA-Lib 算的", "看 https://example.com/TA/1 这个", "页面上写的是「TA 的主页」", "`TA` 这个字段删了"]) expect([text, slopHits(text, env, [], undefined, zh)]).toEqual([text, []]);
  const notes: string[] = [];
  slopHits("等 TA 回来", env, [], { notes, adviceOnly: true });
  expect(notes.join()).toContain("TA");
});

test("nothing that the user reads in Chinese says TA for somebody", () => {
  const root = join(import.meta.dir, ".."), may = ["src/chat-check.ts", "src/reply-style.ts", "src/platforms/lark/own-leave.ts"]; // the check itself, what a model is told, and one that another change has in hand
  const files = ["src/**/*.ts", "app/words/*.go", "docs/*.zh-CN.md", "README.zh-CN.md", "site/words.ts"].flatMap((g) => [...new Bun.Glob(g).scanSync(root)]).map((f) => f.replaceAll("\\", "/")).filter((f) => !may.includes(f));
  expect(files.length).toBeGreaterThan(100);
  const near = /(?:\p{Script=Han}|[，。：、（「])\s?T[Aa](?![A-Za-z])|(?<![A-Za-z])T[Aa]\s?(?:\p{Script=Han}|[，。：、（「])/u;
  expect(files.flatMap((f) => readFileSync(join(root, f), "utf8").split("\n").flatMap((l, i) => (near.test(l) ? [f + ":" + (i + 1)] : [])))).toEqual([]);
});
