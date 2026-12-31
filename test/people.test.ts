import { afterEach, beforeEach, expect, test } from "bun:test";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { background, careOf, restingBeside, setTag } from "../src/platforms/lark/know.ts";
import { setLeave } from "../src/platforms/lark/away.ts";
import { cardLine, cardOf, setTrait, traitsIn } from "../src/platforms/lark/card.ts";
import { alike, apart, circleOf, link, meeting, ownAccounts, persons, setApart, unlink } from "../src/platforms/lark/people.ts";
import { People, peopleView, type Contact } from "../src/platforms/lark/people-view.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const now = Date.parse("2026-12-28T04:00:00Z"), GU = "ou_gu", LU = "ou_lu", HE = "ou_he";
let desk: Desk, contacts: Contact[], people: People;
beforeEach(() => {
  const api = new OncallApi("ou_me");
  api.identity = () => "ou_me";
  desk = new Desk(api, tempDir("people-"));
  contacts = [{ key: GU, app: "lark", name: "顾言" }, { key: LU, app: "lark", name: "陆小满" }, { key: "wechat:wx_gu", app: "wechat", name: "顾言" }, { key: "wechat:wx_mum", app: "wechat", name: "林秋" }];
  people = new People(desk, () => contacts, () => now);
});
afterEach(() => desk.db.close());
const view = () => peopleView(desk, contacts, now, "zh");
const one = (name: string) => view().people.filter((p) => p.name === name);
const lark = { app: "lark" as const, key: GU, name: "顾言" }, dy = { app: "douyin" as const, key: "douyin:@guyan", name: "guyan" };

test("one person with several accounts; each side keeps its own notes", () => {
  people.link(GU, "wechat:wx_gu");
  people.set([GU], "title", "后端负责人");
  people.set(["wechat:wx_gu"], "relation", "同学");
  expect(one("顾言")).toHaveLength(1);
  const [work, life] = one("顾言")[0]!.sides;
  expect(work).toMatchObject({ circle: "work", parts: [{ what: "title", text: "后端负责人" }] });
  expect(life).toMatchObject({ circle: "life", parts: [{ what: "relation", text: "同学" }] });
});

test("nothing from outside work gets into a draft for work, linked or not", () => {
  link(desk, lark, { app: "wechat", key: "wechat:wx_gu", name: "顾言" }, "said", now);
  link(desk, lark, dy, "said", now);
  setTrait(desk, GU, "顾言", "title", "后端负责人", now);
  setApart(desk, "wechat:wx_gu", "顾言", "relation", "同学", now);
  setApart(desk, "wechat:wx_gu", "顾言", "about", "一起钓鱼", now);
  const said = background(desk, new Set([GU]), now, "顾言") + cardLine(cardOf(traitsIn(desk.db), GU, now), [], "zh");
  expect(said).toContain("后端负责人");
  for (const x of ["同学", "钓鱼", "guyan", "douyin", "抖音"]) expect(said).not.toContain(x);
});

test("a link that was cut comes back only by the user", () => {
  expect(link(desk, lark, dy, "own", now)).toBe(true);
  expect(unlink(desk, dy.key)).toBe(true);
  expect(persons(desk.db)).toEqual([]);
  expect(link(desk, lark, dy, "own", now)).toBe(false);
  expect(persons(desk.db)).toEqual([]);
  expect(link(desk, lark, dy, "said", now)).toBe(true);
  expect(persons(desk.db)[0]!.accounts.map((a) => a.key)).toEqual([GU, dy.key]);
});

test("a message never makes one of two people that are already known", () => {
  link(desk, lark, dy, "said", now);
  const other = { app: "lark" as const, key: LU, name: "陆小满" }, book = { app: "xiaohongshu" as const, key: "xiaohongshu:@man", name: "man" };
  link(desk, other, book, "said", now);
  expect(link(desk, other, dy, "own", now)).toBe(false);
  expect(persons(desk.db)).toHaveLength(2);
});

test("only an account somebody calls their own counts", () => {
  expect(ownAccounts("我的抖音号是 guyan_88")).toEqual([{ app: "douyin", key: "douyin:@guyan88", name: "guyan_88" }]);
  expect(ownAccounts("我的主页 https://www.douyin.com/user/MS4wAbCdEf")).toMatchObject([{ app: "douyin", key: "douyin:MS4wAbCdEf" }]);
  for (const s of ["https://www.douyin.com/user/MS4wAbCdEf 这个号不错", "他的抖音号是 someone", "我的抖音号是什么", "那不是我的抖音", "他说「我的抖音号是 abc」", "我的抖音是 https://v.douyin.com/x"]) expect(ownAccounts(s)).toEqual([]);
});

test("the same name on two apps is asked about, once, and not when several have it", () => {
  const all = contacts.map((c) => ({ ...c }));
  expect(alike(desk, all)).toEqual([{ a: GU, b: "wechat:wx_gu" }]);
  expect(alike(desk, [...all, { app: "wechat", key: "wechat:wx_gu2", name: "顾言" }])).toEqual([]);
  people.part(GU, "wechat:wx_gu");
  expect(view().asks).toEqual([]);
  expect(one("顾言")).toHaveLength(2);
});

test("private notes hold no health, money or address", () => {
  for (const s of ["住院了", "工资两万", "幸福路 12 号", "在离婚"]) expect(() => setApart(desk, "wechat:wx_mum", "林秋", "about", s, now)).toThrow();
  expect(() => setApart(desk, GU, "顾言", "relation", "同学", now)).toThrow();
  expect(apart(desk.db)).toEqual([]);
});

test("care holds messages back; tone is for others only", () => {
  people.set([GU], "care", "ask");
  people.set([LU], "care", "show");
  expect([...careOf(desk).superiors]).toEqual([GU]);
  expect([...careOf(desk).first]).toEqual([LU]);
  expect(() => people.set([GU], "care", "never")).toThrow();
  expect(() => people.set(["me"], "tone", "brief")).toThrow();
  people.set([GU], "tone", "brief");
  expect(cardLine(cardOf(traitsIn(desk.db), GU, now), [], "zh")).toContain("先说结论");
});

test("a change for several is all or nothing, and can be taken back", () => {
  expect(() => people.set([GU, "wechat:wx_mum"], "title", "测试")).toThrow();
  expect(traitsIn(desk.db)).toEqual([]);
  const { undo } = people.set([GU, LU], "city", "杭州");
  expect(traitsIn(desk.db)).toHaveLength(2);
  expect(people.undo(undo)).toBe(true);
  expect(traitsIn(desk.db)).toEqual([]);
  expect(people.undo(undo)).toBe(false);
});
test("taking back leaves alone what was written since", () => {
  const { undo } = people.set([GU], "city", "杭州");
  people.set([GU], "city", "成都");
  expect(people.undo(undo)).toBe(false);
  expect(cardOf(traitsIn(desk.db), GU, now).city!.text).toBe("成都");
});

test("a sentence is noted where it belongs", () => {
  const got = people.hear("微信里的林秋是我妈妈。顾言的抖音是 guyan。陆小满坐我对面。顾言调到成都了。今天天气不错");
  expect(got.noted).toEqual([{ name: "林秋", what: "relation", text: "妈妈" }, { name: "顾言", what: "account", text: "抖音 guyan" }, { name: "陆小满", what: "near", text: "yes" }, { name: "顾言", what: "city", text: "成都" }]);
  expect(got.unclear).toEqual(["今天天气不错"]);
  expect(apart(desk.db)).toMatchObject([{ key: "wechat:wx_mum", text: "妈妈" }]);
  expect(people.undo(got.undo!)).toBe(true);
  expect([traitsIn(desk.db), apart(desk.db), persons(desk.db)]).toEqual([[], [], []]);
});
test("family is never put on a card for work, and a name that several have is not guessed", () => {
  expect(people.hear("陆小满是我朋友").noted).toHaveLength(1);
  expect(apart(desk.db)[0]!.key.startsWith("wechat:")).toBe(true);
  expect(careOf(desk).superiors.size).toBe(0);
  contacts.push({ key: HE, app: "lark", name: "顾言" });
  expect(people.hear("顾言调到成都了")).toEqual({ noted: [], unclear: ["顾言调到成都了"] });
});

test("the user can move an account, but none of Lark", () => {
  expect(circleOf(desk, dy.key)).toBe("fans");
  link(desk, lark, dy, "said", now);
  people.move([dy.key], "life");
  expect(circleOf(desk, dy.key)).toBe("life");
  expect(() => people.move([GU], "life")).toThrow();
});

test("somebody of a private app is with work on the page only", () => {
  const mum = "wechat:wx_mum", openim = "wechat:123@openim";
  contacts.push({ key: openim, app: "wechat", name: "编造客户" });
  const side = (name: string) => one(name)[0]!.sides[0]!;
  people.move([mum, openim], "work");
  for (const [k, name] of [[mum, "林秋"], [openim, "编造客户"]] as const) {
    expect(side(name)).toMatchObject({ circle: "work", placed: true });
    expect(side(name).unsorted).toBeUndefined();
    // What decides what a session for work may see does not know of it.
    expect(circleOf(desk, k)).toBe("life");
  }
  setApart(desk, mum, "林秋", "about", "一起钓鱼", now);
  expect(background(desk, new Set([mum, GU]), now, "林秋")).not.toContain("钓鱼");
  people.move([mum], "life");
  expect(side("林秋")).toMatchObject({ circle: "life" });
  expect(side("林秋").placed).toBeUndefined();
  people.move([openim], "none");
  expect(side("编造客户")).toMatchObject({ circle: "life", unsorted: true });
});

test("the groups of Lark are known by name, and the last names are kept", () => {
  const who = [{ who: GU, name: "顾言" }, { who: LU, name: "陆小满" }];
  meeting(desk, who, "oc_a", now, undefined, "编造一组");
  meeting(desk, [who[0]!], "oc_direct", now);
  meeting(desk, [who[0]!], "oc_a", now, undefined, "编造一组改名");
  meeting(desk, [who[0]!], "oc_a", now);
  expect(one("顾言").find((p) => p.sides[0]!.app === "lark")!.rooms).toEqual([{ chat: "oc_a", name: "编造一组改名" }]);
  expect(one("陆小满")[0]!.rooms).toEqual([{ chat: "oc_a", name: "编造一组" }]);
  // Nobody can be left out for it: that is for those known only from a group beside Lark.
  expect(one("陆小满")[0]!.drop).toBeUndefined();
});

test("who is not sent is counted by circle", () => {
  for (let i = 0; i < 1003; i++) contacts.push({ key: "wechat:m" + i, app: "wechat", name: "编造" + i });
  const v = view();
  expect(v.hidden).toBe(7);
  expect(Object.values(v.hiddenIn).reduce((a, b) => a + b, 0)).toBe(7);
});
test("a social account goes with the person's other accounts, and makes nobody a fan", () => {
  const dc = { app: "discord" as const, key: "discord:@gu", name: "gu" }, mum = { app: "wechat" as const, key: "wechat:wx_mum", name: "林秋" };
  const circles = (name: string) => one(name).flatMap((p) => p.sides.map((s) => s.circle));
  expect(circleOf(desk, dc.key)).toBe("life"); // of nobody known: no fan either
  link(desk, lark, dc, "said", now);
  link(desk, mum, { app: "weibo", key: "weibo:@lin", name: "lin" }, "said", now);
  expect(circles("顾言").sort()).toEqual(["life", "work", "work"]); // the one on WeChat is not linked
  expect(circles("林秋")).toEqual(["life", "life"]);
  contacts.push({ key: "douyin:@fan", app: "douyin", name: "路过的人" });
  expect(circles("路过的人")).toEqual(["fans"]);
  // With accounts on both sides work goes first, and a colleague's leave stays out of private chats, also where the user moved the account.
  link(desk, lark, { app: "wechat", key: "wechat:wx_gu", name: "顾言" }, "said", now);
  expect(circleOf(desk, dc.key)).toBe("work");
  unlink(desk, "wechat:wx_gu");
  setLeave(desk, GU, "顾言", { from: "2026-12-28", to: "2026-12-30" }, "", now);
  const told = () => restingBeside(desk, "wechat", { chat: "wx_mum", peer: "wx_mum" }, new Set(), "顾言在吗", now);
  expect(told()).toBe("");
  people.move([dc.key], "life");
  expect(told()).toBe("");
});
test("tags of the user still count on the work side", () => {
  setTag(desk, GU, "顾言", "老板", true, now);
  expect(one("顾言").find((p) => p.id === GU)!.sides[0]!.tags).toMatchObject([{ text: "老板", sure: true }]);
});
test("the example on the page is understood in every language", () => {
  for (const [s, relation] of [["Lin is my mother", "mother"], ["Lin は母です", "母"], ["Lin es mi madre", "madre"], ["微信里的林秋是我妈妈", "妈妈"]])
    expect(people.hear(s!).noted).toMatchObject([{ what: "relation", text: relation }]);
});
test("an account by its name, also one that is known already", () => {
  people.account(GU, "wechat", "林秋");
  expect(one("顾言").find((p) => p.id !== "wechat:wx_gu")!.accounts.map((a) => a.key)).toEqual([GU, "wechat:wx_mum"]);
  expect(() => people.account(GU, "lark", "陆小满")).toThrow();
});
