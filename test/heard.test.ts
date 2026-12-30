// People the user only hears about. Every name and message is made up; the model's part is played here, so what is tested is what the program lets through.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { change, look as lookDates, lookRound, turnOn, type Said } from "../src/dates.ts";
import type { Locale } from "../src/i18n.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { apply, concerned, forget, know, learnPrompt, type Learning } from "../src/platforms/lark/know.ts";
import { befriend } from "../src/platforms/lark/friends.ts";
import { link, setApart } from "../src/platforms/lark/people.ts";
import { People, peopleView } from "../src/platforms/lark/people-view.ts";
import { amendHeard, dueNow, forgetHeard, heard, heardCommand, heardHere, heardIn, heardIs, heardPart, joinHeard, nameOk, partHeard, passesOn, quietApps, setQuiet, settleHeard, takeHeard, type Line } from "../src/platforms/heard.ts";
import { hearsay, remindHeard } from "../src/platforms/oncall-dates.ts";
import { look as lookTodos, turnOn as todosOn } from "../src/todos.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const MIN = 60_000, DAY = 86_400_000, NOW = new Date(2026, 11, 30, 10).getTime(); // a Wednesday
const GU = "slack:U0GU00001", MARA = "slack:U0MARA001";
let desk: Desk, dir: string, env: NodeJS.ProcessEnv, n: number;
beforeEach(() => {
  dir = tempDir("heard-"); env = { SHIKIGAMI_HOME: dir, OCS_HOME: dir, HOME: dir }; n = 0;
  const api = new OncallApi();
  api.identity = () => { throw Error("Lark was asked"); };
  desk = new Desk(api, dir + "/oncall");
});
afterEach(() => desk.db.close());

const line = (text: string, more: Partial<Line> = {}): Line => ({ id: "m" + ++n, at: NOW - DAY, by: GU, byName: "顾言", mine: false, text, app: "slack", chat: "D1", where: "顾言", ...more });
const find = (name: string, text: string, more: object = {}) => ({ name, known: "no", side: null, does: null, kind: "said", text, due: null, over: null, same: null, proof: [1], ...more });
/** One message, and what the model made of it. */
const hear = (l: Line, ...found: object[]): Line => { takeHeard(desk, found, (k) => [l][k - 1], [l], NOW); return l; };
const names = () => heard(desk.db, NOW).map((h) => h.name);
/** Passed on on two days: that makes somebody. */
const twice = (name = "老秦", more: object = {}, on: Partial<Line> = {}) => {
  hear(line(name + "说接口下周能好", { at: NOW - 3 * DAY, ...on }), find(name, "接口下周能好", more));
  hear(line("我让" + name + "补份文档", { at: NOW - DAY, ...on }), find(name, "补份文档", { kind: "wanted", ...more }));
};

test("passed on on two days makes somebody, in every language and app, and by mail", () => {
  twice(); // 1
  expect(heard(desk.db, NOW)).toMatchObject([{ name: "老秦", circle: "work", via: [{ key: GU, name: "顾言" }], words: [{ kind: "said", text: "接口下周能好" }, { kind: "wanted" }] }]);
  const both = (name: string, a: string, b: string, on: Partial<Line>) => { hear(line(a, { at: NOW - 2 * DAY, ...on }), find(name, "x")); hear(line(b, on), find(name, "y")); };
  both("Tomas", "Tomas told me the export is fixed", "I asked Tomas for the logs", { by: MARA, byName: "Mara" }); // 6, 9
  both("佐野", "佐野さんが明日送ると言ってました", "佐野さんは確認中だそうです", { by: "dingtalk:kaede", byName: "楓", app: "dingtalk" }); // 7
  both("Bruno", "Bruno dice que falta la firma", "Bruno me ha dicho que ya está", { by: "slack:U0LUCIA01", byName: "Lucía" }); // 8
  both("Irena", "Irena will send the contract", "Irena said it is on its way", { by: "mail:mara@example.com", byName: "Mara", app: "mail" }); // 10
  expect(names().sort()).toEqual(["Bruno", "Irena", "Tomas", "佐野", "老秦"].sort());
});

test("one remark, or two within a moment, makes nobody", () => {
  hear(line("老秦说行"), find("老秦", "行")); // 17
  expect(names()).toEqual([]);
  hear(line("老秦说明天也行", { at: NOW - DAY + MIN }), find("老秦", "明天也行")); // 18
  expect(names()).toEqual([]);
  hear(line("老秦说真的行", { at: NOW - MIN }), find("老秦", "真的行"));
  expect(names()).toEqual(["老秦"]);
});

test("what does not stand in the line of whoever passes it on is dropped", () => {
  const two = (text: string, f: object, on: Partial<Line> = {}) => { for (const d of [3, 1]) hear(line(text, { at: NOW - d * DAY, ...on }), f); };
  two("接口下周能好", find("老秦", "接口下周能好")); // no such name there
  two("老秦说大概 300 个用户", find("老秦", "大概 500 个用户")); // another number
  two("老秦说可以", find("老秦", "可以"), { mine: true });
  two("老秦说可以", find("老秦", "可以"), { aside: true });
  two("老秦说密码是 hunter2abc", find("老秦", "密码是 hunter2abc"));
  two("老秦住院了，这周不在", find("老秦", "住院了")); // 23: never why
  two("老秦说可以", find("老秦", "可以", { known: "unsure" })); // 16
  two("老秦说可以", find("老秦", "可以", { known: "yes" }));
  two("顾言说可以", find("顾言", "可以")); // the writer
  for (const x of ["他们老板", "客户", "Claude", "the client", "澄海公司", "お客様", "豆包"]) two(x + "说可以", find(x, "可以")); // 20, 22
  expect(desk.db.query("select count(*) n from local where k glob 'heard:*'").get()).toEqual({ n: 0 });
  two("老秦住院了，这周不在", find("老秦", "这周不在"));
  expect(heard(desk.db, NOW)[0]!.words[0]!.text).toBe("这周不在");
  expect(["Tomas", "老秦", "佐野", "Ana María"].every(nameOk)).toBeTrue();
});

test("one person through two colleagues, and two people of one name", () => {
  twice("老秦", { side: "澄海", does: "支付" }, { }); // 2: the side has to stand in the lines
  expect(heard(desk.db, NOW)[0]!.side).toBeUndefined();
  hear(line("澄海那边的老秦说，他们只管支付"), find("老秦", "只管支付", { side: "澄海", does: "支付" }));
  expect(heard(desk.db, NOW)).toMatchObject([{ side: "澄海", does: "支付" }]);
  hear(line("澄海的老秦说要改字段", { by: MARA, byName: "Mara", chat: "D2" }), find("老秦", "要改字段", { side: "澄海" })); // 11
  expect(heard(desk.db, NOW)).toMatchObject([{ via: [{ name: "顾言" }, { name: "Mara" }] }]);
  // 14: another matter, no side in common, and the model does not say that it is the same one.
  for (const d of [3, 1]) hear(line("房东老秦说要涨租", { by: "slack:U0NORA001", byName: "Nora", at: NOW - d * DAY }), find("老秦", "要涨租"));
  expect(heard(desk.db, NOW).map((h) => h.via.map((v) => v.name).join())).toEqual(expect.arrayContaining(["顾言,Mara", "Nora"]) as never);
});

test("somebody who is known goes to their own card, and one of two is not guessed", () => {
  setApart(desk, "slack:U0LIN0001", "小林", "about", "前端", NOW);
  hear(line("小林说可以"), find("小林", "可以")); // 15
  expect(heard(desk.db, NOW)).toMatchObject([{ name: "小林", is: "slack:U0LIN0001" }]);
  expect(heardIn(desk.db, "小林呢", "zh", NOW)).toEqual([]); // not as somebody only heard about
  setApart(desk, "slack:U0LIN0002", "小林", "about", "后端", NOW);
  hear(line("小林说不行"), find("小林", "不行")); // 16
  expect(heard(desk.db, NOW)[0]!.words).toHaveLength(1);
});

test("a promise is kept, dropped or due; then there is one to-do, to ask whoever passed it on", () => {
  todosOn(env, "auto", [], "zh", NOW);
  twice();
  hear(line("老秦答应周五给文档", { at: NOW - 5 * DAY }), find("老秦", "给文档", { kind: "promised", due: "周五" })); // 3
  expect(dueNow(desk, NOW - 6 * DAY)).toEqual([]);
  expect(dueNow(desk, NOW)).toMatchObject([{ word: { due: "2026-12-25", text: "给文档" }, via: { name: "顾言" } }]);
  remindHeard(desk, env, NOW); remindHeard(desk, env, NOW + MIN);
  expect(lookTodos(env, NOW).todos).toMatchObject([{ title: "问顾言：老秦答应的「给文档」好了没有", state: "open", source: "heard" }]);
  const w = heard(desk.db, NOW)[0]!.words.find((x) => x.kind === "promised")!;
  hear(line("老秦的文档收到了", { at: NOW }), find("老秦", "文档收到了", { kind: "did", over: w.id })); // 4
  remindHeard(desk, env, NOW + 2 * MIN);
  expect(lookTodos(env, NOW).todos).toMatchObject([{ state: "done" }]);
  hear(line("老秦答应 12 月 29 日给报价", { at: NOW - 4 * DAY }), find("老秦", "给报价", { kind: "promised", due: "12 月 29 日" }));
  const p = heard(desk.db, NOW)[0]!.words.find((x) => x.text === "给报价")!;
  expect(settleHeard(desk, heard(desk.db, NOW)[0]!.id, p.id, true, NOW)).toBeTrue();
  expect(dueNow(desk, NOW)).toEqual([]);
});

test("a draft repeats it only where it was heard and to whoever passed it on; the user's sessions get all of it, with whom it is from", () => {
  twice();
  hear(line("老秦说大概 300 个用户"), find("老秦", "大概 300 个用户")); // 5
  const at = (chat: string, peer?: string) => heardHere(desk, "slack", { chat, ...(peer ? { peer } : {}) }, "老秦那边怎么样", NOW);
  expect(at("D1", "U0GU00001")).toContain("according to 顾言 on 2026-12-29, said: 大概 300 个用户");
  expect(at("D9", "U0GU00001")).toContain("300"); // another chat with the same person
  expect(at("C7")).toContain('Known to the owner only through others: ["老秦: 顾言"]');
  expect(at("C7") + at("D2", "U0MARA001")).not.toContain("300");
  expect(heardHere(desk, "slack", { chat: "D1", peer: "U0GU00001" }, "晚上吃什么", NOW)).toBe("");
  expect(heardHere(desk, "whatsapp", { chat: "x", peer: "x" }, "老秦", NOW)).toBe(""); // private life
  // The same person in another app.
  link(desk, { app: "dingtalk", key: "dingtalk:gu", name: "顾言" }, { app: "slack", key: GU, name: "顾言" }, "said", NOW);
  expect(heardHere(desk, "dingtalk", { chat: "dt1", peer: "gu" }, "老秦", NOW)).toContain("300");
  const say = (l: Locale) => heardIn(desk.db, "老秦的接口", l, NOW)[0];
  expect(say("zh")).toContain("通过顾言联系 · 据顾言 12月29日说：");
  expect([say("en"), say("ja"), say("es")].map((x) => /according to 顾言|顾言さんによると|según 顾言/.test(x!))).toEqual([true, true, true]);
  desk.set("heartbeat", NOW);
  expect(concerned(env, "老秦的接口好了吗", "zh", NOW).join()).toContain("据顾言");
});

test("WeChat only through those the user named, and no app that the user switched off", () => {
  const wx = { app: "wechat" as const, by: "wechat:wxid_lu", byName: "陆遥", chat: "wxid_lu" };
  twice("老秦", {}, wx); // 24
  expect(names()).toEqual([]);
  befriend(desk, { key: "wechat:wxid_lu", chat: "wxid_lu", name: "陆遥" }, true, NOW);
  twice("老秦", {}, wx);
  expect(heard(desk.db, NOW)).toMatchObject([{ name: "老秦", circle: "life" }]);
  setQuiet(desk, "slack", true);
  twice("Tomas");
  expect([names(), quietApps(desk)]).toEqual([["老秦"], ["slack"]]);
});

test("the user corrects, joins, takes apart and forgets, and what is forgotten is not made again", async () => {
  twice();
  const id = heard(desk.db, NOW)[0]!.id;
  amendHeard(desk, id, { name: "秦朗", side: "澄海" });
  hear(line("泊远的老秦说泊远要加人", { at: NOW }), find("老秦", "要加人", { side: "泊远" })); // the old name, but another side
  hear(line("老秦说字段改好了", { at: NOW }), find("老秦", "字段改好了", { does: "字段" }));
  expect(heard(desk.db, NOW)).toMatchObject([{ id, name: "秦朗", side: "澄海", words: [{}, {}, { text: "字段改好了" }] }]);
  twice("Tomas", {}, { by: MARA, byName: "Mara" });
  const other = heard(desk.db, NOW).find((h) => h.name === "Tomas")!.id;
  expect(joinHeard(desk, id, other)!.words).toHaveLength(5);
  expect(partHeard(desk, id)).toBeTrue();
  expect(names().sort()).toEqual(["Tomas", "秦朗"]);
  expect(heardIs(desk, other, "slack:U0TOMAS01")).toBeTrue();
  expect(heardIs(desk, other, "whatsapp:x")).toBeFalse(); // another circle
  expect(await heardCommand(desk, ["drop", other], "en", async () => ["", ""], NOW)).toContain("not noted again");
  twice("Tomas", {}, { by: MARA, byName: "Mara" });
  expect(names()).toEqual(["秦朗"]);
  expect(desk.db.query("select v from local where k='heard-no'").get()).not.toMatchObject({ v: expect.stringContaining("Tomas") });
  const shown = JSON.parse(await heardCommand(desk, ["秦"], "zh", async () => ["", ""], NOW));
  expect(shown.heard).toMatchObject([{ name: "秦朗", side: "澄海", via: ["顾言"] }]);
  expect(await heardCommand(desk, ["set", id, "--via", "Mara"], "en", async () => [MARA, "Mara"], NOW)).toContain("reached through Mara");
  await expect(heardCommand(desk, ["set", id, "--job", "x"], "en", async () => ["", ""], NOW)).rejects.toThrow("know heard");
  forget(desk);
  expect(desk.db.query("select count(*) n from local where k glob 'heard*'").get()).toEqual({ n: 0 });
});

test("away after 90 quiet days, unless the user said something about them", () => {
  twice();
  expect(heard(desk.db, NOW + 95 * DAY)).toEqual([]);
  hear(line("老秦说又开始了", { at: NOW + 96 * DAY }), find("老秦", "又开始了"));
  expect(heard(desk.db, NOW + 97 * DAY)).toHaveLength(1);
  expect(forgetHeard(desk, "nobody")).toBeFalse();
});

test("read along with the question about dates, never with one of its own, and not lost until then", async () => {
  turnOn(env, ["slack"], "zh", NOW); change(env, NOW, (s) => { s.place = "mac"; });
  const say = (text: string, at: number, more: Partial<Said> = {}): Said => ({ source: "slack", chat: "D1", id: "s" + ++n, at, who: "顾言", from: GU, text, where: "顾言", mine: false, known: true, direct: true, ...more });
  let now = NOW, said: Said[] = [say("老秦说接口改好了", NOW - 5 * MIN), say("好的", NOW - 4 * MIN)];
  const asked: string[] = [], schemas: any[] = [], since: number[] = [];
  let heardNow: object[] = [];
  const round = async () => {
    await lookRound({ env, now: () => now, along: hearsay(desk), sources: [{ name: "slack", every: 10 * MIN, read: async (from) => { since.push(from); return said.filter((m) => m.at >= from); } }],
      ask: async (q, schema) => { asked.push(q); schemas.push(schema); return { ok: true, text: JSON.stringify({ items: [], heard: heardNow }) }; } }, new AbortController().signal);
    now += 11 * MIN;
  };
  await round();
  expect(asked).toEqual([]); // nothing with a date
  now += 5 * 3_600_000;
  said.push(say("周五下午三点评审会", now - MIN), say("我让老秦补份文档", now - MIN));
  heardNow = [find("老秦", "补份文档", { kind: "wanted", proof: [2] }), find("老秦", "接口改好了", { proof: [3] }), find("老秦", "接口改好了", { proof: [1] })];
  await round();
  expect(asked).toHaveLength(1);
  expect(asked[0]).toContain("老秦说接口改好了"); // hours later, read again rather than kept
  expect(asked[0]).toContain('"heard":[{"name"');
  expect(schemas[0].required).toEqual(["items", "heard"]);
  expect(since[1]).toBeLessThan(NOW - 5 * MIN);
  const order = [...asked[0]!.matchAll(/^\{"n":(\d+).*?"text":"([^"]*)"/gm)].map((m) => [Number(m[1]), m[2]]);
  expect(order).toEqual(expect.arrayContaining([[1, "周五下午三点评审会"]]) as never);
  expect(names()).toEqual(["老秦"]);
  expect(lookDates(env, now).read.slack!.along).toBeUndefined();
  said.push(say("记得明天交表", now - MIN));
  await round();
  expect(asked).toHaveLength(2);
  expect(asked[1]).not.toContain('"text":"我让老秦补份文档","n"'); // not judged twice
});

test("in Lark with the reading of who does what, with the same rules", () => {
  const LIN = "ou_lin", run: NonNullable<Learning["run"]> = { id: "r", until: 0, job: { chat: "oc_g", name: "账务组", since: 0 }, upTo: 0, people: { me: { who: "me", name: "我" }, p1: { who: LIN, name: "林知夏" } },
    lines: [["老秦说接口下周能好", 3], ["老秦答应周五给文档", 1]].map(([text, d], i) => ({ at: NOW - Number(d) * DAY, mine: false, typed: false, text: String(text), id: "om_" + i, by: LIN })) };
  const out = { heard: [find("老秦", "接口下周能好"), find("老秦", "给文档", { kind: "promised", due: "周五", proof: [2] })] };
  apply(desk, { ...run, past: true }, out); // long ago
  expect(names()).toEqual([]);
  apply(desk, run, out);
  expect(heard(desk.db, NOW)).toMatchObject([{ name: "老秦", via: [{ key: LIN, name: "林知夏" }], words: [{ app: "lark", chat: "oc_g", where: "账务组" }, { due: "2027-01-01" }] }]);
  const part = heardPart(desk, [line("老秦呢", { by: LIN, app: "lark" })], "Chinese", NOW);
  expect(part).toContain('"promised":[{"id":');
  expect(learnPrompt("zh", "g", run.people, [], [], () => undefined, [], [], {}, part)).toContain('"heard":[{"name"');
  expect(learnPrompt("zh", "g", run.people, [], [], () => undefined)).not.toContain("heard");
});

test("the page of people: shown with whom each word is from, changed, and taken back", () => {
  twice();
  twice("Tomas", {}, { by: MARA, byName: "Mara" });
  const p = new People(desk, () => [{ key: GU, app: "slack", name: "顾言" }, { key: MARA, app: "slack", name: "Mara" }], () => NOW), view = () => peopleView(desk, [], NOW, "zh", new Set());
  const [a, b] = [view().heard.find((h) => h.name === "老秦")!, view().heard.find((h) => h.name === "Tomas")!];
  expect(a).toMatchObject({ circle: "work", via: [{ key: GU }], words: [{ by: "顾言", kind: "wanted" }, { by: "顾言", kind: "said" }] });
  p.heard(a.id, "side", "澄海", ""); p.heard(a.id, "via", "", MARA);
  expect(view().heard.find((h) => h.id === a.id)).toMatchObject({ side: "澄海", via: [{ name: "Mara" }] });
  const joined = p.heard(a.id, "same", "", b.id);
  expect(view().heard).toMatchObject([{ joined: true }]);
  expect(p.undo(joined.undo)).toBeTrue();
  expect(view().heard).toHaveLength(2);
  const gone = p.heard(b.id, "drop", "", "");
  expect([view().heard.length, desk.get("heard-no") === undefined]).toEqual([1, false]);
  expect(p.undo(gone.undo)).toBeTrue();
  expect(view().heard).toHaveLength(2);
  p.heard("slack", "quiet", "off", "");
  expect(view().quiet).toEqual(["slack"]);
  for (const [id, what, text, other] of [["nobody", "name", "x", ""], [a.id, "via", "", "slack:U0NOBODY1"], [a.id, "rename", "x", ""], ["icq", "quiet", "off", ""]]) expect(() => p.heard(id!, what!, text!, other!)).toThrow("noted");
});

test("what reads as passed on", () => {
  for (const t of ["老秦说行", "让老秦看下", "Tomas told me", "I'll ask her; she wants it", "佐野さんが送ると言ってました", "Bruno dice que sí"]) expect([t, passesOn(t)]).toEqual([t, true]);
  for (const t of ["好的", "晚安", "ok thanks", "了解です"]) expect([t, passesOn(t)]).toEqual([t, false]);
});

test("oncall know heard works without Lark", async () => {
  twice();
  const said: string[] = [], log = console.log;
  desk.set("locale", "en"); desk.isSetUp = () => true;
  console.log = (x: string) => { said.push(x); };
  try { await know(desk, ["heard"], NOW); await know(desk, ["老秦"], NOW); } finally { console.log = log; }
  expect(said[0]).toContain('"via":["顾言"]');
  expect(said[1]).toContain("only heard about");
});
