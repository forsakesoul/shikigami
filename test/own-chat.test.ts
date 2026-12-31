// Away from the Mac, without Lark: requests and faults go to the user's own chat in the app they use, and an answer there counts.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ChatApp } from "../src/i18n.ts";
import { all, ask, decide, hold, type Ask } from "../src/platforms/lark/oncall-ask.ts";
import { carry, choose, notices, tell } from "../src/platforms/lark/notify.ts";
import { Notices } from "../src/platforms/lark/oncall-notices.ts";
import { endOwn, leaveNow } from "../src/platforms/lark/own-leave.ts";
import { textHash } from "../src/platforms/lark/sent-log.ts";
import { Desk, stillOn } from "../src/platforms/lark/oncall.ts";
import { pluginConsent } from "../src/platforms/lark/plugin-consent.ts";
import type { SideDesk } from "../src/platforms/oncall-apps.ts";
import { DingtalkApi, DingtalkDesk } from "../src/platforms/oncall-dingtalk.ts";
import { SlackApi, SlackDesk } from "../src/platforms/oncall-slack.ts";
import { TelegramApi, TelegramDesk } from "../src/platforms/oncall-telegram.ts";
import { WechatApi, WechatDesk } from "../src/platforms/oncall-wechat.ts";
import { LOCALES } from "../src/i18n.ts";
import { answerIn, answerPlace, ownRound, toUser, userWords } from "../src/platforms/own-chat.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const NOON = new Date(2026, 11, 30, 12).getTime(), OWNER = "claude-aaaa0001", before = process.env.OCS_HOME;
type Row = { id: number; at: number; text: string; ai: boolean };
let main: Desk, side: SideDesk, rows: Row[], here: boolean, reads: number, broken: boolean, readable: boolean, asShipped: boolean, signs: boolean;
const add = (text: string, ai = false) => { rows.push({ id: rows.length + 1, at: Date.now(), text, ai }); return rows.length; };
const value = (args: readonly string[], flag: string) => args.find((a) => a.startsWith(flag + "="))?.slice(flag.length + 1) ?? args[args.indexOf(flag) + 1]!;
const ok = (x: unknown) => ({ code: 0, stdout: JSON.stringify(x), stderr: "" });
/** Each app with a made-up tool, and the user's own chat in it. WhatsApp has none: what an account sends itself may not arrive. */
const MAKE: Record<Exclude<ChatApp, "lark" | "whatsapp">, { owner: string; make(): SideDesk }> = {
  wechat: { owner: "wxid_me0001", make: () => new WechatDesk(new WechatApi("wechat-use", async (args) => {
    if (args[0] === "send") {
      if (broken) {
        const error = "工具专用微信当前在前台，本次未提交；切到其他应用后再发新的请求，原请求不会自动重发。";
        return { code: 2, stdout: JSON.stringify({
          ok: false, status: "send_failed", reason: "wechat_in_foreground", sent: false, retryable: false,
          request_id: value(args, "--request-id"), expected_account: "wxid_me0001", expected_recipient: value(args, "--wxid"),
          remediation_command: "wechat-use setup --prepare-send", error,
        }), stderr: error };
      }
      add(value(args, "--text"), true);
      return ok({ ok: true, submitted: true });
    }
    throw Error("WeChat was read");
  }, (chat) => ({ expected_account: "wxid_me0001", resolved_wxid: chat }), 1), join(tempDir("own-"), "wechat")) },
  dingtalk: { owner: "corp1:77", make: () => new DingtalkDesk(new DingtalkApi(async (args) => {
    const what = args.slice(0, 3).join(" ");
    if (what === "contact user get-self") return ok({ result: { userId: "77", openDingTalkId: "openMe0001", orgUserName: "Me" } });
    if (args[1] === "conversation-info") return ok(readable ? { result: { openConversationId: "cidMe0123456789==" } } : { result: {} });
    if (args[1] === "+messages-send") {
      expect(value(args, "--open-dingtalk-id")).toBe("openMe0001");
      if (broken) return { code: 3, stdout: JSON.stringify({ error: { category: "validation", reason: "no" } }), stderr: "" };
      return ok({ openMessageId: "msg" + String(add(value(args, "--text"), true)).padStart(6, "0") });
    }
    reads++;
    return ok({ messages: rows.map((r) => ({ messageId: "msg" + String(r.id).padStart(6, "0"), conversationId: "cidMe0123456789==", senderId: "openMe0001", text: r.text, messageType: "text", createTime: r.at, ...(r.ai ? { messageAiSendFlag: "1" } : {}) })) });
  }, () => ok({ profiles: [{ corpId: "corp1", userId: "77", isCurrent: true }] })), join(tempDir("own-"), "dingtalk")) },
  slack: { owner: "T01:U0ME00001", make: () => new SlackDesk(new SlackApi(async (args) => {
    const param = (k: string) => args.find((a) => a.startsWith(k + "="))?.slice(k.length + 1) ?? "";
    if (args[0] === "conversations.open") return ok(param("users") === "U0ME00001" ? { ok: true, channel: { id: "D0ME00001" } } : { ok: false, error: "x" });
    if (args[0] === "chat.postMessage") { if (broken) return ok({ ok: false, error: "restricted_action" }); return ok({ ok: true, channel: "D0ME00001", ts: ts(rows[add(param("text"), true) - 1]!) }); }
    if (param("channel") === "D0LIN0001") return ok({ ok: true, messages: [{ type: "message", ts: "1700000000.000001", user: "U0ME00001", text: "hi", ...(signs ? { app_id: "A1" } : {}) }] });
    expect([args[0], param("channel")]).toEqual(["conversations.history", "D0ME00001"]);
    reads++;
    return ok({ ok: true, messages: rows.map((r) => ({ type: "message", ts: ts(r), user: "U0ME00001", text: r.text, ...(r.ai ? { app_id: "A1", bot_id: "B1" } : {}) })).toReversed() });
  }, () => ({ team: "T01", user: "U0ME00001", print: "p" }) as never), join(tempDir("own-"), "slack")) },
  telegram: { owner: "700000009", make: () => new TelegramDesk(new TelegramApi(async (args) => {
    if (args[0] !== "send") throw Error("Telegram was read");
    expect(args[1]).toBe("700000009");
    if (broken) return { code: 1, stdout: JSON.stringify({ error: "CHAT_WRITE_FORBIDDEN" }), stderr: "" };
    return ok({ chat: args[1], message: { id: add(args[2]!, true) } });
  }, () => ({ user: "700000009", print: "p" })), join(tempDir("own-"), "telegram")) },
};
const ts = (r: Row) => (r.at / 1000).toFixed(3) + String(r.id).padStart(3, "0");
/** Where an answer can be read. DingTalk has it switched off for now; its tests switch it on. */
const HEARS = Object.keys(MAKE).filter((a) => a !== "wechat" && a !== "telegram") as (keyof typeof MAKE)[];
const APPS = Object.keys(MAKE) as (keyof typeof MAKE)[];
beforeEach(() => {
  setSystemTime(NOON);
  process.env.OCS_HOME = tempDir("own-ocs-");
  rows = []; asShipped = false; signs = true; here = false; reads = 0; broken = false; readable = true;
  main = new Desk(undefined, tempDir("own-main-"));
  main.api.identity = () => { throw Error("Lark was asked"); };
  main.api.get = async () => { throw Error("Lark was asked"); };
  main.set("locale", "en");
  main.exec = async () => "";
  main.present = async () => here;
  main.prepare();
});
afterEach(() => { setSystemTime(); main.db.close(); side?.db.close(); if (before === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before; });
const use = (app: keyof typeof MAKE, inUse = true) => {
  side = MAKE[app].make();
  const owner = MAKE[app].owner;
  side.set("plan", { owner, epoch: "e", allSince: inUse ? 1 : 0, targets: {}, excluded: [] });
  if (!inUse) { side.set("trial", true); side.set("untried", true); }
  (side.api as { owner: string }).owner = owner;
  if (HEARS.includes(app) && !asShipped) Object.assign(side, { hears: true });
  if (app === "slack") side.set("sent", [{ id: "D0LIN0001/1700000000.000001", text: "hi" }]);
  main.others.push(side);
};
const pass = async (ms = 61_000) => { setSystemTime(Date.now() + ms); await ownRound(main); };
const state = (a: Ask) => all(main).find((x) => x.id === a.id)!;
const last = () => rows.at(-1)!.text;
const request = (text: string, more = {}) => ask(main, OWNER, text, Date.now(), undefined, more);

for (const app of HEARS) {
  test(app + ": away, a request goes to the user's own chat once, and yes there counts", async () => {
    use(app);
    const a = await request("Rename the draft page");
    await pass(); await pass(); await pass(3_600_000);
    expect(rows).toHaveLength(1);
    expect(last()).toContain("Rename the draft page");
    expect(last()).toContain("yes #1");
    add("milk, eggs"); add("1");
    await pass();
    expect(state(a).state).toBe("open");
    add("yes");
    await pass();
    expect(state(a)).toMatchObject({ state: "yes", via: "chat" });
    expect(last()).toContain("#1 is agreed");
    const n = rows.length;
    await pass(); await pass();
    expect(rows).toHaveLength(n);
  });
  test(app + ": with several waiting a yes needs its number, and holds for that one alone", async () => {
    use(app);
    const a = await request("Rename the draft page"), b = await request("Move the notes");
    await pass();
    expect(rows).toHaveLength(1);
    add("同意");
    await pass();
    expect([state(a).state, state(b).state]).toEqual(["open", "open"]);
    expect(last()).toContain("#1 #2");
    add("no #2");
    await pass();
    expect([state(a).state, state(b).state]).toEqual(["open", "no"]);
    add("#1 only the title");
    await pass();
    expect(state(a)).toMatchObject({ state: "words", words: "only the title" });
    add("yes #2");
    await pass();
    expect(state(b).state).toBe("no");
    expect(last()).toContain("already settled");
  });
  test(app + ": a yes from before a second request still means the first", async () => {
    use(app);
    const a = await request("Rename the draft page");
    await pass();
    add("yes");
    setSystemTime(Date.now() + 20_000);
    const b = await request("Move the notes");
    await pass(700_000);
    expect([state(a).state, state(b).state]).toEqual(["yes", "open"]);
  });
  test(app + ": what cannot be undone or is risky is only decided in the app", async () => {
    use(app);
    const a = await request("Clean the folder", { final: "the old files are gone" }), b = await request("Delete the old database");
    await pass();
    expect(last()).toContain("Decide this one " + answerPlace(process.platform).en);
    add("yes #1"); add("yes #2");
    await pass(); await pass();
    expect([state(a).state, state(b).state]).toEqual(["open", "open"]);
  });
  test(app + ": a sentence about one's own leave is agreed to in the app; until it is over requests come once a day", async () => {
    use(app);
    await pass();
    add("I'm on leave until Jan 5, ask Tess about Atlas");
    await pass();
    expect(last()).toContain("a leave cannot name who decides");
    expect(all(main)).toEqual([]);
    add("I'm on leave until Jan 5");
    await pass();
    const card = all(main)[0]!;
    expect(last()).toStartWith("【#1】🌴 Your leave");
    expect(last()).toContain(answerPlace(process.platform).en);
    expect(last()).not.toContain("Lark");
    add("yes #1");
    await pass();
    expect([state(card).state, leaveNow(main)]).toEqual(["open", undefined]); // not by a few words in a chat
    decide(main, card.id, "yes", "tab");
    await pass();
    expect(last()).toContain("press End leave");
    expect(leaveNow(main)).toMatchObject({ to: "2027-01-05", rules: [], by: "me" });
    expect(main.status().leave).toMatchObject({ on: true });
    const n = rows.length;
    await request("Rename the draft page");
    await pass(700_000);
    expect(rows).toHaveLength(n);
    setSystemTime(new Date(2026, 11, 31, 10, 1)); await pass();
    expect(last()).toContain("Rename the draft page");
    setSystemTime(new Date(2027, 0, 6, 8)); endOwn(main, Date.now(), false); await pass();
    expect(last()).toContain("Rename the draft page");
    setSystemTime(new Date(2027, 0, 6, 9, 1)); await pass(); await pass();
    expect(rows.filter((r) => r.text.startsWith("Your leave is over"))).toHaveLength(1);
  });
  test(app + ": what a session wrote there is no answer", async () => {
    use(app);
    const a = await request("Rename the draft page");
    await pass();
    const dir = join(process.env.OCS_HOME!, app);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "wrote.json"), JSON.stringify([textHash("yes")]));
    add("yes");
    await pass();
    expect(state(a).state).toBe("open");
  });
  test(app + ": a yes to a message lets exactly that text out, once", async () => {
    use(app);
    const m = { chat: "c1", title: "Zhou", text: "The report is done" };
    const a = await hold(main, OWNER, m) as Ask;
    await pass();
    expect(last()).toContain("The report is done");
    add("yes #1");
    await pass();
    expect(state(a).state).toBe("yes");
    expect(await hold(main, OWNER, { ...m, text: "The report is late" })).not.toBe("go");
    expect(await hold(main, OWNER, { ...m, chat: "c2" })).not.toBe("go");
    expect(await hold(main, OWNER, m)).toBe("go");
    expect(await hold(main, OWNER, m)).not.toBe("go");
  });
}
for (const app of APPS) {
  test(app + ": at the Mac it waits five minutes there; at night and when turned off it stays there", async () => {
    use(app);
    here = true;
    await request("Rename the draft page");
    await pass();
    expect(rows).toHaveLength(0);
    choose(main, "lark", "off");
    await pass(300_000);
    expect(rows).toHaveLength(0);
    choose(main, "lark", "on");
    await pass();
    expect(rows).toHaveLength(1);
    setSystemTime(new Date(2026, 11, 30, 23, 30));
    await request("Move the notes");
    await pass(900_000);
    expect(rows).toHaveLength(1);
  });
  test(app + ": a fault goes there once", async () => {
    use(app);
    await tell(main, "The service stopped", { id: "f1", tier: "fault", title: "Stopped" });
    await pass(); await pass();
    expect(rows.map((r) => r.text)).toEqual([expect.stringContaining("The service stopped")]);
    expect(notices(main)[0]!.larked).toBeNumber();
  });
  test(app + ": with Lark signed out, what broke goes there once Lark has not taken it; everything else stays with Lark", async () => {
    use(app);
    main.set("plan", { owner: "ou_me", epoch: "e", allSince: 0, targets: {}, excluded: [] });
    let lark = false, tried = 0;
    main.api.identity = () => { if (!lark) throw Error("signed out"); return "ou_me"; };
    main.api.get = async () => { tried++; return { message_id: "om_1" }; };
    const round = async () => { await pass(); await carry(main); };
    await tell(main, "Lark is signed out", { id: "lark", tier: "fault", title: "Lark" });
    await ask(main, OWNER, "Rename the draft page", Date.now()).catch(() => {});
    await ownRound(main);
    expect(rows).toEqual([]); // Lark is tried first
    for (let i = 0; i < 6; i++) await round();
    expect(rows.map((r) => r.text)).toEqual([expect.stringContaining("Lark is signed out")]);
    lark = true;
    await tell(main, "The mail account stopped", { id: "f2", tier: "fault", title: "Mail" });
    for (let i = 0; i < 3; i++) await round();
    expect([rows.length, tried]).toEqual([1, 1]);
    // Turned off, it stays on the Mac.
    lark = false; choose(main, "lark", "off");
    await tell(main, "Another one", { id: "f3", tier: "fault", title: "Other" });
    for (let i = 0; i < 6; i++) await round();
    expect(rows).toHaveLength(1);
  });
  test(app + ": a send that certainly failed is tried again, and an app that is not in use is left alone", async () => {
    use(app);
    broken = true;
    const a = await request("Rename the draft page");
    await pass();
    expect(state(a).own).toBeUndefined();
    broken = false;
    await pass();
    expect(rows).toHaveLength(1);
    decide(main, a.id, "no", "tab");
    main.others.length = 0; side.db.close(); rows = []; reads = 0;
    use(app, false);
    await request("Move the notes");
    await pass(700_000);
    expect([rows.length, reads]).toEqual([0, 0]);
    expect(await toUser(main, "hello")).toBeUndefined();
  });
  test(app + ": the settings name the app, and other code can write and read there", async () => {
    use(app);
    const n = new Notices(main, { now: Date.now, say: () => {}, locked: async () => false, here: async () => true, stopped: () => false, name: (o) => o, person: () => undefined, face: () => undefined, locale: () => "en" });
    expect(n.view()).toMatchObject({ lark: true, app: { wechat: "WeChat", dingtalk: "DingTalk", slack: "Slack", telegram: "Telegram" }[app] });
    expect(await toUser(main, "hello")).toBe(app);
    add("a note");
    expect((await userWords(main, NOON))?.map((m) => m.text)).toEqual(HEARS.includes(app) ? ["a note"] : undefined);
  });
}
for (const app of HEARS) test(app + ": the user can note there what to ask later, and other notes are left alone", async () => {
  use(app);
  await pass();
  add("milk, eggs"); add("shikigami follow ups");
  await pass();
  expect(rows).toHaveLength(2);
  add("式神 跟进列表");
  await pass(); await pass();
  expect(rows).toHaveLength(4);
});
for (const app of ["wechat", "dingtalk", "telegram"] as const) test(app + ": as shipped it only tells, because a session's words may look like the user's: nothing counts and nothing is read", async () => {
  asShipped = true;
  use(app);
  const a = await request("Rename the draft page");
  await pass();
  expect(last()).toContain("Replies here do not count");
  expect(last()).not.toContain("yes #");
  add("yes"); add("yes #1");
  await pass(); await pass();
  expect(state(a).state).toBe("open");
  expect([rows.length, reads]).toEqual([3, 0]);
  expect(await userWords(main, NOON)).toBeUndefined();
});
test("slack: an answer counts only once Slack was seen to name the app on what we sent", async () => {
  signs = false;
  use("slack");
  const a = await request("Rename the draft page");
  await pass();
  expect(last()).toContain("Replies here do not count");
  add("yes #1");
  await pass(); await pass();
  expect([state(a).state, reads]).toEqual(["open", 0]);
  expect(rows).toHaveLength(2);
});
test("a lost phone can be said in the user's own chat of any app", async () => {
  use("slack");
  await pass();
  add("shikigami I lost my phone");
  await pass(); await pass();
  expect(rows.filter((r) => r.text.includes("disconnect it there"))).toHaveLength(1);
  expect(main.get("phone:lost")).toBeNumber();
});
test("an app where the user can answer comes first", async () => {
  asShipped = true;
  use("wechat");
  const wechat = side;
  use("slack");
  expect(await toUser(main, "hello")).toBe("slack");
  wechat.db.close();
});
test("where replies cannot be read back, the message says where to answer", async () => {
  use("dingtalk");
  readable = false;
  await request("Rename the draft page");
  await pass();
  expect(last()).toContain("Replies here do not count");
  expect(last()).not.toContain("yes #");
  await pass();
  expect(reads).toBe(0);
});
/** A run request put together as `shikigami plugin run` does it, with the beginning of the task as plugins.ts cuts it. */
const run = async (task: string) => {
  const consent = pluginConsent(main, () => true);
  const asked = consent.request(OWNER, "h1", { plugin: "crew", digest: "abc12345", title: "Notes", cwd: "/tmp/demo", bytes: task.length, cut: task.length > 1500, head: task.slice(0, 1500) });
  await asked.sent;
  return { consent, a: all(main).find((x) => x.id === asked.id)! };
};
const TASKS = { plain: "Summarize notes", risky: "delete production", "risky past the beginning": "a".repeat(1500) + " delete production" };
const IN_APP = answerPlace(process.platform);
for (const l of ["en", "zh", "ja", "es"] as const) for (const [kind, task] of Object.entries(TASKS)) test("slack, " + l + ", " + kind + " task: a written yes starts no plugin run, the app does", async () => {
  asShipped = true;
  use("slack");
  main.set("locale", l);
  const { consent, a } = await run(task);
  await pass();
  expect(last()).toContain("Notes");
  expect(last()).toContain(IN_APP[l]);
  expect(last()).not.toContain("yes #1");
  for (const answer of ["yes #1", "yes"]) {
    add(answer);
    await pass();
    expect(last()).toContain("#1");
    expect(last()).toContain(IN_APP[l]);
    expect(state(a).state).toBe("open");
    expect(consent.agreed("h1")).toBeUndefined();
  }
  decide(main, a.id, "yes", "tab");
  expect(consent.agreed("h1")).toBe(a.id);
  consent.use(a.id);
  expect(consent.agreed("h1")).toBeUndefined();
});

for (const app of ["wechat", "dingtalk"] as const) test(app + ": its own chat only tells, so a yes there starts no plugin run", async () => {
  asShipped = true;
  use(app);
  const { consent, a } = await run(TASKS.plain);
  await pass();
  expect(last()).toContain("Summarize notes");
  expect(last()).toContain(IN_APP.en);
  add("yes #1"); add("yes");
  await pass();
  expect(state(a).state).toBe("open");
  expect(consent.agreed("h1")).toBeUndefined();
});

test("only a clear answer is one", () => {
  expect(answerIn("同意 #3")).toEqual({ state: "yes", n: 3 });
  expect(answerIn("＃３ 不同意。")).toEqual({ state: "no", n: 3 });
  expect(answerIn("承認 2")).toEqual({ state: "yes", n: 2 });
  expect(answerIn("Sí #4")).toEqual({ state: "yes", n: 4 });
  expect(answerIn("#12 先改标题")).toEqual({ state: "words", n: 12, said: "先改标题" });
  for (const x of ["1", "#1", "好", "yes 1 2", "同意 1、2", "不", "yesterday", "同意书", "ok let me see", "#tag note"]) expect([x, answerIn(x)]).toEqual([x, undefined]);
});

test("the summary goes to the user's own chat once, the same text as on the Mac, and not while they are there", async () => {
  const { digest, note, setFree } = await import("../src/platforms/lark/oncall-mandate.ts"), { noticeOf } = await import("../src/platforms/lark/notify.ts");
  use("slack");
  setFree(main, true);
  note(main, OWNER, "Paused the export job", "Resume it");
  setSystemTime(Date.now() + 9 * 3_600_000 + 60_000);
  await digest(main);
  await pass(1_000); await pass();
  expect(rows).toHaveLength(1);
  expect(last()).toBe("Sessions did 1 thing by themselves and noted how to undo it. Nothing for you to do. Details: shikigami oncall mandate done");
  expect(noticeOf(main, "digest")!.text).toBe(last());
  here = true;
  main.set("digest-own", { text: "x", at: Date.now() });
  await pass();
  here = false;
  await pass();
  expect(rows).toHaveLength(1);
});

test("somebody without a Mac is not sent to the app", () => {
  for (const l of LOCALES) {
    expect(answerPlace("darwin")[l]).not.toContain("oncall answer");
    for (const os of ["linux", "win32"] as const) {
      expect(answerPlace(os)[l]).toContain("shikigami oncall answer");
      expect(answerPlace(os)[l]).not.toMatch(/Mac|App\b/);
      expect(stillOn(os)[l]("Slack")).toMatch(/shikigami oncall (pause|暂停)/);
    }
    // On a Mac nobody has to type a command.
    expect(stillOn("darwin")[l]("Slack")).not.toContain("shikigami oncall");
  }
});
