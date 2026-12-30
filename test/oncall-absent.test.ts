import { expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { pollMenu } from "../src/platforms/lark/oncall-menu.ts";
import { remind, roster } from "../src/platforms/lark/oncall-absent.ts";
import { hasId } from "../src/platforms/lark/no-ids.ts";
import { joinParty, party, transferParty, wantsAnswer } from "../src/platforms/lark/party/party.ts";
import type { Locale } from "../src/i18n.ts";
import { readState, updateState } from "../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const ME = "ou_me000001", LIN = "ou_lin00001", GROUP = "oc_group00001", OLD = "claude-00000001", NEW = "claude-00000002", BUSY = "claude-00000003", MIN = 60_000;
const NOON = new Date(2027, 0, 5, 12, 0).getTime();

function setup(over: { direct?: boolean; title?: string; lang?: Locale } = {}) {
  const env = { OCS_HOME: tempDir("absent-ocs-") }, root = tempDir("absent-projects-");
  const place = (name: string) => { const dir = join(root, name); mkdirSync(dir, { recursive: true }); return dir; };
  const entry = (id: string, project: string, more = {}) => ({ kind: "claude", id, name: "s-" + id.slice(-1), project, cwd: place(project), status: "idle", capabilities: { wake: "available" }, ...more });
  joinParty({ chat: GROUP, owner: OLD, cursor: 7, tenant: null, title: over.direct ? undefined : over.title ?? "登录联调", keep: true, mentionOnly: true }, env);
  const api = new OncallApi(ME), sent: string[] = [], chat: object[] = [], dms: string[][] = [], opened: string[] = [];
  api.identity = () => ME;
  let buttons: string[] = [], id = 0, reads = 0, clock = NOON;
  api.get = async (...args: string[]) => {
    if (args[1] === "+messages-send") { buttons = []; sent.push(args[args.indexOf("--text") + 1]!); return { message_id: "om_" + ++id }; }
    if (args[1] === "+chat-messages-list") { reads++; return { messages: [...chat].reverse(), has_more: false }; }
    if (args[1] === "chats") return over.direct ? { chat_mode: "p2p", name: "" } : { chat_mode: "group", name: over.title ?? "登录联调" };
    if (args[2] === "create") { const rt = JSON.parse(args.at(-1)!).reaction_type; buttons.push(rt.emoji_type); return { operator: { operator_id: ME }, reaction_type: rt }; }
    if (args[2] === "list") return { has_more: false, items: buttons.map((emoji_type) => ({ operator: { operator_id: ME, operator_type: "user" }, reaction_type: { emoji_type } })) };
    return {};
  };
  const desk = new Desk(api, tempDir("absent-desk-"), {
    members: () => party(readState(env)).members, leave: () => false,
    transfer: (c, owner, to) => transferParty(c, owner, to, env),
    cursor: (c) => party(readState(env)).cursors[c], wants: (c, m, me, direct) => wantsAnswer(readState(env), c, m, me, direct),
  });
  desk.set("plan", { owner: ME, epoch: "one", allSince: 0, targets: {}, excluded: [] });
  desk.set("locale", over.lang ?? "zh");
  desk.wake = () => readState(env);
  desk.workOf = (owner) => (owner === OLD ? "修登录页的跳转" : owner === NEW ? "官网改版" : "");
  desk.exec = async (...args) => { dms.push(args); return "{}"; };
  desk.reopen = { can: () => false, open: async (owner) => { opened.push(owner); return null; } };
  let entries: object[] | null = [entry(OLD, "app")];
  desk.sessions = async () => (entries ? roster({ entries }) : null);
  return {
    env, desk, sent, dms, opened, entry, reads: () => reads, buttons: () => buttons,
    roster: (...e: object[]) => { entries = e; }, unknown: () => { entries = null; },
    minutes: async (n: number) => { for (let i = 0; i < n; i++) await remind(desk, (clock += MIN)); },
    /** Somebody writes; the poller has read it. */
    say: (from: string, content: string, more: object = {}) => {
      const pos = 8 + chat.length, at = new Date(clock), two = (n: number) => String(n).padStart(2, "0");
      chat.push({ message_id: "om_said" + pos, chat_id: GROUP, msg_type: "text", content, message_position: String(pos), create_time: at.getFullYear() + "-" + two(at.getMonth() + 1) + "-" + two(at.getDate()) + " " + two(at.getHours()) + ":" + two(at.getMinutes()), sender: { id: from, name: from === LIN ? "林知夏" : from === ME ? "leo" : "周行", sender_type: "user" }, ...more });
      updateState(env, (s) => { party(s).cursors[GROUP] = pos; });
    },
    tap: async (icon: string) => { expect(buttons).toContain(icon); buttons = buttons.filter((x) => x !== icon); await pollMenu(desk); },
    owner: () => party(readState(env)).members[0]!.owner,
  };
}
const toMe = { mentions: [{ id: ME, name: "leo" }] };

test("nobody waits: a closed session stays closed, and the user hears nothing", async () => {
  const s = setup();
  s.desk.reopen.can = () => true;
  await s.minutes(2);
  s.roster(s.entry(NEW, "app"));
  await s.minutes(90);
  s.say("ou_zhou0001", "中午吃什么"); // others among themselves
  s.say(LIN, "收到", toMe);
  await s.minutes(24 * 60);
  expect([s.sent, s.dms, s.opened, s.owner()]).toEqual([[], [], [], OLD]);
  expect(s.reads()).toBeLessThan(4); // only when something was written
  s.desk.db.close();
}, 30_000); // days, minute by minute: slow on a small runner

test("somebody waits: the same session is opened again and is told what came, once it runs", async () => {
  const s = setup();
  s.desk.reopen = { can: () => true, open: async (owner) => { s.opened.push(owner); return "block:1"; } };
  await s.minutes(2);
  s.roster(s.entry(NEW, "app"));
  await s.minutes(10);
  s.say(LIN, "登录页还跳错吗", toMe);
  await s.minutes(2);
  expect(s.opened).toEqual([OLD]);
  expect(s.dms).toEqual([]);
  s.roster(s.entry(OLD, "app"));
  await s.minutes(3);
  expect(s.dms).toHaveLength(1);
  expect(s.dms[0]).toContain(OLD);
  expect(s.dms[0]!.at(-1)).toContain("om_said8");
  expect([s.sent, s.owner()]).toEqual([[], OLD]);
  s.desk.db.close();
});

test("it cannot be opened again: a free session of the same project takes over, without a question", async () => {
  const s = setup();
  s.desk.reopen.can = () => true; // and fails
  await s.minutes(2);
  s.roster(s.entry("claude-00000004", "site"), s.entry(BUSY, "app", { status: "busy" }), s.entry(NEW, "app"));
  s.say(LIN, "登录页还跳错吗", toMe);
  await s.minutes(5);
  expect(s.opened).toEqual([OLD]);
  expect(s.owner()).toBe(NEW);
  expect(s.dms).toHaveLength(1);
  expect(s.dms[0]).toContain(NEW);
  await s.minutes(60);
  expect([s.sent, s.dms.length]).toEqual([[], 1]);
  s.desk.db.close();
});

test("nothing works and somebody waits: one question that says who, where and what, with two answers", async () => {
  const s = setup({ direct: true });
  await s.minutes(2);
  s.roster(s.entry(NEW, "site"));
  s.say(LIN, "在吗");
  s.say(LIN, "登录页还跳错吗？ https://example.com/a");
  await s.minutes(4);
  expect(s.sent).toEqual([]); // the user may be answering
  await s.minutes(30);
  expect(s.sent).toHaveLength(1);
  expect(s.sent[0]).toBe("林知夏 在私聊里等你回话：\n12:02 林知夏：「登录页还跳错吗？」\n（一共 2 条没回，这是最近一条）\n\n原来替你跟这个聊天的 AI 会话关了，没能重新打开。它当时在做：修登录页的跳转。\n\n点下方对应表情选择，选中后表情会消失\n🔥  让会话「官网改版」接着回\n👋  我自己回，这个聊天不用再提醒");
  expect(s.sent[0]).not.toContain("群");
  expect(s.buttons()).toEqual(["Fire", "WAVE"]);
  await s.tap("Fire");
  expect(s.owner()).toBe(NEW);
  expect(s.dms[0]).toContain(NEW);
  expect(s.sent.at(-1)).toContain("已经交给会话「官网改版」");
  s.desk.db.close();
});

test("a group, no session at all, and “I will answer” ends it", async () => {
  const s = setup();
  await s.minutes(2);
  s.roster();
  s.say(LIN, '<at user_id="' + ME + '">leo</at> 看下 oc_other00009 这个群', toMe);
  await s.minutes(8);
  expect(s.sent).toHaveLength(1);
  expect(s.sent[0]).toContain("群「登录联调」里有人等你回话：\n12:02 林知夏：「@leo 看下 一个聊天 这个群」");
  expect(s.sent[0]).toContain("现在也没有别的会话能接。在 app 里开一个会话，它会自动接着跟。");
  expect(s.buttons()).toEqual(["Fire", "WAVE"]);
  await s.tap("Fire"); // still none: asked again
  expect(s.sent).toHaveLength(2);
  expect(s.sent[1]).toContain("林知夏：「@leo 看下 一个聊天 这个群」");
  await s.tap("WAVE");
  const n = s.sent.length;
  s.say(LIN, "人呢", toMe);
  await s.minutes(26 * 60);
  expect(s.sent).toHaveLength(n);
  s.desk.db.close();
}, 30_000); // days, minute by minute: slow on a small runner

test("“look again” finds a session of the project that was opened meanwhile", async () => {
  const s = setup();
  await s.minutes(2);
  s.roster();
  s.say(LIN, "在吗", toMe);
  await s.minutes(8);
  s.roster(s.entry(NEW, "app"));
  await s.tap("Fire");
  expect(s.owner()).toBe(NEW);
  expect(s.sent.at(-1)).toContain("已经交给会话「官网改版」");
  // A question sent before an update has choices that are gone.
  s.desk.set("menu", { id: "om_old", owner: ME, epoch: "one", lang: "zh", at: Date.now(), options: [["Fire", "", { kind: "reopen", group: { chat: GROUP, owner: NEW, name: "" } }], ["WAVE", "", { kind: "leave", group: { chat: GROUP, owner: NEW, name: "" } }]] });
  await s.tap("WAVE").catch(() => {});
  expect(s.owner()).toBe(NEW);
  s.desk.db.close();
});

test("answered, paused, covered by on-call, on another computer or not known: left alone", async () => {
  const quiet = async (then: (s: ReturnType<typeof setup>) => void) => { const s = setup(); await s.minutes(2); s.roster(); s.say(LIN, "在吗", toMe); then(s); await s.minutes(40); const out = [s.sent.length, s.dms.length]; s.desk.db.close(); return out; };
  expect(await quiet(() => {})).toEqual([1, 0]);
  expect(await quiet((s) => { s.say(ME, "在"); })).toEqual([0, 0]);
  expect(await quiet((s) => { s.desk.set("plan", { ...s.desk.plan(), excluded: [GROUP] }); })).toEqual([0, 0]);
  expect(await quiet((s) => { s.desk.set("plan", { ...s.desk.plan(), targets: { [GROUP]: { scope: "group", name: "登录联调", chat: GROUP, since: 1 } } }); })).toEqual([0, 0]);
  expect(await quiet((s) => { transferParty(GROUP, OLD, OLD + "@studio", s.env); })).toEqual([0, 0]);
  expect(await quiet((s) => { s.unknown(); })).toEqual([0, 0]);
});

test("in every language, without a word that only programs know", async () => {
  for (const lang of ["zh", "en", "ja", "es"] as const) for (const direct of [true, false]) for (const other of [true, false]) {
    const s = setup({ direct, lang, title: GROUP });
    await s.minutes(2);
    s.roster(...(other ? [s.entry(BUSY, "site", { name: BUSY })] : []));
    s.say(LIN, "看下 " + OLD, toMe);
    await s.minutes(8);
    if (process.env.SHOW) console.log("== " + lang + "\n" + s.sent[0]);
    expect(s.sent).toHaveLength(1);
    expect([s.sent[0], hasId(s.sent[0]!)]).toEqual([s.sent[0], false]);
    expect(s.sent[0]).not.toMatch(/「一个聊天」|“a chat”|会话「一个会话」/);
    s.desk.db.close();
  }
});
