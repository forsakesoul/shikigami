import { afterEach, beforeEach, expect, test } from "bun:test";
import { join } from "node:path";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { background, dutiesBeside, forget, know, learn, start, type Reader } from "../src/platforms/lark/know.ts";
import { link, setApart, unlink } from "../src/platforms/lark/people.ts";
import { People, peopleView, type Contact } from "../src/platforms/lark/people-view.ts";
import { setTrait } from "../src/platforms/lark/card.ts";
import { heardPronouns, pronounLine, pronounOf, pronounPrompt, pronouns, pronounSaid } from "../src/platforms/lark/pronoun.ts";
import { persons } from "../src/platforms/lark/people.ts";
import { befriend, befriended } from "../src/platforms/lark/friends.ts";
import { WechatApi, WechatDesk } from "../src/platforms/oncall-wechat.ts";
import { selfNote } from "../src/platforms/lark/self-note.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const now = Date.parse("2026-12-30T04:00:00Z"), LIN = "ou_lin", GU = "ou_gu", QING = "ou_qing", MUM = "wechat:wx_qiu", NORA = "slack:U1";
const log = console.log;
let desk: Desk, home: string, people: People, n = 0;
const contacts: Contact[] = [{ key: LIN, app: "lark", name: "林知夏" }, { key: GU, app: "lark", name: "顾言" }, { key: QING, app: "lark", name: "沈青" }, { key: MUM, app: "wechat", name: "林秋" }, { key: NORA, app: "slack", name: "Nora Vale" }];
beforeEach(() => {
  const api = new OncallApi("ou_me");
  api.identity = () => "ou_me";
  home = tempDir("pronoun-");
  desk = new Desk(api, join(home, "oncall"));
  desk.set("locale", "zh");
  desk.set("plan", { owner: "ou_me", epoch: "one", allSince: 0, targets: {}, excluded: [] });
  desk.agent = (...a: string[]) => (a[0] === "spawn" ? { id: a[a.indexOf("--run-id") + 1] } : {});
  console.log = () => {};
  people = new People(desk, () => contacts, () => now);
  for (const [k, name] of [[LIN, "林知夏"], [GU, "顾言"], [QING, "沈青"]] as const) setTrait(desk, k, name, "team", "账务组", now);
  setApart(desk, MUM, "林秋", "relation", "朋友", now);
  setApart(desk, NORA, "Nora Vale", "city", "Bristol", now);
});
afterEach(() => { console.log = log; desk.db.close(); });
const wrote = (app: "lark" | "wechat" | "slack", ...texts: string[]) => heardPronouns(desk, app, texts.map((text) => ({ id: "m" + ++n, text })));
const is = (k: string) => pronounOf(pronouns(desk.db), persons(desk.db), k);
const shown = (k: string) => peopleView(desk, contacts, now, "zh").people.flatMap((p) => p.sides).find((s) => s.key === k)!.parts.find((p) => p.what === "pron");

test("twice is enough for her, three times for him, and each message counts once", () => {
  wrote("lark", "你问下林知夏，她在弄");
  heardPronouns(desk, "lark", [{ id: "m" + n, text: "你问下林知夏，她在弄" }]);
  expect(is(LIN)).toBeUndefined();
  wrote("lark", "找林知夏吧。她负责对账");
  expect(is(LIN)).toEqual({ text: "she", by: "read" });
  expect(shown(LIN)).toMatchObject({ text: "she", sure: false, by: "read" });
  wrote("lark", "这块是顾言在做，他熟", "问顾言，他知道");
  expect(is(GU)).toBeUndefined();
  wrote("lark", "晚点找顾言，他还在开会");
  expect(is(GU)?.text).toBe("he");
});

test("lines that disagree leave it empty", () => {
  wrote("lark", "问林知夏，她知道", "找林知夏，她在", "问林知夏，他知道");
  expect(is(LIN)).toBeUndefined();
  expect(shown(LIN)).toBeUndefined();
});

test("only a message that names exactly one person right before the pronoun counts", () => {
  const no = ["她知道", "林知夏和顾言说她来", "@林知夏 帮她看一下", "林知夏，她那边好了吗", "林知夏的客户说她不满意", "问下林知夏，她们在弄", "林知夏帮她改了", "你跟林知夏说一声，他/她都行", "问林知夏，其他人不清楚", "“林知夏”她在", "@小王 林知夏说她在弄", "她说找林知夏", "看林知夏写的那份很长很长很长很长很长很长很长很长很长的文档，她改过"];
  for (const x of no) wrote("lark", x, x, x);
  expect(pronouns(desk.db)).toEqual([]);
  heardPronouns(desk, "lark", ["a", "b"].map((id) => ({ id, text: "问林知夏，她在弄" })), LIN); // said to her: somebody else is meant
  expect(pronouns(desk.db)).toEqual([]);
});

test("every app has it, and what was read in one stays there", () => {
  wrote("slack", "Nora Vale has it, she wrote it", "Ping Nora Vale, she knows");
  wrote("wechat", "林秋到了，她在楼下", "林秋说她不来");
  expect([is(NORA)?.text, is(MUM)?.text]).toEqual(["she", "she"]);
  link(desk, { app: "lark", key: QING, name: "沈青" }, { app: "wechat", key: MUM, name: "林秋" }, "said", now);
  expect(is(QING)).toBeUndefined();
  people.set([MUM], "pron", "she");
  expect(is(QING)).toEqual({ text: "she", by: "said" }); // the user's word is about the person
  expect(pronounPrompt(desk.db, "wechat", "林秋来吗")).toContain('"林秋":"she"');
  expect(dutiesBeside(desk, "slack", "Is Nora Vale in?")).toContain('"Nora Vale":"she"');
});

test("the user's word goes first, for several at once, and can be taken back", () => {
  wrote("lark", "问林知夏，她知道", "找林知夏，她在");
  const { undo } = people.set([LIN, GU, MUM], "pron", "they");
  expect([LIN, GU, MUM].map((k) => is(k)?.text)).toEqual(["they", "they", "they"]);
  expect(shown(GU)).toMatchObject({ text: "they", sure: true, by: "said" });
  people.undo(undo);
  expect([is(LIN), is(GU)]).toEqual([{ text: "she", by: "read" }, undefined]);
  people.set([LIN], "pron", "");
  wrote("lark", "问林知夏，她在弄", "问林知夏，她在改");
  expect(is(LIN)).toBeUndefined(); // cleared stays cleared
  expect(() => people.set([LIN], "pron", "x")).toThrow();
  expect(() => people.set(["me"], "pron", "he")).toThrow();
});

test("one sentence or one command notes it", async () => {
  expect(people.hear("林知夏用她").noted).toEqual([{ name: "林知夏", what: "pron", text: "她" }]);
  expect(people.hear("提到顾言、沈青用他").noted).toEqual([{ name: "顾言、沈青", what: "pron", text: "他" }]);
  expect([is(LIN)?.text, is(GU)?.text, is(QING)?.text]).toEqual(["she", "he", "he"]);
  expect(people.hear("顾言和小王用他").noted).toEqual([]); // one of them is not known
  expect(selfNote(people, "林秋用她", "zh")?.say).toBe("已记下：林秋 · 提到时用 她。不对就回「撤销」。");
  await know(desk, ["pronoun", "沈青", "she"], now);
  await know(desk, ["pronoun", "nora vale", "they"], now);
  expect([is(QING)?.text, is(NORA)?.text]).toEqual(["she", "they"]);
  await know(desk, ["pronoun", "沈青", "off"], now);
  expect(is(QING)).toBeUndefined();
  await expect(know(desk, ["pronoun", "沈青", "it"], now)).rejects.toThrow();
  for (const [s, who, p] of [["Nora uses she", "Nora", "she"], ["Nora is she/her", "Nora", "she"], ["use they for Kim", "Kim", "they"], ["七瀬さんは彼女を使う", "七瀬", "she"], ["usa ella para Elena", "Elena", "she"], ["沈青是女生", "沈青", "she"], ["沈青只写名字", "沈青", "they"]] as const) expect(pronounSaid(s)).toEqual({ who, is: p });
  for (const s of ["沈青用她的电脑", "顾言叫他小顾", "Nora is here", "这个用他们的"]) expect(pronounSaid(s)).toBeUndefined();
});

test("a draft is told about everybody who comes up, not only who wrote", () => {
  people.set([LIN], "pron", "she");
  people.set([GU], "pron", "they");
  const said = background(desk, new Set([QING]), now, "这个是林知夏还是顾言在弄？");
  expect(said).toContain('{"林知夏":"she","顾言":"they"}');
  expect(background(desk, new Set([QING]), now, "接口好了吗")).not.toContain("pronoun");
});

test("a wake says it once, and again when it changed", () => {
  const env = { SHIKIGAMI_HOME: home }, ask = (told: string[]) => pronounLine(env, "lark", "林知夏在吗，沈青呢", [GU], told, "zh");
  expect(ask([])).toEqual({ lines: [], tells: [] });
  people.set([LIN], "pron", "she");
  people.set([GU], "pron", "he");
  const first = ask([]);
  expect(first.lines).toEqual(["提到时：林知夏用她，顾言用他。"]);
  expect(ask(first.tells).lines).toEqual([]);
  people.set([LIN], "pron", "");
  expect(ask(first.tells).lines).toEqual(["提到时：林知夏只写名字。"]);
});

test("two of one name are not mixed up, and forgetting takes it all", () => {
  setTrait(desk, "ou_lin2", "林知夏", "team", "星图组", now);
  wrote("lark", "问林知夏，她知道", "找林知夏，她在");
  expect(pronouns(desk.db)).toEqual([]);
  people.set([LIN], "pron", "she");
  expect(pronounPrompt(desk.db, "lark", "林知夏在吗")).toBe("");
  forget(desk);
  expect(pronouns(desk.db)).toEqual([]);
  expect(unlink(desk, LIN)).toBe(false);
});

test("new messages that are read anyway add up: the user's own, not an agent's and not a colleague's", async () => {
  const at = Date.now() - 3_600_000, row = (i: number, who: string, content: string) => ({ message_id: "om_" + i, chat_id: "oc_a", msg_type: "text", content, time: at + i * 1000, sender: { id: who, name: who === QING ? "沈青" : who === "ou_wen" ? "温时雨" : "我", sender_type: "user" } });
  const rows = [row(1, "ou_me", "你问下林知夏，她在弄"), row(2, QING, "顾言说他明天来"), row(3, QING, "找顾言，他熟"), row(4, QING, "问顾言，他在"), row(5, "ou_me", "找顾言，他负责"), row(6, "ou_wen", "好"), row(7, "ou_me", "对，找林知夏，她熟"), row(8, "ou_me", "沈青在，她知道"), row(9, "ou_me", "问沈青，她在")];
  const reader = { chats: async () => [{ chat: "oc_a", name: "群" }], read: async () => rows.toReversed(), agent: (m: { message_id?: string }) => ["om_8", "om_9"].includes(m.message_id!) } as unknown as Reader;
  start(desk);
  for (let i = 0; i < 3; i++) await learn(desk, reader);
  expect(is(LIN)).toEqual({ text: "she", by: "read" });
  expect([is(GU), is(QING)]).toEqual([undefined, undefined]);
});

test("in WeChat only the chat of somebody who was named is read, and a draft there knows it", async () => {
  const HE = "wechat:wx_he", asked: string[] = [], line = (i: number, content: string) => ({ message_id: "w" + i, chat_id: "wx_he", msg_type: "text", content, time: now - 1000 * i, sender: { id: "wx_me", sender_type: "user" } });
  const reader = { owner: "wx_me", past: async (c: string) => { asked.push(c); return [line(1, "林秋到了，她在楼下"), line(2, "林秋说她不来"), ...Array.from({ length: 8 }, (_, i) => line(i + 3, "钓鱼去不去 " + i))] as any; }, ours: () => false };
  await befriended(desk, reader, now);
  expect(asked).toEqual([]);
  befriend(desk, { key: HE, chat: "wx_he", name: "何田" }, true, now);
  await befriended(desk, reader, now);
  expect(is(MUM)).toEqual({ text: "she", by: "read" });
  const wechat = new WechatDesk(new WechatApi("/bin/false", async () => ({ code: 1, stdout: "", stderr: "" })), tempDir("pronoun-wechat-"));
  wechat.main = desk;
  expect(wechat.knows({ scope: "person", chat: "wx_he", name: "何田", since: 0 }, new Set(), "林秋来吗")).toContain('{"林秋":"she"}');
  expect(background(desk, new Set([GU]), now, "林秋来吗")).not.toContain("林秋"); // read in WeChat: not in Lark
  wechat.db.close();
});
