// What got in the way of people who use the group party every day (#142–#148).
import { expect, test } from "bun:test";
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { larkMessages } from "../../src/platforms/lark/i18n.ts";
import type { LarkMessage, LarkRun } from "../../src/platforms/lark/chat.ts";
import { partyCommand, partyNoteText } from "../../src/platforms/lark/party/cli.ts";
import { endSend, joinParty, meantBy, noteReaction, party, pollParty, withMentions, wordsIn } from "../../src/platforms/lark/party/party.ts";
import { shapeOf } from "../../src/platforms/lark/party/shape.ts";
import { control, enqueue, markHuman, publish, reserveReply } from "../../src/platforms/lark/routing.ts";
import { pollOnce, readState, registerWatch, updateState } from "../../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "../tmp";
autoCleanupTempDirs();

const ME = "ou_leo000001", OWEN = "ou_owen00001", AMY = "ou_amy000001", CHAT = "oc_group00001", OWNER = "claude-aaaa0001", T0 = 1_000_000_000_000;
const said = (n: number, content: string, over: object = {}) => ({ message_id: "om_msg" + n, chat_id: CHAT, content, message_position: String(n), msg_type: "text",
  sender: { id: OWEN, name: "owen", sender_type: "user" }, ...over }) as unknown as LarkMessage;
const toMe = { mentions: [{ id: ME, name: "leo" }] };

function group(join: object = {}, code = 0) {
  const env = { OCS_HOME: tempDir("daily-") }, chat: LarkMessage[] = [], woken: string[] = [];
  let clock = T0;
  const run: LarkRun = async (args) => ({ code: 0, stdout: JSON.stringify({ ok: true, data: args[1] === "reactions" ? { items: [] } : { messages: chat } }), stderr: "" });
  joinParty({ chat: CHAT, owner: OWNER, cursor: 0, tenant: null, ...join }, env, clock);
  return { env, chat, woken, round: async (ms = 0) => { clock += ms; return pollParty({ env, run, now: () => clock, log: () => {}, text: partyNoteText("en"), selfUser: ME, settleMs: 8_000, digestMs: 180_000, deliver: async (_o, text) => { woken.push(text); return code; } }); }, at: () => clock };
}

test("#142: an answer in the topic, on another message of the wake, or still on its way brings no reminder", async () => {
  const topic = group({}, 3);
  topic.chat.push(said(1, "@leo look", toMe));
  await topic.round();
  (topic.chat[0] as { thread_replies?: unknown }).thread_replies = [{ message_id: "om_under1", sender: { id: ME } }];
  await topic.round(61_000);
  expect(topic.woken).toHaveLength(1);

  const other = group({}, 3);
  other.chat.push(said(1, "@leo look", toMe), said(2, "@leo and this", toMe));
  await other.round();
  noteReaction(CHAT, "om_msg1", "OK", other.env, other.at());
  await other.round(61_000);
  expect(other.woken).toHaveLength(1);

  const sending = group({}, 3);
  sending.chat.push(said(1, "@leo look", toMe));
  await sending.round();
  updateState(sending.env, (s) => { party(s).pending[CHAT] = sending.at() + 60_000; });
  await sending.round(61_000);
  expect(sending.woken).toHaveLength(1);
  endSend(CHAT, { id: "om_mine1" }, sending.env); // the list was read before it arrived
  await sending.round(1_000);
  expect(sending.woken).toHaveLength(1);
});

test("#144: chosen words wake without an @, at once, and say why; the rest stays quiet", async () => {
  const g = group({ mentionOnly: true, words: ["shop-api", "3f2a9c1", "收银台"] });
  g.chat.push(said(1, "lunch?"), said(2, "my-shop-apis are down"));
  await g.round();
  await g.round(30_000);
  expect(g.woken).toHaveLength(0);
  g.chat.push(said(3, "3F2A9C1 can go out"));
  await g.round();
  await g.round(9_000);
  expect(g.woken).toHaveLength(1);
  expect(g.woken[0]).toContain("words you follow (3f2a9c1)");
  g.chat.push(said(4, "收银台的改动可以发了"));
  await g.round(1_000);
  await g.round(9_000);
  expect(g.woken).toHaveLength(2);
  const m = party(readState(g.env)).members[0]!;
  expect(wordsIn(said(5, "see shop-api."), m)).toEqual(["shop-api"]);
  expect(wordsIn(said(6, "shop-api2, then shop-api"), m)).toEqual(["shop-api"]);
});

function terminal(members: { id: string; name: string }[]) {
  const dir = tempDir("daily-send-"), log = join(dir, "calls"), cli = join(dir, "lark-cli");
  writeFileSync(log, "");
  const people = JSON.stringify({ ok: true, data: { items: members.map((m) => ({ member_id: m.id, name: m.name, tenant_key: "t1" })), users: members.map((m) => ({ open_id: m.id, member_id: m.id, name: m.name })), messages: [] } });
  writeFileSync(cli, ["#!/bin/sh", "echo \"$*\" >> '" + log + "'", 'case "$2" in', "  +messages-send|+messages-reply) echo '{\"ok\":true,\"data\":{\"message_id\":\"om_new\"}}' ;;", "  *) echo '" + people + "' ;;", "esac"].join("\n") + "\n");
  chmodSync(cli, 0o755);
  const env = { HOME: dir, OCS_HOME: join(dir, "home"), OCS_LARK_CLI: cli, PATH: "/usr/bin:/bin" };
  joinParty({ chat: CHAT, owner: OWNER, cursor: 0, tenant: null, keep: true }, env);
  const plan = { owner: ME, epoch: "a", allSince: 1, targets: {}, excluded: [] as string[] };
  publish(env, plan);
  const core = { resolveOwner: () => OWNER, selfUser: async () => ME, reportPoller: async () => {}, autostartPlan: () => null };
  return { env, plan, send: (text: string, flags: Record<string, string | true> = {}) => partyCommand(["send", CHAT, text], { positional: [], flags: new Map(Object.entries(flags)) }, "en", env, core),
    sent: () => readFileSync(log, "utf8").split("\n").filter((l) => /\+messages-(?:send|reply)/.test(l)) };
}

test("#143: a name that is nobody's is held against the message, with the members it may mean", async () => {
  const users = [{ id: OWEN, name: "Owen Wang" }, { id: AMY, name: "陈小美(Amy)" }];
  expect(meantBy("Owen", users)).toEqual(["Owen Wang"]);
  expect(meantBy("amy", users)).toEqual(["陈小美(Amy)"]);
  expect(meantBy("陈小美你看下", users)).toEqual(["陈小美(Amy)"]);
  expect(meantBy("Bob", users)).toEqual([]);
  expect(withMentions("npm i @types/node", users)).toMatchObject({ ok: true, unknown: [] });
  const t = terminal(users), before = process.exitCode, errors: string[] = [], error = console.error;
  console.error = (...x: unknown[]) => { errors.push(x.join(" ")); };
  try { await t.send("@Owen the build is green"); } finally { console.error = error; }
  expect(process.exitCode).toBe(4);
  process.exitCode = before ?? 0;
  expect(errors.join("\n")).toContain("nobody in this group is called @Owen");
  expect(t.sent()).toEqual([]);
});

test("#147: what the user told the session to send goes out with --now; a pause still holds", async () => {
  const t = terminal([]);
  updateState(t.env, (s) => markHuman(s, CHAT, ME, "om_user", "hi", Date.now()));
  await expect(t.send("the token is in auth.ts")).rejects.toThrow("--now");
  await t.send("the token is in auth.ts", { now: true });
  expect(readState(t.env).senders!.om_new).toMatchObject({ owner: OWNER, chat: CHAT }); // whose it is, for a quote of it
  await t.send("the key is in vault.ts", { now: true, "reply-to": "om_question1" });
  expect(t.sent()).toHaveLength(2);
  publish(t.env, { ...t.plan, epoch: "b", excluded: [CHAT] });
  await expect(t.send("one more line", { now: true })).rejects.toThrow("the user paused this group");
});

test("#146: what on-call took and the user answered themselves can still be replied to; what on-call answered cannot", () => {
  for (const answered of [false, true]) {
    const env = { OCS_HOME: tempDir("daily-claim-") }, now = Date.now(), m = { owner: OWNER, chat: CHAT };
    publish(env, { owner: ME, epoch: "a", allSince: 1, targets: {}, excluded: [] } as never);
    updateState(env, (s) => {
      control(s)!.health[CHAT] = { owner: OWNER, misses: 2, state: "offline", at: now };
      expect(enqueue(s, m, ME, ["om_two1"], now)).toBeTrue();
      if (answered) control(s)!.out[CHAT] = { hash: "x", at: now + 1, id: "om_oncall1" };
      markHuman(s, CHAT, ME, "om_user", "yes", now + 2);
    });
    expect(control(readState(env))!.jobs[CHAT]).toBeUndefined();
    expect(reserveReply(env, CHAT, ME, "om_two1", OWNER, true)).toBe(!answered);
  }
});

test("#148: messages that put different links first do not open the same way", () => {
  const shape = (id: string, content: string) => shapeOf({ message_id: id, content, msg_type: "text" } as LarkMessage)?.open;
  expect(shape("om_a", "https://github.com/a/b/pull/1\n登录那块昨天已经合进去了，你那边可以拉一下看看效果")).toBe("登录那块");
  expect(shape("om_b", "https://docs.example.com/x?y=1#z 接口说明都补上了，字段也写全了，前端照着接就行")).toBe("接口说明");
});

test("#145: a watch in a group also hears an answer under the question, and a quote by the person who was asked", async () => {
  const env = { OCS_HOME: tempDir("daily-watch-") }, woken: string[] = [], chat: LarkMessage[] = [], topic: LarkMessage[] = [];
  const ORIGIN = said(5, "@owen which one is it?", { sender: { id: ME }, reply_to: "om_msg1", mentions: [{ id: OWEN }] }), PARENT = said(1, "it fails", { sender: { id: AMY }, thread_id: "omt_topic0001" });
  const run: LarkRun = async (args) => {
    const ids = args[args.indexOf("--message-ids") + 1]!.split(",");
    const data = args[1] === "chats" ? { chat_mode: "group" } : args[1] === "+messages-mget" ? { messages: [ORIGIN, PARENT].filter((m) => ids.includes(m.message_id!)) } : { messages: args[1] === "+threads-messages-list" ? topic : chat };
    return { code: 0, stdout: JSON.stringify({ ok: true, data }), stderr: "" };
  };
  registerWatch({ id: "om_msg5", chat: CHAT, as: "user", owner: OWNER, ttlMs: 3_600_000, chatWide: false }, env, T0);
  const round = () => pollOnce({ env, run, now: () => T0 + 1000, log: () => {}, text: larkMessages("en"), selfIds: { user: ME }, deliver: async (_o: string, text: string) => { woken.push(text); return 0; } } as never);
  topic.push(said(0, "old talk", { message_id: "om_old1", thread_message_position: "1", time: T0 - 3_600_000 }));
  await round();
  await round();
  expect(woken).toHaveLength(0);
  const from = (id: string) => ({ sender: { id, name: "x", sender_type: "user" } });
  chat.push(said(6, "the second one", { reply_to: "om_msg1" }), said(7, "this one", { reply_to: "om_msg3" }), said(8, "agreed", { reply_to: "om_msg3", ...from("ou_bob000001") }), said(9, "good morning"));
  topic.push(said(0, "fixed since", { message_id: "om_under1", thread_message_position: "2", time: T0 + 500, ...from(AMY) }));
  await round();
  expect(woken).toHaveLength(3);
  expect(woken.join("\n")).not.toContain("agreed");
  expect(woken.join("\n")).not.toContain("good morning");
  await round();
  expect(woken).toHaveLength(3);
});
