import { expect, test } from "bun:test";
import { holds, stalls } from "../src/platforms/lark/holding.ts";

test("a word that somebody will get back is told from an answer", () => {
  for (const x of ["我确认下，晚点回你","我确认一下再回你","好的，我看下","稍等","我先看看","我问下，晚点告诉你","等一下，我查下","收到","收到，我看下","我晚点回你","我想想","在开会，晚点说","Let me check and get back to you","I'll check and get back to you later.","OK, will check","one moment","Got it, I'll take a look","確認して、また連絡します","確認します","少々お待ちください","後ほど連絡します","Lo reviso y te digo luego","Déjame revisarlo y te aviso","un momento"]) expect([x, holds(x)]).toEqual([x, true]);
  for (const x of ["可以","好的","行","可以，我看下","好的，收到","OK, got it","不行","50 条","先别上，我看下日志","我看下，应该可以","没问题，晚点说","你看下","等周五再说","yes","go ahead","I'll check, but go ahead","Sure","No, wait","了解です","sí","vale","谢谢","我确认下，是不是昨天改的？","ok thanks",""]) expect([x, holds(x)]).toEqual([x, false]);
});

test("only a line with nothing in it is held back", () => {
  for (const x of ["我看下", "好的，我确认下，晚点回你", "Let me check and get back to you", "OK, will check", "One sec, checking", "I'm looking into it.", "確認します", "lo reviso y te digo luego"]) expect([x, stalls(x)]).toEqual([x, true]);
  for (const x of ["收到", "Got it, thanks", "好的", "我看下，应该是缓存没刷新", "It is at 20%. I'll check the rest"]) expect([x, stalls(x)]).toEqual([x, false]);
});
