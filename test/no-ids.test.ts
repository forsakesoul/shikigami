// leo, 2026-12-30: whatever the user reads names chats, people and sessions, and never shows the ids that programs use.
import { expect, test } from "bun:test";
import { forApp, hasId, withoutIds } from "../src/platforms/lark/no-ids.ts";
import { noticeOf, raise, tell, toSelf } from "../src/platforms/lark/notify.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const ME = "ou_me000001", LIN = "ou_lin00001", CHAT = "oc_chat00001", TEAM = "oc_team00001", NONE = "oc_3725abcdef", SESSION = "claude-1a2b3c4d";
function setup() {
  const api = new OncallApi(ME), sent: string[] = [];
  api.identity = () => ME;
  api.get = async (...args: string[]) => { if (args[1] === "+messages-send") sent.push(args[args.indexOf("--text") + 1]!); return { message_id: "om_1" }; };
  const desk = new Desk(api, tempDir("no-ids-"));
  desk.set("plan", { owner: ME, epoch: "one", allSince: 0, excluded: [], targets: { [CHAT]: { scope: "person", name: "林知夏", peer: LIN, chat: CHAT, since: 1 } } });
  desk.set("locale", "zh");
  desk.set("name:" + TEAM, { name: "登录联调" });
  return { desk, sent };
}

test("every way out to the user puts a name in place of an id", async () => {
  const { desk, sent } = setup(), text = "「" + NONE + "」和 " + TEAM + "，" + LIN + " 在 " + CHAT + " 里说了 om_abc12345，" + SESSION + " 在跟";
  const said = "「一个聊天」和 登录联调，林知夏 在 林知夏 里说了 一条消息，一个会话 在跟";
  await toSelf(desk, text);
  expect(sent).toEqual([said]);
  await tell(desk, text, { id: "x", tier: "fyi", title: CHAT, body: text });
  expect(noticeOf(desk, "x")).toMatchObject({ title: "林知夏", text: said, body: said });
  raise(desk, { id: "y", tier: "fault", at: 1, title: NONE, text, open: { chat: NONE } });
  expect(noticeOf(desk, "y")).toMatchObject({ title: "一个聊天", text: said, open: { chat: NONE } });
  desk.set("direct:" + NONE, true);
  expect(withoutIds(desk, NONE)).toBe("一个私聊");
  desk.db.close();
});

test("links, mentions and ordinary words stay as they are", () => {
  const { desk } = setup();
  for (const s of ["https://applink.feishu.cn/client/chat/open?openChatId=" + NONE, '<at user_id="' + LIN + '">林知夏</at> 好', "on_call_rate 和 claude-opus-5-6", "docs/claude-code", "shikigami oncall app"]) expect(withoutIds(desk, s)).toBe(s);
  desk.db.close();
});

test("the app gets names to show and keeps the ids it hands back", () => {
  const { desk } = setup();
  const out = forApp(desk, { chats: [{ id: NONE, name: NONE, session: SESSION }], pass: [{ from: SESSION, to: SESSION }], asks: [{ from: SESSION + " 问你", text: "发到 " + TEAM }], command: "cd /a b && ocs dm " + SESSION, n: 1, none: null }, "zh", () => "登录页");
  expect(out as object).toEqual({ chats: [{ id: NONE, name: "一个聊天", session: SESSION }], pass: [{ from: SESSION, to: SESSION }], asks: [{ from: "登录页 问你", text: "发到 登录联调" }], command: "cd /a b && ocs dm " + SESSION, n: 1, none: null });
  expect(hasId("claude-1a2b3c4d")).toBe(true);
  desk.db.close();
});
