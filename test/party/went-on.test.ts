// #375: whoever a session just asked something in a group mostly goes on without a quote or an @.
import { expect, test } from "bun:test";
import type { LarkMessage, LarkRun } from "../../src/platforms/lark/chat.ts";
import { partyNoteText } from "../../src/platforms/lark/party/cli.ts";
import { endSend, joinParty, party, pollParty, type JoinInput } from "../../src/platforms/lark/party/party.ts";
import { readState } from "../../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "../tmp";
autoCleanupTempDirs();

const ME = "ou_leo000001", OWEN = "ou_owen00001", AMY = "ou_amy000001", CHAT = "oc_group00001", OWNER = "claude-aaaa0001", T0 = 1_800_000_000_000;
const local = (t: number) => { const d = new Date(t), two = (n: number) => String(n).padStart(2, "0"); return d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate()) + " " + two(d.getHours()) + ":" + two(d.getMinutes()); };
const at = (id: string) => ({ mentions: [{ id, name: id.slice(3, 7) }] });

function group(over: Partial<JoinInput> = {}) {
  const env = { OCS_HOME: tempDir("went-on-") }, chat: LarkMessage[] = [], woken: { to: string; note: string }[] = [];
  let clock = T0;
  const run: LarkRun = async () => ({ code: 0, stdout: JSON.stringify({ ok: true, data: { messages: chat } }), stderr: "" });
  joinParty({ chat: CHAT, owner: OWNER, cursor: 0, tenant: null, keep: true, mentionOnly: true, title: "联调群", ...over }, env, T0);
  const say = (from: string, content: string, more: object = {}) => {
    const n = chat.length + 1, id = "om_n" + String(n).padStart(6, "0");
    chat.push({ message_id: id, chat_id: CHAT, msg_type: "text", content, message_position: String(n), create_time: local(clock), sender: { id: from, name: from.slice(3, 7), sender_type: "user" }, ...more } as unknown as LarkMessage);
    return id;
  };
  const poll = async (ms = 0) => { clock += ms; await pollParty({ env, run, now: () => clock, log: () => {}, text: partyNoteText("en"), selfUser: ME, deliver: async (to, note) => { woken.push({ to, note }); return 0; }, toSender: async (m, claim) => { woken.push({ to: claim.owner, note: String(m.content) }); return "done"; } }); return woken.length; };
  return { env, say, poll, woken, send: (content: string, more: object = {}, by = OWNER) => { const id = say(ME, content, more); endSend(CHAT, { id }, env, clock, by); return id; }, tick: (ms: number) => { clock += ms; } };
}

test("the one who was just asked goes on without a quote: that wakes, and says that it may be for others", async () => {
  const g = group();
  g.say(OWEN, "早");
  expect(await g.poll()).toBe(0);
  g.send("@owen 麻烦把测试环境的开关打开", at(OWEN));
  expect(await g.poll(5_000)).toBe(0);
  g.tick(2 * 60_000);
  g.say(OWEN, "是哪个开关");
  expect(await g.poll()).toBe(1);
  expect(g.woken[0]).toMatchObject({ to: OWNER, note: expect.stringMatching(/owen.* goes on in Lark group[^]*may not be meant for you[^]*是哪个开关/) });
  expect(await g.poll(5_000)).toBe(1); // once
  // It is no question to the user in particular, so nobody is reminded of it.
  expect(party(readState(g.env)).unanswered?.[CHAT]).toBeUndefined();
  g.send("登录那个", { reply_to: "om_n000003" }); // a quote is an answer to them as well
  g.say(OWEN, "打开了，再试试");
  expect(await g.poll(60_000)).toBe(2);
});

test("what is not for the session stays quiet", async () => {
  const quiet = async (then: (g: ReturnType<typeof group>) => void, over: Partial<JoinInput> = {}) => { const g = group(over); g.send("@owen 帮忙重启一下", at(OWEN)); g.tick(60_000); then(g); return g.poll(); };
  expect(await quiet((g) => { g.say(AMY, "中午吃什么"); })).toBe(0); // somebody else
  expect(await quiet((g) => { g.say(AMY, "中午吃什么"); g.say(OWEN, "面"); })).toBe(0); // now they talk to each other
  expect(await quiet((g) => { g.say(OWEN, "@amy 你看下", at(AMY)); })).toBe(0);
  expect(await quiet((g) => { g.say(AMY, "周报呢", {}); g.say(OWEN, "晚点", { reply_to: "om_n000002" }); })).toBe(0);
  for (const ok of ["收到", "好的", "ok", "👌"]) expect([ok, await quiet((g) => { g.say(OWEN, ok); })]).toEqual([ok, 0]);
  expect(await quiet((g) => { g.say(OWEN, "[Sticker]", { msg_type: "sticker" }); })).toBe(0);
  expect(await quiet((g) => { g.tick(15 * 60_000); g.say(OWEN, "下午开会吗"); })).toBe(0); // too long ago
  expect(await quiet((g) => { g.say(ME, "我来跟你说"); g.say(OWEN, "行，你说"); })).toBe(0); // the user is talking there
});

test("a short answer to a question counts, and others who were asked too do not end it", async () => {
  const g = group();
  g.send("@owen 现在能重启吗？", at(OWEN));
  g.say(OWEN, "好的");
  expect(await g.poll(60_000)).toBe(1);
  const two = group();
  two.send("@owen @amy 看下这个报错", { mentions: [{ id: OWEN, name: "owen" }, { id: AMY, name: "amy" }] });
  two.say(AMY, "收到");
  two.say(OWEN, "日志在哪");
  expect(await two.poll(60_000)).toBe(1);
  expect(two.woken[0]!.note).toContain("日志在哪");
});

test("nobody was addressed: a message of the user's own does not open the group", async () => {
  const g = group();
  g.say(ME, "@owen 晚上一起吃饭？", at(OWEN));
  g.say(OWEN, "可以啊");
  expect(await g.poll(60_000)).toBe(0);
  g.send("部署好了");
  g.say(OWEN, "今天真冷");
  expect(await g.poll(60_000)).toBe(0);
});

test("when another session asked, what follows is that session's", async () => {
  const g = group();
  g.send("@owen 接口字段改了吗", at(OWEN), "claude-bbbb0002");
  g.say(OWEN, "改了，叫 total");
  expect(await g.poll(60_000)).toBe(1);
  expect(g.woken).toEqual([{ to: "claude-bbbb0002", note: "改了，叫 total" }]);
  expect(await g.poll(5_000)).toBe(1);
});
