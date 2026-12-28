// What colleagues asked for on 2026-12-28: the quoted text in a wake, silence for "got it", @all, one version notice a day.
import { expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isAck } from "../../src/platforms/lark/party/acks.ts";
import { joinParty, party, pollParty, setAcks, skipsAck, toAll } from "../../src/platforms/lark/party/party.ts";
import { partyNoteText } from "../../src/platforms/lark/party/cli.ts";
import { LARK_CHAT, type LarkMessage } from "../../src/platforms/lark/chat.ts";
import { originOf, pollOnce, readState, registerWatch } from "../../src/wake.ts";
import { maybeNotice } from "../../src/upgrade.ts";
import { autoCleanupTempDirs, tempDir } from "../tmp";

const CHAT = "oc_feedback1", ME = "ou_me", KARL = "ou_karl", T0 = Date.parse("2026-12-28T10:00:00+08:00");
const stamp = (at: number) => { const d = new Date(at), two = (n: number) => String(n).padStart(2, "0"); return d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate()) + " " + two(d.getHours()) + ":" + two(d.getMinutes()) + ":" + two(d.getSeconds()); };
const said = (n: number, content: string, extra: Record<string, unknown> = {}): LarkMessage => ({ message_id: "om_said" + n, chat_id: CHAT, message_position: String(n), create_time: stamp(T0 + n * 1000), msg_type: "text", content, sender: { id: KARL, name: "Karl", sender_type: "user", tenant_key: "t1" }, ...extra } as LarkMessage);
const OLD = { ...said(0, "Can the login fix go out today?"), message_id: "om_old", sender: { id: ME, name: "leo", sender_type: "user" } } as LarkMessage;

function group() {
  const env = { HOME: tempDir("feedback-"), OCS_HOME: tempDir("feedback-ocs-"), OCS_STOP_SLOP: "off" }, chat: LarkMessage[] = [], woken: string[] = [];
  let clock = T0;
  joinParty({ chat: CHAT, owner: "claude-1", cursor: 0, tenant: "t1", keep: true, mentionOnly: true }, env, T0);
  const run = async (args: readonly string[]) => ({ code: 0, stderr: "", stdout: JSON.stringify({ ok: true, data: args[1] === "+messages-mget" ? { messages: [OLD] } : args[1] === "reactions" ? { items: [] } : { messages: chat } }) });
  return { env, chat, woken, round: async (ms = 1000) => { clock += ms; return pollParty({ env, run, now: () => clock, log: () => {}, text: partyNoteText("en"), selfUser: ME, deliver: async (_o, t) => { woken.push(t); return 0; } }); } };
}

test("a wake shows what the reply quotes, one or several at once", async () => {
  const one = group();
  one.chat.push(said(1, "yes, after lunch", { reply_to: "om_old" }));
  await one.round();
  expect(one.woken).toHaveLength(1);
  expect(one.woken[0]).toContain("> [in reply to leo: Can the login fix go out today?]\n> yes, after lunch");
  const two = group();
  two.chat.push(said(1, "yes, after lunch", { reply_to: "om_old" }), said(2, "@leo and the docs?", { mentions: [{ id: ME, name: "leo" }] }));
  await two.round();
  expect(two.woken).toHaveLength(1);
  expect(two.woken[0]!.match(/in reply to/g)).toHaveLength(1);
  expect(Buffer.byteLength(originOf({ content: "很长".repeat(2000), sender: { name: "leo" } }))).toBeLessThan(500);
  expect(originOf({ content: "gone", deleted: true })).toBe("");
});

test("a watch shows it too", async () => {
  const env = { HOME: tempDir("feedback-w-"), OCS_HOME: tempDir("feedback-w-ocs-") }, woken: string[] = [];
  registerWatch({ id: "om_old", chat: CHAT, as: "user", owner: "claude-1", ttlMs: 3_600_000, chatWide: false }, env, T0, LARK_CHAT);
  const source = { lookup: async () => ({ ok: true, value: [OLD] }), chatMode: async () => ({ ok: true, value: "group" }), listThread: async () => ({ ok: true, value: [] }),
    listChat: async () => ({ ok: true, value: { messages: [said(1, "yes", { reply_to: "om_old" })], hasMore: false } }) } as never;
  await pollOnce({ env, run: async () => ({ code: 0, stdout: "", stderr: "" }), platform: LARK_CHAT, source, now: () => T0 + 5000, log: () => {}, selfIds: { user: ME },
    text: { replied: () => "R", replyHint: "", quoted: "Q", onlyLark: "", stop: () => "", ended: "" }, deliver: async (_o, t) => { woken.push(t); return 0; } });
  expect(woken[0]).toContain("> [in reply to leo: Can the login fix go out today?]\n> yes");
});

test("only what says nothing else is a mere acknowledgement", () => {
  for (const x of ["收到", "收到！", "好的，收到", "@leo 收到 我查下", "我看下", "我先排查一下哈", "谢谢[赞]", "明白了", "got it", "Thanks!", "I'll check", "了解しました", "recibido"]) expect([x, isAck(x)]).toEqual([x, true]);
  for (const x of ["", "好的", "OK", "行", "确认", "可以", "稍等", "等一下", "看下日志", "你查下", "收到，但是接口还报错", "我查下，是不是昨天改的？", "收到了吗", "没收到", "thanks, but it fails"]) expect([x, isAck(x)]).toEqual([x, false]);
});

test("party acks: skipped per chat, everything else still wakes, and wake brings them back", async () => {
  const g = group();
  setAcks(CHAT, true, g.env);
  g.chat.push(said(1, "收到", { reply_to: "om_old" }), said(2, "@leo 我查下", { mentions: [{ id: ME, name: "leo" }] }));
  await g.round();
  expect(g.woken).toHaveLength(0);
  expect(skipsAck(readState(g.env), CHAT, said(3, "收到"))).toBe(true);
  expect(skipsAck(readState(g.env), "oc_other", said(3, "收到"))).toBe(false);
  g.chat.push(said(3, "查到了，是缓存", { reply_to: "om_old" }));
  await g.round();
  expect(g.woken).toHaveLength(1);
  setAcks(CHAT, false, g.env);
  g.chat.push(said(4, "收到", { reply_to: "om_old" }));
  await g.round();
  expect(g.woken).toHaveLength(2);
});

test("@all wakes, says that it went to everybody, and nobody is reminded to answer it", async () => {
  // As lark-cli prints them: not among the mentions.
  for (const content of ["@_all please update", '<at user_id="all"></at> please update']) expect(toAll(said(1, content))).toBe(true);
  expect(toAll(said(1, "mail me@_all.example, or @_allen"))).toBe(false);
  const g = group();
  g.chat.push(said(1, "@_all which version do you run?"));
  await g.round();
  expect(g.woken).toHaveLength(1);
  expect(g.woken[0]).toContain("went to everybody");
  expect(party(readState(g.env)).unanswered?.[CHAT]).toBeUndefined();
  await g.round(90_000);
  expect(g.woken).toHaveLength(1);
});

test("the version notice comes once a day, and again for a newer version", () => {
  const dir = tempDir("feedback-n-"), env = { XDG_CACHE_HOME: dir }, at = join(dir, "shikigami", "update-check.json"), out: string[] = [], real = process.stderr.write;
  mkdirSync(join(dir, "shikigami"), { recursive: true });
  writeFileSync(at, JSON.stringify({ checked_at: T0 / 1000, latest: "0.46.0" }));
  process.stderr.write = ((s: string) => { out.push(s); return true; }) as never;
  try {
    const run = (ms: number) => maybeNotice("0.35.0", "status", ["true"], env, T0 + ms);
    run(0); run(1000); run(3_600_000);
    expect(out).toHaveLength(1);
    writeFileSync(at, JSON.stringify({ ...JSON.parse(readFileSync(at, "utf8")), latest: "0.47.0" }));
    run(3_601_000); run(3_602_000);
    expect(out).toHaveLength(2);
    run(3_601_000 + 86_400_000);
    expect(out).toHaveLength(3);
  } finally { process.stderr.write = real; }
});
