// Without Lark: DingTalk and Slack learn about the people the user names, as WeChat does, and answers know it.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { join } from "node:path";
import { befriend, friends, sweepKey } from "../src/platforms/lark/friends.ts";
import { progress, sweep, unsweep } from "../src/platforms/lark/sweep.ts";
import { setApart, apart, link, move } from "../src/platforms/lark/people.ts";
import { setLeave } from "../src/platforms/lark/away.ts";
import { People, peopleView } from "../src/platforms/lark/people-view.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { DingtalkApi, DingtalkDesk } from "../src/platforms/oncall-dingtalk.ts";
import { SlackApi, SlackDesk } from "../src/platforms/oncall-slack.ts";
import { TelegramApi, TelegramDesk } from "../src/platforms/oncall-telegram.ts";
import { WhatsappApi, WhatsappDesk } from "../src/platforms/oncall-whatsapp.ts";
import type { TalkDesk } from "../src/platforms/oncall-side.ts";
import { everyReader } from "../src/platforms/lark/beside.ts";
import { background, dutiesBeside, facts, forget, judge, know, learn, learning, start as startLearning } from "../src/platforms/lark/know.ts";
import { Ledger } from "../src/daily.ts";
import { styleCommand } from "../src/platforms/lark/style.ts";
import { dailyDeps } from "../src/platforms/oncall-daily.ts";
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
  telegram: { owner: "700000009", peer: "700000001", chat: "700000001", make: () => new TelegramDesk(new TelegramApi(async (args) => {
    if (args[0] !== "latest" && args[0] !== "between") return ok({ chats: [] });
    asked.push(args[1]!);
    return ok({ messages: lines().map((l, i) => ({ id: 1000 - i, date: Math.floor(l.at / 1000), text: l.text, out: l.mine, sender: l.mine ? { id: "700000009", name: "Me" } : { id: "700000001", name: "Lin" }, reply_to: null, service: false })) });
  }, () => ({ user: "700000009", print: "p" })), join(tempDir("study-"), "telegram")) },
  whatsapp: { owner: "15550100009@s.whatsapp.net", peer: "15550100001@s.whatsapp.net", chat: "15550100001@s.whatsapp.net", make: () => new WhatsappDesk(new WhatsappApi(async (args) => {
    if (args[0] !== "messages") return ok({ success: true, data: [], error: null });
    asked.push(args[args.indexOf("--chat") + 1]!);
    return ok({ success: true, data: { messages: lines().map((l, i) => ({ ChatJID: "15550100001@s.whatsapp.net", MsgID: "AAAA" + i, SenderJID: l.mine ? "15550100009@s.whatsapp.net" : "15550100001@s.whatsapp.net", SenderName: "Lin", FromMe: l.mine, Timestamp: new Date(l.at).toISOString(), Text: l.text })), page: { has_more: false } }, error: null });
  }, () => ok({ success: true, data: { authenticated: true, linked_jid: "15550100009@s.whatsapp.net" }, error: null })), join(tempDir("study-"), "whatsapp")) },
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

for (const app of ["dingtalk", "slack", "telegram", "whatsapp"] as const) {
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
    // Nor while the user does not want to see the people of that app: no chat is read, no AI asked.
    main.set("people-hidden", [app]);
    await side.study(main);
    expect([asked, prompts]).toEqual([[], []]);
    main.set("people-hidden", null);
    await side.study(main); await side.study(main);
    expect(new Set(asked)).toEqual(new Set([chat]));
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toContain('"who":"them"');
    expect(apart(main.db).map((n) => [n.key, n.what, n.by])).toEqual([[key, "tone", "read"]]);
    expect(side.knows(target)).toContain("seems to write");
    // Ten days with a message of their own.
    const p = peopleView(main, [{ key, app, name: "Lin" }], Date.now(), "en");
    expect(p.people[0]).toMatchObject({ talk: { ring: 1 }, sides: [{ learn: { on: true } }] });
    forget(main);
    expect([friends(main), apart(main.db), main.get("talk-" + app) ?? null]).toEqual([[], [], null]);
  });
  test(app + ": with its switch on, those talked with are found and read about without being named", async () => {
    start();
    side.api.recent = async (scope) => (scope === "person" ? [target] : []);
    sweep(main, true, Date.now(), app);
    const now = Date.now;
    try { for (let i = 0; i < 12; i++) { Date.now = () => now() + 1; main.set(sweepKey(app), { ...main.get<object>(sweepKey(app))!, rest: 1 }); await side.study(main); } } finally { Date.now = now; }
    expect(friends(main)).toMatchObject([{ key, chat, auto: true }]);
    expect(prompts).toHaveLength(1);
    expect(apart(main.db).map((n) => [n.key, n.what])).toContainEqual([key, "tone"]);
    // WeChat has its own switch, and nothing of it was begun.
    expect([main.get("sweep") ?? null, progress(main, Date.now(), app)!.learned]).toEqual([null, 1]);
    unsweep(main, app);
    expect([friends(main), apart(main.db), main.get(sweepKey(app)) ?? null]).toEqual([[], [], null]);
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
  test(app + ": who does what is read out of a chat that on-call covers, without Lark, and not before the user starts it", async () => {
    start();
    const reader = everyReader(main), step = async (now = Date.now()) => { for (let i = 0; i < 3; i++) await learn(main, reader, now, () => false); };
    const answer = (facts: object[]) => { const spawn = main.agent; main.agent = (...a: string[]) => (a[0] === "result" ? { id, state: "ended", code: 0, residual: false, reply: JSON.stringify({ facts }) } : spawn(...a)); };
    // p1 is the user or Lin, by who wrote first; line 1 is the oldest, Lin's.
    answer([{ who: "p1", kind: "role", project: "Warehouse", text: "answers for stock", proof: [1, 3] }, { who: "me", kind: "role", project: "Shop", text: "", proof: [2] }, { who: "p1", kind: "tag", text: "client", proof: [1] }, { who: "p1", kind: "role", text: "nobody said so", proof: [99] }]);
    side.set("plan", { ...side.plan(), targets: { [chat]: target } });
    await step();
    expect(asked).toEqual([]);
    startLearning(main);
    side.set("plan", { ...side.plan(), targets: {} });
    await step();
    expect([asked, prompts]).toEqual([[], []]); // on, but nothing was handed over
    side.set("plan", { ...side.plan(), targets: { [chat]: target } });
    const later = Date.now() + 5 * 3_600_000;
    await step(later);
    expect(new Set(asked)).toEqual(new Set([chat]));
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toContain("This chat may be private");
    expect(facts(main).map((f) => [f.who, f.kind, f.project, f.state, f.chats])).toEqual([[key, "role", "Warehouse", "guess", [app + ":" + chat]], ["me", "role", "Shop", "guess", [app + ":" + chat]]]);
    judge(main, facts(main)[0]!.id, true);
    expect(peopleView(main, [], Date.now(), "en").people[0]).toMatchObject({ name: "Lin", sides: [{ app, duties: [{ text: "Warehouse (answers for stock)", sure: true }] }] });
    expect(side.knows(target, new Set([peer]), "Warehouse?")).toContain("Lin: Warehouse");
    // It stays there: neither Lark's drafts nor another round go by it.
    expect(background(main, new Set(["ou_x"]), Date.now(), "Warehouse")).not.toContain("Lin");
    await step(later + 5 * 3_600_000);
    expect(prompts).toHaveLength(1);
    // Private life is not read for it, whatever was handed over.
    main.db.run("delete from local where k glob 'learned:*'");
    asked = [];
    setApart(main, key, "Lin", "relation", "sister");
    await step(later + 10 * 3_600_000);
    expect([asked, prompts.length]).toEqual([[], 1]);
  });
  test(app + ": what on-call sent under the user's name is no proof of what they do", async () => {
    start();
    side.set("plan", { ...side.plan(), targets: { [chat]: target } });
    side.fromHere = () => true;
    const spawn = main.agent;
    main.agent = (...a: string[]) => (a[0] === "result" ? { id, state: "ended", code: 0, residual: false, reply: JSON.stringify({ facts: [{ who: "me", kind: "role", project: "Shop", text: "", proof: [2, 4] }] }) } : spawn(...a));
    startLearning(main);
    for (let i = 0; i < 3; i++) await learn(main, everyReader(main), Date.now(), () => false);
    expect(prompts[0]).toContain('"agent":true');
    expect(facts(main)).toEqual([]);
  });
  test(app + ": a draft knows who is on leave and who has left, and sends nobody to them", () => {
    start();
    const now = new Date(2026, 11, 28, 12).getTime(), asks = "Can Nora Vale or Tom Reed look at the log?", other = { ...target, chat: "other", peer: "other" };
    const sound = (reply: string) => (side as unknown as { sound(...a: unknown[]): boolean }).sound({ ...side.plan(), targets: { [chat]: target } }, chat, reply, [], [{ content: asks, sender: { id: peer } }]);
    move(main, key, "work"); move(main, app + ":other", "life");
    // Noted in Lark only: known at work, and not in private life.
    setLeave(main, "ou_nora", "Nora Vale", { from: "2026-12-28", to: "2027-01-05" }, "surgery", now);
    main.set("left", { owner: "ou_me", asked: {}, chatted: 0, people: { ou_tom: { name: "Tom Reed", at: now } } });
    const told = side.knows(target, new Set([peer]), asks, now);
    expect(told).toContain("Nora Vale, until 2027-01-05");
    expect(told).toContain('no longer with the company: ["Tom Reed"]');
    expect(told).not.toContain("surgery");
    expect(side.knows(target, new Set([peer]), "Is the log fixed?", now)).not.toContain("on leave");
    expect(side.knows(target, new Set([peer]), asks, now + 30 * DAY)).not.toContain("on leave");
    expect(side.knows(other, new Set(), asks, now)).toBe("");
    expect([sound("Ask Tom Reed about it"), sound("Tom Reed wrote the log")]).toEqual([false, true]);
    // Noted for the account there: no Lark is needed.
    setLeave(main, key, "Lin", { from: "2026-12-28", to: "2027-01-03" }, "", now);
    expect(side.knows(other, new Set(), "Is Lin there?", now)).toContain("Lin, until 2027-01-03");
    expect(side.knows(target, new Set([peer]), "Lin here", now)).not.toContain("Lin, until"); // they write themselves
    // One person with two accounts who left: writing there, they are answered as before.
    link(main, { key: "ou_tom", app: "lark", name: "Tom Reed" }, { key, app, name: "Lin" }, "said", now);
    expect(side.knows(target, new Set([peer]), asks, now)).toContain('Writing here, and no longer with the company: ["Tom Reed"]');
  });
  test(app + ": samples of the user's own words come from the people they named, and nobody else's chat is read", async () => {
    start();
    side.ready();
    const now = Date.now(), run = () => styleCommand(["samples"], new Map([["direct", true]]), "en", process.env, side.style(main), new Set(), now);
    expect(await run()).toMatchObject({ found: 0, chats: { direct: 0 } });
    expect(asked).toEqual([]);
    befriend(main, { key, chat, peer, name: "Lin" }, true);
    const got = await run() as { samples: { context: string[]; reply: string[]; basis: string }[] };
    expect(new Set(asked)).toEqual(new Set([chat]));
    expect(got.samples.length).toBeGreaterThan(0);
    expect(got.samples.every((s) => s.basis === "filtered" && s.context.length > 0)).toBeTrue();
    await expect(styleCommand(["samples", "not a chat"], new Map(), "en", process.env, side.style(main), new Set(), now)).rejects.toThrow("shikigami " + app + " oncall style");
  });
  test(app + ": the daily report is made without Lark, and what sessions wait for there is in it", async () => {
    start();
    const deps = dailyDeps(main, new Ledger(":memory:"), { glance() {}, list: () => [], doing: () => undefined, statuses: () => [], path: () => undefined } as never), signal = new AbortController().signal, now = Date.now();
    side.set("plan", { ...side.plan(), targets: { [chat]: target } });
    side.set("went", [{ id: "sent0001", chat, peer, name: "Lin", at: now - 1000 }]);
    side.wake = () => ({ watches: [{ id: "m1", chat, owner: "claude-1a2b3c4d", created: now - 3_600_000, expires: now + 3_600_000, as: "user", p2p: true }] }) as never;
    expect(await deps.sent(now - DAY, now, signal)).toMatchObject([{ app, chat, name: "Lin", agent: true }]);
    const day = (await deps.gather(now - 3_600_000, now, signal))!;
    // Telegram and WhatsApp count as private life, as WeChat does: what is open there is not listed.
    if (app === "telegram" || app === "whatsapp") expect(day.open).toEqual([]);
    else expect(day.open).toMatchObject([{ text: "An answer from Lin", session: "claude-1a2b3c4d", chat }]);
  });
  test(app + ": what they take care of is confirmed, corrected and taken back on their card", async () => {
    start();
    side.set("plan", { ...side.plan(), targets: { [chat]: target } });
    await know(main, ["add", "Lin", "answers for stock", "--project", "Warehouse"]);
    const id = facts(main)[0]!.id, people = new People(main, () => []), shown = () => peopleView(main, [], Date.now(), "en").people[0]?.sides[0]?.duties ?? [];
    const { undo } = people.set([id], "duty", "Shop · Backend · refunds (until May)");
    expect(facts(main)[0]).toMatchObject({ project: "Shop", area: "backend", module: "refunds", text: "until May", state: "yes" });
    expect(shown()).toEqual([{ id, text: "Shop · Backend · refunds (until May)", sure: true }]);
    expect(people.undo(undo)).toBeTrue();
    expect(shown()).toEqual([{ id, text: "Warehouse (answers for stock)", sure: true }]);
    main.set("fact:" + id, { ...facts(main)[0]!, state: "guess", said: undefined });
    people.set([id], "duty", "Warehouse (answers for stock)");
    expect(facts(main)[0]!.state).toBe("yes");
    const gone = people.set([id], "duty", "");
    expect(shown()).toEqual([]);
    expect(() => people.set([id], "duty", "Shop")).toThrow("No such duty");
    people.undo(gone.undo);
    expect(shown()).toHaveLength(1);
  });
  test(app + ": what the user notes about somebody reaches the answers to them, and nobody else's", () => {
    start();
    const people = new People(main, () => [{ key, app, name: "Lin" }], () => Date.now());
    people.set([key], "about", "Write to them formally");
    people.set([key], "recall", "Showed me the warehouse");
    people.set([key], "call", "Linlin");
    people.set([key], "mention", "Old Lin");
    expect(side.knows(target)).toContain("Write to them formally");
    expect(side.knows(target)).not.toContain("warehouse");
    expect(side.knows(target)).toContain("Linlin");
    expect(side.knows({ ...target, chat: "other", peer: "other" })).toBe("");
    expect(side.behind(target, peer)).toMatchObject({ names: ["Old Lin"] });
    expect(side.behind(target, "other")).toBeUndefined();
    setApart(main, "wechat:wx_lin", "Lin", "about", "Plays go");
    expect(side.knows(target)).not.toContain("go\"");
  });
}

test("what was read about how the user writes is shown to them, to be confirmed or corrected", () => {
  side = MAKE.slack.make();
  const day = (n: number) => new Date(BASE - n * DAY).toISOString().slice(0, 10);
  main.set("fact:s1", { id: "s1", kind: "style", who: "me", name: "me", text: "Keeps it short", state: "guess", seen: 2, first: BASE - 2 * DAY, last: BASE, days: [day(2), day(0)] });
  const people = new People(main, () => []), mine = () => peopleView(main, [], BASE, "en").mine;
  expect(mine()).toEqual([{ id: "s1", text: "Keeps it short", sure: false }]);
  const { undo } = people.set(["s1"], "duty", "Short · no greeting");
  expect(mine()).toEqual([{ id: "s1", text: "Short · no greeting", sure: true }]);
  people.undo(undo);
  people.set(["s1"], "duty", "");
  expect(mine()).toEqual([]);
});
