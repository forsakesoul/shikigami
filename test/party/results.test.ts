// Replies that only report a result, collected for some minutes where the user wants it (#191).
import { expect, test } from "bun:test";
import { memberLine, partyCommand, partyNoteText } from "../../src/platforms/lark/party/cli.ts";
import { partyMessages } from "../../src/platforms/lark/party/i18n.ts";
import { joinParty, leaveParty, party, pollParty, setHold } from "../../src/platforms/lark/party/party.ts";
import { isResult } from "../../src/platforms/lark/party/results.ts";
import type { LarkMessage } from "../../src/platforms/lark/chat.ts";
import { readState, updateState } from "../../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "../tmp";

autoCleanupTempDirs();
const CHAT = "oc_results1", ME = "ou_me", OWEN = "ou_owen", UMA = "ou_uma", T0 = Date.parse("2026-12-28T10:00:00+08:00"), MIN = 60_000;
const stamp = (at: number) => { const d = new Date(at), two = (n: number) => String(n).padStart(2, "0"); return d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate()) + " " + two(d.getHours()) + ":" + two(d.getMinutes()) + ":" + two(d.getSeconds()); };

function group(hold: number | null = 5, asked = "麻烦把登录页的样式改一下") {
  const env = { HOME: tempDir("results-"), OCS_HOME: tempDir("results-ocs-"), OCS_STOP_SLOP: "off" }, chat: LarkMessage[] = [], woken: { text: string; later?: boolean }[] = [];
  let clock = T0, n = 0, code = 0;
  joinParty({ chat: CHAT, owner: "claude-1", cursor: 0, tenant: "t1", keep: true, mentionOnly: true }, env, T0);
  if (hold !== null) expect(setHold(CHAT, hold, env, T0)).toBe(true);
  const run = async (args: readonly string[]) => ({ code: 0, stderr: "", stdout: JSON.stringify({ ok: true, data: args[1] === "reactions" ? { items: [] } : { messages: args[1] === "+messages-mget" ? [] : chat } }) });
  const add = (content: string, extra: Record<string, unknown> = {}) => { n++; chat.push({ message_id: "om_r" + n, chat_id: CHAT, message_position: String(n), create_time: stamp(clock), msg_type: "text", content, sender: { id: OWEN, name: "Owen", sender_type: "user", tenant_key: "t1" }, reply_to: "om_r1", ...extra } as LarkMessage); return "om_r" + n; };
  add(asked, { sender: { id: ME, name: "leo", sender_type: "user" }, reply_to: undefined });
  return { env, chat, woken, add, fail: (x: number) => { code = x; }, state: () => party(readState(env)),
    // Every round reads the state from its file, as after a restart.
    round: async (ms = 1000) => { clock += ms; return pollParty({ env, run, now: () => clock, log: () => {}, text: partyNoteText("en"), selfUser: ME, deliver: async (_o, text, later) => { if (code === 0) woken.push({ text, later }); return code; } }); } };
}

test("only what says nothing but that it is done or works is a result", () => {
  for (const x of ["改好了", "已修复", "@leo 改好了，已经发布了", "好的，部署完了", "登录页样式改好了，测试通过", "修复上线了，验证没问题", "合并了 https://example.com/pr/12", "已更新，版本 v1.2.3", "恢复正常了", "搞定了[赞]", "Fixed!", "deployed, tests pass", "Done. It works now", "修正しました", "デプロイ完了しました", "hecho, ya funciona"]) expect([x, isResult(x)]).toEqual([x, true]);
  for (const x of ["", "收到", "OK", "没问题", "可以", "看了没问题", "同意了", "确认了", "通过", "改好了吗", "改好了，你看下", "改好了，但是测试环境没更新", "还没改好", "马上改好", "快改好了", "改好了一半", "应该修复了", "发布失败了", "改好了，接口报错", "回滚了", "误删了", "改好了，密码换成了 abc", "改好了，可以验收了", "改好了，麻烦合一下", "文件发你了", "改好了 [Image: img_1]", "明天发布", "not fixed", "it should be fixed", "Fixed, but the build is slow", "ready to be merged", "done?", "please get it merged", "you can try it, deployed", "まだ修正していません", "casi terminado", "改好了" + "，改好了".repeat(60)]) expect([x, isResult(x)]).toEqual([x, false]);
});

test("off unless it is set: a result wakes at once", async () => {
  const g = group(null);
  await g.round();
  g.add("改好了");
  await g.round();
  expect(g.woken).toHaveLength(1);
});

test("results wait for each other and go out as one wake, no later than the first is due, without a reminder", async () => {
  const g = group();
  await g.round();
  const a = g.add("改好了");
  await g.round();
  const b = g.add("已发布", { sender: { id: UMA, name: "Uma", sender_type: "user", tenant_key: "t1" } });
  await g.round(4 * MIN);
  expect(g.woken).toHaveLength(0);
  await g.round(MIN);
  expect(g.woken).toHaveLength(1);
  for (const x of [a, b, "改好了", "已发布"]) expect(g.woken[0]!.text).toContain(x);
  expect(g.woken[0]!.text).not.toContain("none of them put to you");
  expect(g.woken[0]!.later).toBe(true);
  expect(g.state().unanswered?.[CHAT]).toBeUndefined();
  await g.round(2 * MIN);
  expect(g.woken).toHaveLength(1);
});

test("a question, a request, trouble or anything unclear goes out at once and takes along what waits", async () => {
  for (const x of ["这个字段是干嘛的？", "麻烦把权限也开一下", "接口报错了", "颜色换成了蓝色"]) {
    const g = group();
    await g.round();
    g.add("改好了");
    await g.round();
    expect(g.woken).toHaveLength(0);
    g.add(x);
    await g.round();
    expect(g.woken).toHaveLength(1);
    expect(g.woken[0]!.text).toContain("改好了");
    expect(g.woken[0]!.text).toContain(x);
    expect(g.woken[0]!.later).toBe(false);
    await g.round(6 * MIN); // the reminder to answer it, and nothing twice
    expect(g.woken.filter((w) => w.text.includes("改好了"))).toHaveLength(1);
  }
});

test("the answer to our own question does not wait, nor @all, nor a word the session wakes on", async () => {
  const q = group(5, "登录页改好了吗？");
  await q.round();
  q.add("改好了");
  await q.round();
  expect(q.woken).toHaveLength(1);
  const all = group();
  await all.round();
  all.add("@_all 已发布");
  await all.round();
  expect(all.woken).toHaveLength(1);
  const w = group();
  updateState(w.env, (s) => { party(s).members[0]!.words = ["billing"]; });
  await w.round();
  w.add("billing 已发布");
  await w.round();
  expect(w.woken).toHaveLength(1);
});

test("nothing that waits is lost: a failed wake is tried again, one taken back is left out, switching it off sends them", async () => {
  const g = group();
  await g.round();
  g.add("改好了");
  await g.round();
  g.fail(1);
  await g.round(5 * MIN);
  expect(g.state().later?.[CHAT]?.items).toHaveLength(1);
  g.fail(0);
  await g.round();
  expect(g.woken).toHaveLength(1);
  g.add("已发布");
  await g.round();
  setHold(CHAT, null, g.env, T0);
  await g.round();
  expect(g.woken).toHaveLength(2);
  setHold(CHAT, 5, g.env, T0);
  g.add("已合并");
  await g.round();
  g.chat.at(-1)!.deleted = true;
  await g.round(6 * MIN);
  expect(g.woken).toHaveLength(2);
});

test("party results: set, shown, bounded, for a joined group only, and gone with the group", async () => {
  const g = group(null), out: string[] = [], log = console.log, error = console.error;
  const go = (...rest: string[]) => partyCommand(["results", ...rest], { flags: new Map() } as never, "en", g.env, {} as never);
  console.log = console.error = (x: string) => { out.push(x); };
  try {
    await go(CHAT, "10");
    expect(g.state().holds?.[CHAT]).toBe(10);
    expect(memberLine(g.state().members[0]!, 0, partyMessages("en"), 0, false, readState(g.env))).toContain("results collected for 10 min");
    for (const bad of ["0", "16", "2.5", "x"]) expect(go(CHAT, bad)).rejects.toThrow();
    await go(CHAT, "now");
    expect(g.state().holds?.[CHAT]).toBeUndefined();
    await go("oc_other1", "5");
    expect(out.at(-1)).toContain("oc_other1");
  } finally { console.log = log; console.error = error; process.exitCode = 0; }
  setHold(CHAT, 5, g.env);
  leaveParty(CHAT, g.env);
  expect(g.state().holds?.[CHAT]).toBeUndefined();
});
