// Somebody who decides for the user says so by themselves (#763). The first part is about words, the second about whose they are.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { join } from "node:path";
import { Database } from "bun:sqlite";
import { heard, unfit, type Unfit } from "../src/platforms/lark/go-ahead.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { type Ask } from "../src/platforms/lark/oncall-ask.ts";
import { decidesHere, setDelegates, setGrave, settingOf, suggest } from "../src/platforms/lark/oncall-delegate.ts";
import { askThem, begin, pollDelegates } from "../src/platforms/lark/oncall-deputy.ts";
import { changeMind, lately, seen } from "../src/platforms/lark/leave-back.ts";
import { card, ownSaid, plan, setOwn, withLeave } from "../src/platforms/lark/own-leave.ts";
import { oncall } from "../src/platforms/lark/oncall-cli.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { LOCALES } from "../src/i18n.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const SHIP = "把 2.4 发到生产", SHIP_EN = "Release 2.4 to production";
test("a plain yes that names the work", () => {
  for (const [said, what] of [
    ["小林啊可以发版", SHIP], ["可以发版了", SHIP], ["发吧", SHIP], ["2.4 可以上线", SHIP], ["没问题，直接发生产", SHIP], ["好的，发版吧", SHIP], ["不用等我，发吧", SHIP], ["行，发", SHIP], ["可以合并了", "合并登录页的改动"], ["测试页可以重启", "重启测试页的服务"],
    ["You can release 2.4 now", SHIP_EN], ["go ahead and ship it", SHIP_EN], ["ok, deploy", SHIP_EN], ["Ship it", SHIP_EN], ["Sure, merge it", "Merge the login page change"],
    ["リリースしていいです", "2.4 を本番にリリース"], ["デプロイお願いします", "2.4 を本番にデプロイ"], ["Puedes publicar la 2.4", "Publicar la 2.4 en producción"], ["Adelante, publica", "Publicar la 2.4 en producción"],
  ] as const) expect([said, unfit(said, what)]).toEqual([said, []]);
});
test("whatever else it is, is no yes", () => {
  const no: Record<Exclude<Unfit, "other" | "test" | "long">, string[]> = {
    question: ["可以发版吗", "可以发版？", "能不能发版", "谁可以发版", "什么时候可以发版", "发版了没有", "是不是可以发版了", "Can we release now?", "should we ship it", "リリースしていいですか", "¿Puedes publicar?"],
    no: ["先别发版", "不可以发版", "不能发版", "等等，先不发版", "发版不行", "don't release yet", "wait, you can release later", "まだリリースしないで、待って", "No publiques, espera"],
    relayed: ["老王说可以发版", "听说可以发版了", "他说直接发版就行", "Mia said you can release", "I heard you can ship it", "田中さんがリリースしていいと言っていました", "Ana dijo que puedes publicar"],
    quoted: ["「可以发版」", "他回的是“可以发版”", '"you can release now"', "> 可以发版\n看到了"],
    joke: ["可以发版哈哈哈", "可以发版[狗头]", "直接发版吧，开玩笑的", "你可以发版了😂", "just ship it lol", "you can release now, just kidding", "リリースしていいよ（笑）", "Puedes publicar jajaja"],
    supposed: ["假如可以发版就好了", "应该可以发版", "可能可以发版了", "原则上可以发版", "以后你们都可以直接发版", "可以发版的人只有我", "You could release it", "maybe you can ship it", "I think you can release", "you can always release", "たぶんリリースしていいです", "Quizá puedes publicar"],
    past: ["昨天可以发版", "上次可以发版", "yesterday you can release", "前回はリリースしていいです", "Ayer puedes publicar"],
    condition: ["测完没问题就发版吧", "如果测试过了可以发版", "明天可以发版", "等测试跑完就可以发版", "you can release if the tests pass", "ship it after lunch", "Once QA is done you can release", "テストが通ったらリリースしていいです", "Puedes publicar cuando pasen las pruebas"],
    unsaid: ["发版的单子我看了", "2.4 上线的文档在这里", "The release notes are here", "本番リリースの資料です", "Las notas de la publicación"],
  };
  for (const [is, list] of Object.entries(no)) for (const said of list) expect([said, unfit(said, /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(said) ? "2.4 を本番にリリース" : /\p{Script=Han}/u.test(said) ? SHIP : /public/i.test(said) ? "Publicar la 2.4 en producción" : SHIP_EN).includes(is as Unfit)]).toEqual([said, true]);
  expect(unfit("可以发版。" + "这次改的东西比较多".repeat(30), SHIP)).toContain("long");
});
test("it covers no more than it names", () => {
  for (const [said, what] of [["可以发版", "发 2.4 到生产，并删掉旧表"], ["可以合并了", SHIP], ["2.3 可以发版", SHIP], ["可以", SHIP], ["好的，订餐吧", SHIP], ["You can release 2.3", SHIP_EN], ["ok", SHIP_EN], ["可以重启", "清空生产的缓存"], ["可以改配置", "改线上的 nginx 配置"]] as const) expect([said, unfit(said, what).includes("other")]).toEqual([said, true]);
  for (const said of ["测试环境可以发版了", "可以发到测试环境"]) expect(unfit(said, SHIP)).toContain("test");
  expect(unfit("you can release to staging", SHIP_EN)).toContain("test");
  expect(unfit("测试环境可以发版了", "把 2.4 发到测试环境")).toEqual([]);
});

const ME = "ou_me", KIT = "ou_kit", UMA = "ou_uma", G = "oc_team", OTHER = "oc_other", S = "claude-aaaa0001", MIN = 60_000, HOUR = 60 * MIN, UNDO = "发回 2.3";
const names: Record<string, string> = { [ME]: "Remo Vale", [KIT]: "Kit", [UMA]: "Uma" }, dm = (id: string) => "oc_dm_" + id.slice(3);
type Msg = { message_id: string; chat_id: string; sender: { id: string; sender_type: string; is_agent?: boolean }; msg_type: string; content: string; reply_to?: string; create_time: string; deleted?: boolean; updated?: boolean; mentions?: { id: string }[] };
let api: OncallApi, desk: Desk, chat: Msg[], woken: string[], home: string;
const before = process.env.OCS_HOME;
const pad = (n: number) => String(n).padStart(2, "0"), clock = () => { const d = new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes()); };
const write = (by: string, content: string, more: Partial<Msg> = {}): string => { const id = "om_" + (chat.length + 1); chat.push({ message_id: id, chat_id: G, sender: { id: by, sender_type: "user" }, msg_type: "text", content, create_time: clock(), ...more }); return id; };
const later = (ms: number) => setSystemTime(new Date(Date.now() + ms));
const stored = (id: string) => desk.get<Ask>("ask:" + id)!;
beforeEach(() => {
  setSystemTime(new Date(2026, 11, 24, 10));
  process.env.OCS_HOME = tempDir("go-ocs-");
  chat = []; woken = []; home = tempDir("go-");
  api = new OncallApi(ME);
  api.identity = () => ME;
  api.self = async () => [] as never;
  api.get = async (...args: string[]) => {
    const flag = (f: string) => args[args.indexOf(f) + 1]!, params = () => JSON.parse(flag("--params"));
    switch (args[1]) {
      case "+search-user": return { users: flag("--user-ids").split(",").filter((x) => names[x]).map((x) => ({ open_id: x, localized_name: names[x], p2p_chat_id: dm(x) })) };
      case "chat.members": return { items: Object.keys(names).map((x) => ({ member_id: x, name: names[x] })), has_more: false };
      case "freebusys": return { freebusy_list: [] };
      case "chats": return params().chat_id.startsWith("oc_dm_") ? { name: "", chat_mode: "p2p" } : { name: "Layout team", chat_mode: "group" };
      case "+messages-mget": return { messages: chat.filter((m) => flag("--message-ids").split(",").includes(m.message_id)) };
      case "+chat-messages-list": return { messages: chat.filter((m) => m.chat_id === flag("--chat-id")) };
      case "+threads-messages-list": return { messages: [] };
      case "reactions": return { items: [] };
    }
    if (args.includes("--user-id") && flag("--user-id") === ME) return { message_id: "om_self" };
    const to = args.includes("--chat-id") ? flag("--chat-id") : chat.find((m) => m.message_id === flag("--message-id"))!.chat_id;
    return { message_id: write(ME, JSON.parse(flag("--content")).text, { chat_id: to, ...(args.includes("--message-id") ? { reply_to: flag("--message-id") } : {}) }), chat_id: to };
  };
  desk = new Desk(api, join(home, "oncall"));
  desk.set("plan", { owner: ME, epoch: "one", allSince: 0, targets: {}, excluded: [] });
  desk.set("locale", "zh");
  desk.exec = async (...c) => { if (c[0] === "ocs") { woken.push(c.at(-1)!); return '{"stored":true,"wake":"delivered","exit":0}'; } return ""; };
});
afterEach(() => { setSystemTime(); desk.db.close(); if (before === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before; });
const set = async (where: Parameters<typeof suggest>[2], ids: string[], grave = true) => { const w = await suggest(desk, S, where, ids); setDelegates(desk, w.key, w.at); if (grave) setGrave(desk, w.key, settingOf(desk, w.key)!.at, true); later(2 * MIN); return w.key; };
const go = (message: string, more: Partial<Parameters<typeof heard>[2]> = {}) => heard(desk, S, { message, what: SHIP, undo: UNDO, ...more });
const agreed = async (message: string, more: Partial<Parameters<typeof heard>[2]> = {}): Promise<Ask> => { const h = await go(message, more); if (!("ask" in h)) throw Error(JSON.stringify(h)); return h.ask; };

test("a delegate cannot replace a pending website verification with matching text", async () => {
  await set({ chat: G }, [KIT]);
  const a: Ask = { id: "verify", owner: S, text: SHIP, at: Date.now(), state: "open", verification: { tab: "example", origin: "https://example.com" } };
  desk.set("ask:" + a.id, a);
  expect(await go(write(KIT, "可以发版"))).toEqual({ user: "not them" });
  expect(stored(a.id)).toEqual(a);
});
test("the person who decides says so: it is a yes, on record with their words and the way back, and it is used once", async () => {
  await set({ chat: G }, [KIT]);
  const id = write(KIT, "小林啊可以发版"), said = Math.floor(Date.now() / MIN) * MIN;
  later(3 * MIN); // the wake waited for others who write there
  const a = await agreed(id);
  expect(a).toMatchObject({ state: "yes", owner: S, text: SHIP, told: true, by: { who: "delegate", id: KIT, name: "Kit" }, to: { grave: true, chat: G, said: { message: id, text: "小林啊可以发版", undo: UNDO } } });
  expect((await begin(desk, a.id)).begun).toBeNumber();
  expect(await go(id)).toMatchObject({ unclear: ["used"] });
  expect(lately(desk)).toMatchObject([{ who: "Kit", at: said, said: "小林啊可以发版", unasked: true, undo: UNDO, begun: true, change: true }]);
  // The user thinks otherwise, also after it began.
  expect(changeMind(desk, a.id)).toBe(true);
  expect(stored(a.id)).toMatchObject({ state: "no", by: { who: "user" }, told: false });
  seen(desk);
  expect(lately(desk)).toEqual([]);
});
test("only the account that was set, only there, only since then, and high-risk only with the switch", async () => {
  const early = write(KIT, "可以发版"), key = await set({ chat: G }, [KIT], false), id = write(KIT, "可以发版");
  expect(await go(id)).toEqual({ user: "grave" });
  later(MIN);
  setGrave(desk, key, settingOf(desk, key)!.at, true);
  later(2 * MIN);
  expect(await go(id)).toMatchObject({ unclear: ["before"] }); // said before high-risk matters were theirs
  expect(await go(early)).toMatchObject({ unclear: ["before"] });
  names["ou_fake"] = "Kit";
  expect(await go(write("ou_fake", "可以发版"))).toEqual({ user: "not them" });
  expect(await go(write(ME, "可以发版"))).toEqual({ user: "not them" });
  expect(await go(write(KIT, "可以发版", { chat_id: OTHER }))).toEqual({ user: "nobody" });
  expect(await go(write(KIT, "可以发版", { chat_id: dm(KIT) }))).toEqual({ user: "nobody" });
  await agreed(write(KIT, "可以发版"));
});
test("a message that is not plainly theirs", async () => {
  await set({ chat: G }, [KIT]);
  const others = write(UMA, "我的游戏能发版吗"), ours = write(ME, "2.4 都测好了");
  for (const [more, why] of [[{ sender: { id: KIT, sender_type: "user", is_agent: true } }, "ai"], [{ updated: true }, "edited"], [{ reply_to: others }, "addressed"], [{ mentions: [{ id: UMA }] }, "addressed"]] as const) expect(await go(write(KIT, "可以发版", more as Partial<Msg>))).toMatchObject({ unclear: [why] });
  await expect(go(write(KIT, "可以发版", { deleted: true }))).rejects.toThrow("taken back");
  await expect(go(write(KIT, "可以发版", { msg_type: "merge_forward" }))).rejects.toThrow("forwarded");
  await expect(go("om_none")).rejects.toThrow("no such message");
  const old = write(KIT, "可以发版");
  await agreed(write(KIT, "可以发版", { reply_to: ours, mentions: [{ id: ME }] }));
  later(13 * HOUR);
  expect(await go(old)).toMatchObject({ unclear: ["old"] });
});
test("a condition counts once the session says how it was met; what cannot be undone is asked about", async () => {
  await set({ chat: G }, [KIT]);
  const id = write(KIT, "测完没问题就发版吧");
  expect(await go(id)).toMatchObject({ unclear: ["condition"] });
  expect((await agreed(id, { met: "测试 212 条都过了" })).to!.said!.met).toBe("测试 212 条都过了");
  const two = write(KIT, "可以发版");
  for (const undo of ["", "没有", "不能撤回"]) expect(await go(two, { undo })).toMatchObject({ unclear: ["final"] });
  // Nothing else is met by that.
  expect(await go(write(KIT, "测完没问题就可以发版吗"), { met: "都过了" })).toMatchObject({ unclear: ["question"] });
});
test("not while another thing of that kind waits there, and not after somebody objected", async () => {
  await set({ chat: G }, [KIT, UMA]);
  const { ask } = await askThem(desk, "claude-bbbb0002", "Shall we release 2.5 to production now?", { chat: G }, {}, "en");
  expect(ask.to).toBeDefined();
  const id = write(KIT, "可以发版");
  expect(await go(id)).toMatchObject({ unclear: ["several"] });
  expect(await go(write(KIT, "可以合并"), { what: "合并登录页的改动" })).toHaveProperty("ask");
});
for (const [name, act] of [["taken back", (id: string) => { chat.find((m) => m.message_id === id)!.deleted = true; }], ["changed", (id: string) => { chat.find((m) => m.message_id === id)!.content = "先不发版"; }], ["followed by a wait", () => { write(KIT, "等等，先停一下"); }], ["objected to in a reply by another", (id: string) => { write(UMA, "不行，数据还没好", { reply_to: id }); }]] as const) test("before it began the word is " + name + ": it stops, and the user is asked", async () => {
  await set({ chat: G }, [KIT, UMA]);
  const id = write(KIT, "可以发版"), a = await agreed(id);
  later(MIN);
  act(id);
  await expect(begin(desk, a.id)).rejects.toThrow("Do not start");
  expect(stored(a.id)).toMatchObject({ state: "open", moved: { yes: "Kit" } });
  expect(woken.at(-1)).toContain("先不要做");
  expect(await go(write(KIT, "可以发版"))).toEqual({ user: "not them" });
});
test("other talk there afterwards does not stop it", async () => {
  await set({ chat: G }, [KIT]);
  const a = await agreed(write(KIT, "可以发版"));
  later(MIN);
  write(KIT, "中午吃什么"); write(UMA, "等等我，马上到");
  expect((await begin(desk, a.id)).state).toBe("yes");
});
test("at night: whoever writes there now is asked at once, others in the morning", async () => {
  await set({ chat: G }, [KIT]);
  setSystemTime(new Date(2026, 11, 25, 1));
  const sent = () => chat.filter((m) => m.sender.id === ME).length;
  await askThem(desk, S, "Now, or after the tests?", { chat: G }, { what: SHIP }, "en");
  expect(sent()).toBe(0);
  write(UMA, "还没睡"); later(2 * MIN);
  await pollDelegates(desk);
  expect(sent()).toBe(0); // somebody else
  write(KIT, "我还在"); later(2 * MIN);
  await pollDelegates(desk);
  expect(sent()).toBe(1);
  later(5 * HOUR);
  await pollDelegates(desk);
  expect(sent()).toBe(1); // no reminder at night
  write(KIT, "发版的事现在能说");
  const { ask } = await askThem(desk, S, "Shall the old entry go too?", { chat: G }, { what: SHIP }, "en");
  expect([sent(), ask.to!.grave]).toEqual([2, true]);
});
test("a leave: high-risk matters only where the user said so, and the card says what that is", async () => {
  const said = ownSaid("我休假到 1月5日，星图项目的事问顾言，高风险的事也由他定") as Extract<ReturnType<typeof ownSaid>, { parts: unknown }>;
  expect(said).toMatchObject({ parts: [{ where: "星图", who: ["顾言"] }], grave: true });
  expect(ownSaid("我休假到 1月5日，高风险的事也由他定")).toHaveProperty("unclear"); // nobody is named
  const know = { person: (name: string) => ({ key: KIT, name }), groups: [], project: (name: string) => ({ name, also: [], known: true }) }, p = plan(said as never, know, "zh");
  if (typeof p === "string") throw Error(p);
  expect(p.rules[0]).toMatchObject({ grave: true });
  const plain = { ...p, rules: p.rules.map(({ grave: _, ...r }) => r) };
  for (const l of LOCALES) {
    expect(card(desk, plain, { free: false, kept: 0 }, l)).not.toBe(card(desk, p, { free: false, kept: 0 }, l));
    expect(card(desk, p, { free: false, kept: 0 }, l)).not.toMatch(/undefined/);
  }
  const key = (s: { kind: string }) => s.kind, l = { ...p, by: ME, at: 5 };
  expect(Object.values(withLeave({}, l, key))[0]).toMatchObject({ grave: true, graveAt: 5 });
  expect(Object.values(withLeave({}, { ...l, rules: plain.rules }, key))[0]!.grave).toBeUndefined();
  setOwn(desk, { ...p, from: "2026-12-24", rules: [{ scope: { kind: "group", chat: G, title: "Layout team" }, people: [{ id: KIT, name: "Kit" }], grave: true }] });
  later(2 * MIN);
  await agreed(write(KIT, "可以发版"));
});
test("a wake in a group says that the writer decides there, and how to go by their word", async () => {
  const env = { SHIKIGAMI_HOME: home, HOME: home }, line = (who: string, c: string, direct = false) => decidesHere(env, who, c, [], "zh", direct).lines;
  expect(line(KIT, G)).toEqual([]);
  await set({ chat: G }, [KIT]);
  expect(line(KIT, G)[0]).toContain("Kit 在这里能替用户定，包括高风险的事");
  expect(line(KIT, G)[0]).toContain("oncall ask --said");
  expect([line(UMA, G), line(KIT, OTHER)]).toEqual([[], []]);
  await set({ project: "Atlas" }, [UMA], false);
  expect(line(UMA, OTHER)[0]).toContain("Uma 能替用户定项目「Atlas」的事，高风险的除外");
});
test("the command: all of it is needed, a plain yes says what comes next, and an unclear one is asked about at once", async () => {
  await set({ chat: G }, [KIT]);
  const old = process.env.SHIKIGAMI_HOME, proto = OncallApi.prototype, was = { get: proto.get, identity: proto.identity, self: proto.self }, out: string[] = [], print = console.log;
  process.env.SHIKIGAMI_HOME = home;
  Object.assign(proto, { get: api.get, identity: api.identity, self: api.self });
  console.log = (x: string) => out.push(x);
  const lock = new Database(join(home, "oncall", "service.sqlite"));
  lock.exec("begin exclusive");
  const run = (...args: string[]) => oncall(["ask", ...args], undefined, () => S), id = write(KIT, "可以发版"), full = ["--said", id, "--undo", UNDO, "--back", "Now, or after the tests?"];
  try {
    for (const args of [["--said", id, SHIP], ["--said", id, "--undo", UNDO, SHIP], ["--said", id, "--back", "现在发吗", SHIP], full, [...full, "--final", "回不来", SHIP], [...full, "--chat", G, SHIP], [...full, "--user", SHIP], ["--met", "都过了", SHIP], ["--back", "现在发吗", SHIP]]) await expect(run(...args)).rejects.toThrow();
    await run(...full, SHIP);
    expect(out.at(-1)).toMatch(/^Agreed by Kit \([0-9a-f]+\)[\s\S]*oncall start/);
    const done = (...a: string[]) => oncall(["done", ...a], undefined, () => S), key = stored(/\(([0-9a-f]+)\)/.exec(out.at(-1)!)![1]!).id;
    await expect(done(key, "登录故障解决了")).rejects.toThrow("Not begun");
    await begin(desk, key);
    await expect(done(key)).rejects.toThrow("done <id>");
    await expect(oncall(["done", key, "好了"], undefined, () => "claude-bbbb0002")).rejects.toThrow("No such request of this session");
    await done(key, "登录故障解决了");
    expect(lately(desk)[0]).toMatchObject({ result: "登录故障解决了", done: new Date().toISOString(), undo: UNDO, who: "Kit" });
    const two = write(KIT, "测完没问题就发版吧");
    await run("--said", two, ...full.slice(2), SHIP);
    expect(out.at(-1)).toContain("--met");
    expect(chat.at(-1)).toMatchObject({ sender: { id: ME }, reply_to: two });
    expect(chat.at(-1)!.content).toContain("Now, or after the tests?");
    await expect(run("--said", write(UMA, "可以发版"), ...full.slice(2), SHIP)).rejects.toThrow("Ask the user as usual");
  } finally { console.log = print; Object.assign(proto, was); lock.exec("rollback"); lock.close(); if (old === undefined) delete process.env.SHIKIGAMI_HOME; else process.env.SHIKIGAMI_HOME = old; }
});
test("only a project is set: one sentence in any group is enough, for a release too, also at midnight", async () => {
  await set({ project: "Atlas" }, [KIT]);
  setSystemTime(new Date(2026, 11, 24, 23, 57));
  const id = write(KIT, "小林啊，可以发版。");
  expect(await go(id)).toEqual({ user: "nobody" }); // not the work of that project
  const a = await agreed(id, { project: "Atlas" });
  expect(a).toMatchObject({ state: "yes", to: { grave: true, chat: G, title: "Layout team", scope: { kind: "project", project: "Atlas" } } });
  expect((await begin(desk, a.id)).begun).toBeNumber();
});
