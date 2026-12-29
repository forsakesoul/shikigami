// Without Lark: DingTalk and Slack learn about the people the user names, as WeChat does, and answers know it.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { join } from "node:path";
import { befriend, friends } from "../src/platforms/lark/friends.ts";
import { setApart, apart } from "../src/platforms/lark/people.ts";
import { People, peopleView } from "../src/platforms/lark/people-view.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { DingtalkApi, DingtalkDesk } from "../src/platforms/oncall-dingtalk.ts";
import { SlackApi, SlackDesk } from "../src/platforms/oncall-slack.ts";
import type { TalkDesk } from "../src/platforms/oncall-side.ts";
import { background, dutiesBeside, forget, know } from "../src/platforms/lark/know.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const DAY = 86_400_000, ok = (x: unknown) => ({ code: 0, stdout: JSON.stringify(x), stderr: "" });
/** Ten days of talk, one line of each a day; the read chats end up in asked. */
let main: Desk, side: TalkDesk, asked: string[], prompts: string[], id = "";
const BASE = Date.now();
const lines = () => Array.from({ length: 20 }, (_, i) => ({ at: BASE - Math.floor(i / 2) * DAY - 1000 * (i + 1), mine: i % 2 === 0, text: "Fishing on Sunday? " + i }));
const MAKE = {
  dingtalk: { owner: "corp1:77", peer: "openLin0001", chat: "cidLin0123456789==", make: () => new DingtalkDesk(new DingtalkApi(async (args) => {
    if (args.slice(0, 3).join(" ") === "contact user get-self") return ok({ result: { userId: "77", openDingTalkId: "openMe0001", orgUserName: "Me" } });
    if (args[1] !== "+chat-messages") return ok({});
    asked.push(args[args.indexOf("--group") + 1]!);
    return ok({ messages: lines().map((l, i) => ({ messageId: "msg" + String(i).padStart(6, "0"), conversationId: "cidLin0123456789==", senderId: l.mine ? "openMe0001" : "openLin0001", senderName: l.mine ? "Me" : "Lin", text: l.text, messageType: "text", createTime: l.at })) });
  }, () => ok({ profiles: [{ corpId: "corp1", userId: "77", isCurrent: true }] })), join(tempDir("study-"), "dingtalk")) },
  slack: { owner: "T01:U0ME00001", peer: "U0LIN0001", chat: "D0LIN0001", make: () => new SlackDesk(new SlackApi(async (args) => {
    if (args[0] !== "conversations.history") return ok({ ok: true, user: { id: "U0LIN0001", real_name: "Lin" } });
    asked.push(args.find((a) => a.startsWith("channel="))!.slice(8));
    return ok({ ok: true, has_more: false, messages: lines().map((l, i) => ({ type: "message", ts: (l.at / 1000).toFixed(3) + String(i).padStart(3, "0"), user: l.mine ? "U0ME00001" : "U0LIN0001", text: l.text })) });
  }, () => ({ team: "T01", user: "U0ME00001", print: "p" }) as never), join(tempDir("study-"), "slack")) },
};
beforeEach(() => {
  asked = []; prompts = [];
  main = new Desk(undefined, tempDir("study-main-"));
  main.api.identity = () => { throw Error("Lark was asked"); };
  main.set("locale", "en");
  main.prepare();
  main.agent = (...a: string[]) => {
    if (a[0] === "spawn") { prompts.push(a.at(-1)!); id = a[a.indexOf("--run-id") + 1]!; return { id }; }
    return a[0] === "result" ? { id, state: "ended", code: 0, residual: false, reply: JSON.stringify({ about: [{ what: "about", value: "fishing", proof: [1, 2] }, { what: "tone", value: "casual", proof: [2, 4, 6, 8] }] }) } : {};
  };
});
afterEach(() => { main.db.close(); side.db.close(); });

for (const app of ["dingtalk", "slack"] as const) {
  const { owner, peer, chat, make } = MAKE[app], key = app + ":" + peer, target = { scope: "person" as const, chat, peer, name: "Lin", since: 0 };
  const start = () => { side = make(); side.main = main; main.others.push(side); side.set("plan", { owner, epoch: "e", allSince: 0, targets: {}, excluded: [] }); };
  test(app + ": nobody is read before the user names them; then their chat teaches how the user writes to them", async () => {
    start();
    await side.study(main);
    expect(asked).toEqual([]);
    befriend(main, { key, chat, peer, name: "Lin" }, true);
    main.set("paused", Date.now());
    await side.study(main);
    expect(asked).toEqual([]);
    main.set("paused", null);
    await side.study(main); await side.study(main);
    expect(new Set(asked)).toEqual(new Set([chat]));
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toContain('"who":"them"');
    expect(apart(main.db).map((n) => [n.key, n.what, n.by])).toEqual([[key, "about", "read"], [key, "tone", "read"]]);
    expect(side.knows(target)).toContain("seems to write");
    // Ten days with a message of their own.
    const p = peopleView(main, [{ key, app, name: "Lin" }], Date.now(), "en");
    expect(p.people[0]).toMatchObject({ talk: { ring: 1 }, sides: [{ learn: { on: true } }] });
    forget(main);
    expect([friends(main), apart(main.db), main.get("talk-" + app) ?? null]).toEqual([[], [], null]);
  });
  test(app + ": who does what is noted without Lark, by the name in that app, and answers there know it", async () => {
    start();
    side.set("plan", { ...side.plan(), targets: { [chat]: target } });
    await know(main, ["add", "Lin", "answers for stock", "--project", "Warehouse"]);
    await know(main, ["add", "me", "--project", "Shop", "--area", "backend"]);
    await know(main, ["set", "Lin", "--city", "Lisbon", "--tone", "brief"]);
    expect(know(main, ["set", "Lin", "--title", "Head of stock"])).rejects.toThrow("Only noted for people in Lark: title");
    expect(know(main, ["add", "Nobody Here", "sales"])).rejects.toThrow("connected chat apps");
    const told = side.knows(target, new Set([peer]), "Who looks after the Warehouse?");
    expect(told).toContain("Lin: Warehouse");
    expect(told).toContain("owner: Shop");
    expect(told).toContain("Lisbon");
    // Another app, and Lark, do not get what belongs to an account here.
    expect(dutiesBeside(main, app === "slack" ? "dingtalk" : "slack", "Warehouse")).not.toContain("Lin");
    expect(background(main, new Set(["ou_x"]), Date.now(), "Warehouse")).not.toContain("Lin");
    main.set("plan", { owner: "ou_me", epoch: "e", allSince: 0, targets: {}, excluded: [] });
    expect(dutiesBeside(main, app, "Shop")).not.toContain("owner:");
  });
  test(app + ": what the user notes about somebody reaches the answers to them, and nobody else's", () => {
    start();
    const people = new People(main, () => [{ key, app, name: "Lin" }], () => Date.now());
    people.set([key], "about", "Runs the warehouse");
    people.set([key], "call", "Linlin");
    people.set([key], "mention", "Old Lin");
    expect(side.knows(target)).toContain("Runs the warehouse");
    expect(side.knows(target)).toContain("Linlin");
    expect(side.knows({ ...target, chat: "other", peer: "other" })).toBe("");
    expect(side.behind(target, peer)).toMatchObject({ names: ["Old Lin"] });
    expect(side.behind(target, "other")).toBeUndefined();
    setApart(main, "wechat:wx_lin", "Lin", "about", "Plays go");
    expect(side.knows(target)).not.toContain("go\"");
  });
}
