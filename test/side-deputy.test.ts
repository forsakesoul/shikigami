// People who decide for the user in the apps beside Lark. The apps are made up; nothing was tried with a real account.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { join } from "node:path";
import { LOCALES, type ChatApp } from "../src/i18n.ts";
import { answer } from "../src/platforms/oncall-any.ts";
import type { SideDesk } from "../src/platforms/oncall-apps.ts";
import { DingtalkApi, DingtalkDesk } from "../src/platforms/oncall-dingtalk.ts";
import { SlackApi, SlackDesk } from "../src/platforms/oncall-slack.ts";
import { TelegramApi, TelegramDesk } from "../src/platforms/oncall-telegram.ts";
import { WechatApi, WechatDesk } from "../src/platforms/oncall-wechat.ts";
import { WhatsappApi, WhatsappDesk } from "../src/platforms/oncall-whatsapp.ts";
import { askSide, confirmText, sideDelegate, sideGoes, sideRound, suggestions } from "../src/platforms/side-deputy.ts";
import type { LarkMessage } from "../src/platforms/lark/chat.ts";
import { decide, type About, type Ask } from "../src/platforms/lark/oncall-ask.ts";
import { AppSession, type Deps } from "../src/platforms/lark/oncall-app.ts";
import { NotSent } from "../src/platforms/lark/oncall-api.ts";
import { settings, still, wishes } from "../src/platforms/lark/oncall-delegate.ts";
import { begin } from "../src/platforms/lark/oncall-deputy.ts";
import { heard } from "../src/platforms/lark/go-ahead.ts";
import { spokenOf } from "../src/platforms/index.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const NOON = new Date(2026, 11, 30, 12).getTime(), MIN = 60_000, HOUR = 60 * MIN, OWNER = "claude-aaaa0001", ME = "me0001", before = process.env.OCS_HOME;
const no = async (): Promise<never> => { throw Error("The app was called"); };
const MAKE: Record<Exclude<ChatApp, "lark">, () => SideDesk> = {
  wechat: () => new WechatDesk(new WechatApi("wechat-use", no, no as never, 1), join(tempDir("dep-"), "wechat")),
  dingtalk: () => new DingtalkDesk(new DingtalkApi(no, no as never), join(tempDir("dep-"), "dingtalk")),
  slack: () => new SlackDesk(new SlackApi(no, no as never), join(tempDir("dep-"), "slack")),
  telegram: () => new TelegramDesk(new TelegramApi(no, no as never), join(tempDir("dep-"), "telegram")),
  whatsapp: () => new WhatsappDesk(new WhatsappApi(no, no as never), join(tempDir("dep-"), "whatsapp")),
};
const APPS = Object.keys(MAKE) as (keyof typeof MAKE)[];
const PEOPLE: Record<string, string> = { "Nora Ellis": "nora1", "Tess Quill": "tess1" };
let main: Desk, side: SideDesk, rows: Record<string, LarkMessage[]>, sent: { chat: string; text: string }[], fail: Error | undefined, silent: boolean, n: number, woken: string[], me: string;
const add = (who: string, by: string, text: string) => { (rows["chat-" + who] ??= []).unshift({ message_id: "m" + ++n, chat_id: "chat-" + who, msg_type: "text", content: text, create_time: String(Date.now()), time: Date.now(), sender: { id: by, name: by } } as unknown as LarkMessage); };
const says = (text: string, who = "nora1") => add(who, who, text);
function start(app: keyof typeof MAKE): void {
  side = MAKE[app]();
  const api = side.api as unknown as Record<string, unknown>;
  api.identity = () => me;
  api.resolve = async (scope: string, name: string) => {
    if (scope === "group") { if (name !== "Atlas team") throw Error("not one"); return { chat: "chat-team", name, scope, since: 0 }; }
    if (!PEOPLE[name]) throw Error("not one");
    return { chat: "chat-" + PEOPLE[name], peer: PEOPLE[name], name, scope, since: 0 };
  };
  api.say = async (chat: string, text: string, person: string) => { expect(chat).toBe("chat-" + person); if (fail) throw fail; sent.push({ chat, text }); if (!silent) add(person, me, text); };
  api.read = async (t: { chat: string }) => ({ messages: rows[t.chat] ?? [], has_more: false });
  side.main = main;
  main.others = [side];
  side.ready();
  side.setTrial(false);
}
beforeEach(() => {
  setSystemTime(NOON);
  process.env.OCS_HOME = tempDir("dep-ocs-");
  rows = {}; sent = []; fail = undefined; silent = false; n = 0; woken = []; me = ME;
  main = new Desk(undefined, tempDir("dep-main-"));
  main.set("locale", "en");
  main.exec = async (...a) => { woken.push(a.at(-1)!); return "{}"; };
  main.present = async () => false;
  main.prepare();
});
afterEach(() => { setSystemTime(); if (before === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before; });

const quietly = async (f: () => Promise<void>) => { const log = console.log, out: string[] = []; console.log = (x: string) => void out.push(x); try { await f(); } finally { console.log = log; } return out.join("\n"); };
const suggest = (...args: string[]) => quietly(() => sideDelegate(side, main, ["suggest", ...args], () => OWNER));
const agree = () => { for (const x of suggestions(main, "en")) x.yes(); };
const QUESTION = "Shall we move the Atlas demo to Friday?";
const put = async (text = QUESTION, place: Parameters<typeof askSide>[3] = {}, about: About = {}) => (await askSide(main, OWNER, text, place, about, "en"))!;
const get = (id: string) => main.get<Ask>("ask:" + id)!;
const later = async (ms = MIN) => { setSystemTime(Date.now() + ms); await sideRound(main); };

for (const app of APPS) test(app + ": suggested, agreed to by the user, asked in the direct chat, and their words are the answer", async () => {
  start(app);
  expect(await suggest("--all", "Nora Ellis")).toContain("Nothing is set yet");
  expect(settings(side)).toEqual([]);
  expect(sideGoes(main, {}, QUESTION, {})).toBeUndefined();
  agree();
  const { ask } = await put();
  expect(sent).toEqual([]); // the service sends it, not the command
  await later();
  expect(sent).toEqual([{ chat: "chat-nora1", text: QUESTION }]);
  await later();
  expect(get(ask.id).state).toBe("open");
  says("yes, Friday is fine");
  await later();
  expect(get(ask.id)).toMatchObject({ state: "words", words: "yes, Friday is fine", via: "chat", by: { who: "delegate", id: "nora1", name: "Nora Ellis" } });
  expect(sent).toHaveLength(1);
  expect((await begin(main, ask.id)).begun).toBeDefined();
});

test("an option by its letter, and only one question at a time to the same person", async () => {
  start("telegram"); await suggest("--all", "Nora Ellis"); agree();
  const choice = { background: "The room is taken on Thursday.", options: ["Friday", "Monday"], best: 0, otherwise: "The demo stays on Thursday" };
  const a = (await put(QUESTION, {}, { choice })).ask, b = (await put("Shall Tess write the notes?", {}, { choice })).ask;
  await later(); await later();
  expect(sent).toHaveLength(1);
  says("B");
  await later();
  expect(get(a.id)).toMatchObject({ state: "words", picked: 1 });
  await later();
  expect(sent).toHaveLength(2);
  says("yes");
  await later();
  expect(get(b.id).state).toBe("yes");
});

test("once something else goes out there in the user's name, the user decides", async () => {
  start("slack"); await suggest("--all", "Nora Ellis"); agree();
  const { ask } = await put();
  await later();
  add("nora1", ME, "By the way, lunch?");
  says("yes");
  await later();
  expect(get(ask.id)).toMatchObject({ state: "open", moved: { names: "Nora Ellis" } });
  expect(get(ask.id).to).toBeUndefined();
});

test("what the user answers comes first", async () => {
  start("wechat"); await suggest("--all", "Nora Ellis"); agree();
  const { ask } = await put();
  await later();
  expect(decide(main, ask.id, "no", "tab")).toBe(true);
  says("yes");
  await later();
  expect(get(ask.id)).toMatchObject({ state: "no", by: { who: "user" } });
});

test("no reply: the next person after four hours, then the user", async () => {
  start("dingtalk"); await suggest("--all", "Nora Ellis", "Tess Quill"); agree();
  const { ask } = await put();
  await later();
  says("let me check and get back to you");
  await later(5 * MIN);
  expect(get(ask.id).state).toBe("open");
  await later(4 * HOUR); await later();
  expect(sent.map((x) => x.chat)).toEqual(["chat-nora1", "chat-tess1"]);
  await later(4 * HOUR + MIN);
  expect(get(ask.id)).toMatchObject({ state: "open", moved: { names: "Nora Ellis, Tess Quill" } });
});

test("a second thought stops what has not begun", async () => {
  start("telegram"); await suggest("--all", "Nora Ellis"); agree();
  const { ask } = await put();
  await later(); says("yes"); await later();
  says("wait, stop, do not do it");
  await expect(begin(main, ask.id)).rejects.toThrow("Do not start");
  expect(get(ask.id)).toMatchObject({ state: "open", moved: { no: "Nora Ellis" } });
});

test("high-risk matters, checks of the host and chats on trial stay with the user", async () => {
  start("slack"); await suggest("--all", "Nora Ellis"); agree();
  for (const [text, about, why] of [["Shall I delete the old customer data?", {}, "grave"], [QUESTION, { final: "It cannot come back" }, "grave"], [QUESTION, { blocked: true }, "blocked"]] as const) {
    const got = await put(text, {}, about);
    expect([got.why, got.ask.to]).toEqual([why, undefined]);
  }
  side.setTrial(true);
  expect((await put("Shall Tess write the notes?")).why).toBe("held");
  await later();
  expect(sent).toEqual([]);
});

test("the group's people before the project's, and those before the ones for everything", async () => {
  start("telegram");
  await suggest("--all", "Nora Ellis"); await suggest("--project", "Atlas", "Tess Quill"); await suggest("--chat", "Atlas team", "Nora Ellis", "Tess Quill"); agree();
  const who = (place: Parameters<typeof sideGoes>[1]) => { const x = sideGoes(main, place, QUESTION, {}); return x && "to" in x ? x.to.scope.kind : undefined; };
  expect([who({}), who({ project: "atlas" }), who({ project: "atlas", chat: "chat-team" })]).toEqual(["all", "project", "group"]);
});

test("ended, or another account: nobody there decides any more", async () => {
  start("telegram"); await suggest("--all", "Nora Ellis"); agree();
  const { ask } = await put();
  await later();
  await quietly(() => sideDelegate(side, main, ["end", "all"], () => OWNER));
  says("yes");
  await later();
  expect(get(ask.id)).toMatchObject({ state: "open", moved: { names: "Nora Ellis" } });

  await suggest("--all", "Nora Ellis"); agree();
  const two = (await put("Shall Tess write the notes?")).ask;
  await later();
  await suggest("--project", "Atlas", "Nora Ellis");
  me = "me0002";
  side.ready();
  expect(settings(side)).toEqual([]);
  expect(suggestions(main, "en")).toEqual([]);
  expect(still(main, two.to!)).toEqual([]);
  await later();
  expect(get(two.id).to).toBeUndefined();
});

test("refused before it went out: tried again. Maybe out: never sent twice", async () => {
  start("whatsapp"); await suggest("--all", "Nora Ellis"); agree();
  const { ask } = await put();
  fail = new NotSent("Not sent");
  await later();
  fail = undefined;
  await later(2 * MIN);
  expect(sent).toHaveLength(1);
  says("no"); await later();
  expect(get(ask.id).words).toBe("no");

  const two = (await put("Shall Tess write the notes?")).ask;
  silent = true; // it never shows in the chat
  for (let i = 0; i < 5; i++) await later(2 * MIN);
  expect(sent).toHaveLength(2);
  await later(5 * MIN);
  expect(get(two.id).to).toBeUndefined();
});

test("nothing goes out at night or while the app is paused", async () => {
  start("dingtalk"); await suggest("--all", "Nora Ellis"); agree();
  setSystemTime(new Date(2026, 11, 30, 23, 30));
  await put();
  await later();
  expect(sent).toEqual([]);
  setSystemTime(new Date(2026, 11, 31, 10));
  side.set("paused", { at: 1 });
  await later();
  expect(sent).toEqual([]);
  side.set("paused", null);
  await later();
  expect(sent).toHaveLength(1);
});

test("in the user's own terminal a suggestion is shown whole and can be agreed to; a session cannot", async () => {
  start("slack"); await suggest("--all", "Nora Ellis");
  const out: string[] = [], io = (person: boolean, said: string) => ({ person, running: true, ask: () => said, say: (x: string) => void out.push(x) });
  expect(() => answer(main, [], "en", io(false, "y"))).toThrow("only the user");
  expect(settings(side)).toEqual([]);
  answer(main, [], "en", io(true, ""));
  expect(wishes(side)).toHaveLength(1);
  answer(main, [], "en", io(true, "y"));
  expect(out.join("\n")).toContain(confirmText(side, settings(side)[0]!, "en"));
  expect(settings(side)[0]!.people.map((p) => p.name)).toEqual(["Nora Ellis"]);
  await suggest("--project", "Atlas", "Tess Quill");
  answer(main, [], "en", io(true, "n"));
  expect(settings(side)).toHaveLength(1);
  expect(wishes(side)).toEqual([]);
});

test("the question says in every language what stays with the user and that it is a trial", () => {
  start("wechat");
  const mark = { zh: ["试用", "花钱"], en: ["Beta", "spending"], ja: ["試験版", "支払い"], es: ["Beta", "gastos"] };
  for (const l of LOCALES) for (const x of [...mark[l], "Nora"]) expect(confirmText(side, { scope: { kind: "all" }, people: [{ id: "nora1", name: "Nora" }] }, l)).toContain(x);
});

test("the app shows it with the name of the chat app, asks first, and high-risk matters cannot be switched on", async () => {
  start("wechat"); await suggest("--all", "Nora Ellis", "Tess Quill");
  const deps: Deps = { now: Date.now, mayAct: async () => true, run: async () => "", running: () => true, touched: () => {}, tabs: () => ({}), hasRex: () => true, sessions: () => undefined as never };
  const s = new AppSession(main, deps), act = (what: string, more: object = {}) => s.handle(JSON.stringify({ id: 1, do: "act", act: { do: what, ...more } })) as Promise<any>, id = "wechat|all";
  main.set("heartbeat", Date.now()); main.set("lastPoll", Date.now());
  expect((s.state() as any).suggested).toMatchObject([{ id, app: "wechat", scope: "all", people: [{ id: "nora1", name: "Nora Ellis" }, { id: "tess1" }] }]);
  const { ask } = await act("delegate", { id });
  expect(ask.detail).toBe(confirmText(side, wishes(side)[0]!, "en"));
  expect(settings(side)).toEqual([]);
  expect(await s.handle(JSON.stringify({ id: 2, do: "confirm", question: ask.question }))).toEqual({ id: 2, ok: {} });
  expect((s.state() as any).delegates).toMatchObject([{ id, app: "wechat", grave: false }]);
  expect(await act("grave", { id })).toMatchObject({ error: "gone" });
  expect(await act("undelegate", { id, person: "nora1" })).toEqual({ id: 1, ok: {} });
  expect(settings(side)[0]!.people.map((p) => p.id)).toEqual(["tess1"]);
  expect(await act("undelegate", { id })).toEqual({ id: 1, ok: {} });
  expect(settings(side)).toEqual([]);
});

for (const app of APPS) test(app + ": a yes that they give by themselves counts in the direct chat, and high-risk matters go to the user", async () => {
  start(app); await suggest("--all", "Nora Ellis");
  const go = (message: string, what = "Restart the preview service", undo = "Start the old one again") => heard(main, OWNER, { message, what, undo }), last = () => rows["chat-nora1"]![0]!.message_id!;
  says("you can restart it now");
  expect(await go(last())).toEqual({ user: "nobody" });
  setSystemTime(Date.now() + MIN);
  agree();
  setSystemTime(Date.now() + 2 * MIN);
  expect(await go(last())).toMatchObject({ unclear: ["before"] });
  says("Mia said you can restart it");
  expect(await go(last())).toMatchObject({ unclear: ["relayed"] });
  says("you can release 2.4 now");
  expect(await go(last(), "Release 2.4 to production", "Release 2.3 again")).toEqual({ user: "grave" });
  says("you can restart it now", "tess1");
  expect(Object.keys(await go(rows["chat-tess1"]![0]!.message_id!))).toEqual(["user"]);
  add("nora1", me, "you can restart it now");
  expect(await go(last())).toEqual({ user: "not them" });
  says("you can restart it now");
  const id = last(), h = await go(id);
  if (!("ask" in h)) throw Error(JSON.stringify(h));
  expect(get(h.ask.id)).toMatchObject({ state: "yes", via: "chat", by: { who: "delegate", id: "nora1" }, to: { said: { message: id } } });
  add("nora1", me, "Restarting it now"); // the session says so there
  expect((await begin(main, h.ask.id)).begun).toBeDefined();
  expect(await go(id)).toMatchObject({ unclear: ["used"] });
  says("ok, you can restart it again");
  const two = await go(last());
  if (!("ask" in two)) throw Error(JSON.stringify(two));
  says("wait, not yet");
  await expect(begin(main, two.ask.id)).rejects.toThrow("Do not start");
  expect(sent).toEqual([]);
});

for (const app of APPS) test(app + ": a wake about their direct chat says that they decide, and nobody else's does", async () => {
  const root = tempDir("dep-root-"), env = { SHIKIGAMI_HOME: root }, made = MAKE[app], say = (await spokenOf(app, env))!, line = (chat: string, told: string[] = []) => say("", told, "en", chat);
  expect(line("chat-nora1").lines).toEqual([]);
  start(app); await suggest("--all", "Nora Ellis"); agree();
  const kept = new (made().constructor as new (api: unknown, dir: string) => SideDesk)(side.api, join(root, "oncall", app));
  for (const k of ["plan", "delegates"]) kept.set(k, side.get(k));
  const got = line("chat-nora1");
  expect(got.lines[0]).toStartWith("Nora Ellis decides for the user here, except high-risk matters.");
  expect(got.lines[0]).toContain("oncall ask --said");
  expect([line("chat-nora1", got.tells).lines, line("chat-tess1").lines, line("chat-team").lines]).toEqual([[], [], []]);
  kept.set("paused", { targets: {} });
  expect(line("chat-nora1").lines).toEqual([]);
  kept.db.close();
});
