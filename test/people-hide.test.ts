// Whom the page of people leaves out: a whole app, one person, and those who are hardly known. And who is private life.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { befriend, friend, personal } from "../src/platforms/lark/friends.ts";
import { atWork } from "../src/platforms/lark/know.ts";
import { addImpression } from "../src/platforms/lark/impression.ts";
import { appOf, circleOf, hiddenApps, link, metBeside, metDirect, setApart } from "../src/platforms/lark/people.ts";
import { People, peopleView, type Contact } from "../src/platforms/lark/people-view.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const DAY = 86_400_000, now = Date.parse("2026-12-28T04:00:00Z"), ROOM = "telegram:-100", day = (n: number) => new Date(now - n * DAY).toISOString().slice(0, 10);
let desk: Desk, contacts: Contact[], people: People;
beforeEach(() => {
  const api = new OncallApi("ou_me");
  api.identity = () => "ou_me";
  desk = new Desk(api, tempDir("people-hide-"));
  contacts = [{ key: "ou_gu", app: "lark", name: "顾言" }];
  people = new People(desk, () => contacts, () => now);
});
afterEach(() => desk.db.close());
const view = () => peopleView(desk, contacts, now, "zh"), names = () => view().people.map((p) => p.name).sort(), one = (name: string) => view().people.find((p) => p.name === name);
const inGroup = (who: string, name: string, ...days: string[]) => metBeside(desk, ROOM, "桌游讨论", [{ who, name, last: now - DAY, days }]);

test("an app that is hidden takes its people off the page, and back they are as they were", () => {
  inGroup("telegram:1", "白鹭", day(1));
  metDirect(desk, { who: "telegram:2", name: "江野", last: now, days: [day(1)] }, "telegram:2");
  addImpression(desk, "telegram:2", "江野", "一起下棋", now);
  // Of the same name elsewhere: a question that goes too.
  contacts.push({ key: "wechat:wx_jy", app: "wechat", name: "江野" });
  expect(view().asks).toHaveLength(1);
  link(desk, { app: "lark", key: "ou_gu", name: "顾言" }, { app: "telegram", key: "telegram:3", name: "gu" }, "said", now);
  const was = view(), { undo } = people.hide("telegram", true);
  expect(hiddenApps(desk)).toEqual(["telegram"]);
  expect(names()).toEqual(["江野", "顾言"].sort());
  expect(view().people.flatMap((p) => p.accounts.map((a) => appOf(a.key)))).not.toContain("telegram");
  expect(one("顾言")!.sides.map((s) => s.app)).toEqual(["lark"]);
  expect(view().asks).toEqual([]);
  expect(people.undo(undo)).toBe(true);
  expect(view()).toEqual(was);
  people.hide("telegram", true);
  people.hide("telegram", false);
  expect(view()).toEqual(was);
});
test("every chat app can be hidden, and nothing else", () => {
  for (const app of ["lark", "wechat", "dingtalk", "slack", "telegram", "whatsapp"]) people.hide(app, true);
  expect(hiddenApps(desk)).toHaveLength(6);
  expect(view().people).toEqual([]);
  expect(() => people.hide("github", true)).toThrow();
  expect(() => people.hide("", true)).toThrow();
});

test("somebody left out comes back with one step, and is read as before", () => {
  metDirect(desk, { who: "wechat:wx_a", name: "白鹭", last: now, days: [day(1)] }, "wechat:wx_a");
  befriend(desk, { key: "wechat:wx_a", chat: "wx_a", name: "白鹭", auto: true, days: [day(1)] }, true, now);
  const was = friend(desk, "wechat:wx_a"), { undo } = people.drop("wechat:wx_a");
  expect(names()).toEqual(["顾言"]);
  expect(friend(desk, "wechat:wx_a")).toBeUndefined();
  expect(people.undo(undo)).toBe(true);
  expect(names()).toContain("白鹭");
  expect(friend(desk, "wechat:wx_a")).toEqual(was!);
});

test("who said a few words in a group is not for the graph, who is there often is", () => {
  inGroup("telegram:1", "白鹭", day(1), day(2));
  inGroup("telegram:2", "江野", day(1), day(2), day(30));
  inGroup("telegram:3", "陆小满", day(1), day(95), day(96)); // long ago
  metDirect(desk, { who: "telegram:4", name: "贺知舟", last: now - 300 * DAY, days: [day(300)] }, "telegram:4");
  inGroup("telegram:4", "贺知舟", day(1));
  inGroup("telegram:5", "林秋", day(1));
  people.set(["telegram:5"], "about", "教我下棋");
  expect(view().people.filter((p) => p.seldom).map((p) => p.name).sort()).toEqual(["白鹭", "陆小满"].sort());
  // The days add up from one look at the group to the next.
  inGroup("telegram:1", "白鹭", day(3));
  expect(one("白鹭")!.seldom).toBeUndefined();
});

test("private life is whom the user put there, and family and friends by the chat with them", () => {
  const unsorted = (name: string) => one(name)!.sides[0]!.unsorted === true;
  const met = (k: string, name: string) => metDirect(desk, { who: "wechat:" + k, name, last: now, days: [day(1)] }, "wechat:" + k);
  for (const [k, name] of [["a", "白鹭"], ["b", "江野"], ["c", "陆小满"], ["d", "贺知舟"], ["e", "林秋"]] as const) met(k, name);
  const read = (k: string, name: string, text: string, kind: "family" | "friend" | "client" | "classmate") => setApart(desk, k, name, "relation", text, now, "read", { kind, why: { days: [day(1)], signs: ["daily"] } });
  read("wechat:b", "江野", "表哥", "family");
  read("wechat:c", "陆小满", "朋友", "friend");
  read("wechat:d", "贺知舟", "客户", "client");
  expect(["白鹭", "江野", "陆小满", "贺知舟", "林秋"].map(unsorted)).toEqual([true, false, false, true, true]);
  // A friend, as an AI had it from a group alone.
  inGroup("telegram:9", "沈青", day(1));
  read("telegram:9", "沈青", "朋友", "friend");
  expect(unsorted("沈青")).toBe(true);
  // Several at once, and back.
  const { undo } = people.move(["wechat:a", "wechat:e"], "life");
  expect([unsorted("白鹭"), unsorted("林秋")]).toEqual([false, false]);
  people.undo(undo);
  expect(unsorted("白鹭")).toBe(true);
  // The user's word is stronger than what was read.
  people.move(["wechat:c"], "none");
  expect(unsorted("陆小满")).toBe(true);
  expect(() => people.move(["wechat:a", "ou_gu"], "life")).toThrow();
});
test("whom the user talks with is in private life, without a word on what they are; not who is there for work or a trade, nor strangers", () => {
  const talked = (k: string, name: string, ...days: number[]) => metDirect(desk, { who: k, name, last: now - days[0]! * DAY, days: days.map(day) }, k), where = (name: string) => { const p = one(name)!; return p.sides[0]!.unsorted ? (p.could ? "could" : "unsorted") : p.sides[0]!.circle; };
  talked("wechat:a", "白鹭", 1, 9);
  talked("whatsapp:b", "江野", 1, 2);
  talked("telegram:3", "陆小满", 4, 40);
  talked("wechat:d", "贺知舟", 1); // one day: a courier, or somebody who asked once
  talked("discord:5", "沈青", 1, 2);
  inGroup("telegram:6", "林秋", day(1), day(2), day(3), day(4)); // a stranger in a group
  expect(["白鹭", "江野", "陆小满", "贺知舟", "林秋"].map(where)).toEqual(["life", "life", "life", "could", "unsorted"]);
  expect(where("沈青")).toBe("unsorted");
  expect(one("白鹭")!.sides[0]!.parts.some((p) => p.what === "relation")).toBe(false);
  for (const [i, kind] of (["colleague", "former", "client", "service", "online"] as const).entries()) {
    talked("wechat:k" + i, "编造" + i, 1, 2, 3);
    setApart(desk, "wechat:k" + i, "编造" + i, "relation", kind, now, "read", { kind, why: { days: [day(1)], signs: ["daily"] } });
    expect([kind, where("编造" + i)]).toEqual([kind, "unsorted"]);
  }
  talked("wechat:1234@openim", "企业号", 1, 2, 3);
  expect(where("企业号")).toBe("unsorted");
  // The user's word is stronger, both ways.
  people.move(["wechat:a"], "none");
  people.move(["wechat:k3"], "life");
  expect([where("白鹭"), where("编造3")]).toEqual(["unsorted", "life"]);
  // For sessions nothing is different.
  expect([circleOf(desk, "wechat:a"), circleOf(desk, "wechat:d"), circleOf(desk, "telegram:3")]).toEqual(["life", "life", "life"]);
});
test("whoever is not sorted stays as private as before", () => {
  metDirect(desk, { who: "wechat:a", name: "白鹭", last: now }, "wechat:a");
  expect(one("白鹭")!.sides[0]).toMatchObject({ circle: "life", unsorted: true });
  expect(circleOf(desk, "wechat:a")).toBe("life");
  people.move(["wechat:a"], "none");
  expect(circleOf(desk, "wechat:a")).toBe("life");
  expect(personal(desk, "wechat:a")).toBe(true);
  expect(atWork({ ...process.env, SHIKIGAMI_HOME: tempDir("none-") }, "wechat", "a")).toBe(false);
});
