// The phone number and mail address somebody gave as their own: which of those in a chat are theirs, and who gets to see them.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { contactsIn, takeContacts, type Said } from "../src/platforms/lark/contact.ts";
import { forget } from "../src/platforms/lark/know.ts";
import { link, metBeside, metDirect, unmeet } from "../src/platforms/lark/people.ts";
import { People, peopleView } from "../src/platforms/lark/people-view.ts";
import { GOES_BACK } from "../src/platforms/oncall-backup.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const now = Date.parse("2026-12-28T04:00:00Z"), A = "138 0000 0021", B = "13900000007";
const says = (...lines: string[]): Said[] => lines.map((t, i) => ({ at: now + i * 60_000, by: t.startsWith("> ") ? "" : "k", name: "林知夏", text: t.replace(/^> /, "") }));
const got = (direct: boolean, ...lines: string[]) => contactsIn(says(...lines), direct).map((f) => (f.sure ? "" : "? ") + f.text);

test("what somebody calls their own is theirs, in a group too", () => {
  for (const t of ["我手机号是13800000021", "我的手机：138-0000-0021", "加我吧，我的电话 +86 138 0000 0021", "我新手机号 13800000021，旧的不用了", "打我电话13800000021", "my number is 13800000021", "you can call me at 13800000021", "私の携帯は 13800000021 です", "mi móvil es 13800000021", "本人手机13800000021"]) {
    expect([t, ...got(true, t)]).toHaveLength(2);
    expect(got(false, t)[0]?.replace(/[^\d]/g, "").slice(-11)).toBe("13800000021");
  }
  expect(got(false, "我的邮箱是 ZhiXia@example.com")).toEqual(["ZhiXia@example.com"]);
  expect(got(false, "my email: zhixia@example.com")).toEqual(["zhixia@example.com"]);
  expect(got(true, "my cell is +44 7700 900123")).toEqual(["+44 7700 900123"]);
  expect(got(true, "my phone is 555-010-0199")).toEqual(["555-010-0199"]);
});
test("the answer to the user's question is theirs", () => {
  expect(got(true, "> 你手机号多少，快递要填", "我的是 13800000021")).toEqual([A]);
  expect(got(true, "> 发我一下邮箱", "zhixia@example.com")).toEqual(["zhixia@example.com"]);
  expect(got(true, "> 你手机号多少", "13800000021")).toEqual([A]);
  // About somebody else, or in a group, where anybody may have answered.
  expect(got(true, "> 他手机号多少", "13800000021")).toEqual(["? " + A]);
  expect(got(false, "> 你手机号多少", "13800000021")).toEqual([]);
});
test("whose it is was not said: a question, and nothing in a group", () => {
  expect(got(true, "13800000021")).toEqual(["? " + A]);
  expect(got(true, "可以打这个 13800000021")).toEqual(["? " + A]);
  expect(got(false, "13800000021")).toEqual([]);
});
test("numbers of others and other numbers are not taken", () => {
  for (const t of ["他的手机号是13800000021", "客服电话 13800000021", "快递单号 13800000021", "验证码 13800000021", "我妈的手机 13800000021", "我同事电话13800000021", "王师傅 13800000021", "张伟：13800000021", "她说：我的手机号是13800000021", "「我的手机号是13800000021」", "这不是我的手机 13800000021", "我以前的号码 13800000021", "订单 202612280013800000021", "https://example.com/13800000021", "单号 SF13800000021", "2026-12-28 10:30", "发给 support@example.com", "银行卡 6222021380000002113", "order 13800000021"])
    expect([t, ...got(true, t)]).toEqual([t]);
  // The user sent it first: they only repeat it.
  expect(got(true, "> 店里的电话 13900000007", "13900000007 对吧")).toEqual([]);
});
test("of what was said only the part with the number is kept, and nothing private beside it", () => {
  const quote = (t: string) => contactsIn(says(t), true)[0]!.quote.map((q) => q.text);
  expect(quote("今天忙死了，我手机号是13800000021，明天见")).toEqual(["我手机号是13800000021"]);
  expect(quote("我手机号13800000021杭州市西湖区文三路12号3号楼")).toEqual([A]);
  expect(quote("我的邮箱 zhixia@example.com 密码 abc12345")).toEqual(["zhixia@example.com"]);
  expect(contactsIn(says("> 你手机号多少", "13800000021"), true)[0]!.quote).toEqual([{ mine: true, text: "你手机号多少" }, { mine: false, text: "13800000021" }]);
});

let desk: Desk, people: People;
beforeEach(() => {
  const api = new OncallApi("ou_me");
  api.identity = () => "ou_me";
  desk = new Desk(api, tempDir("contact-"));
  people = new People(desk, () => [], () => now);
});
afterEach(() => desk.db.close());
let n = 0;
const from = (who: string, text: string, ago = 0, app: "wechat" | "slack" | "lark" = "wechat", direct = true) => {
  const k = app === "lark" ? who : app + ":" + who;
  if (direct) metDirect(desk, { who: k, name: "名" + who, last: now, days: [] }, k); else metBeside(desk, app + ":room", "爬山", [{ who: k, name: "名" + who, last: now }]);
  takeContacts(desk, app, [{ message_id: "m" + ++n, msg_type: "text", content: text, time: now - ago, sender: { id: who, name: "名" + who } }], "me_id", { name: direct ? "名" + who : "爬山", direct, ...(direct ? { who: k } : {}) });
};
const of = (who: string) => peopleView(desk, [], now, "zh").people.find((p) => p.accounts.some((a) => a.key.endsWith(who)))?.contacts ?? [];

test("a new number comes first, and the one before stays with its date", () => {
  from("a", "我手机号是13900000007", 9_000_000);
  from("a", "我手机号是13800000021");
  expect(of("a").map((c) => [c.text, c.sure, c.old ?? false])).toEqual([[A, true, false], ["139 0000 0007", true, true]]);
  expect(of("a")[0]).toMatchObject({ what: "phone", by: "own", app: "wechat", at: new Date(now).toISOString() });
});
test("two people with one number: it may be either's, unless they are one person", () => {
  from("a", "我手机号是13800000021");
  from("b", "我手机号是13800000021", 0, "slack");
  expect([of("a")[0]!.sure, of("b")[0]!.sure]).toEqual([false, false]);
  link(desk, { app: "wechat", key: "wechat:a", name: "名a" }, { app: "slack", key: "slack:b", name: "名b" }, "said", now);
  expect(of("a").map((c) => [c.text, c.sure])).toEqual([[A, true]]);
});
test("the user confirms, changes and takes off; what is off does not come back, and can be undone", () => {
  from("a", "13800000021");
  const id = of("a")[0]!.id;
  expect(of("a")[0]!.sure).toBe(false);
  people.set([id], "contact", A);
  expect(of("a")[0]).toMatchObject({ sure: true, by: "said" });
  const { undo } = people.set([id], "contact", "");
  expect(of("a")).toEqual([]);
  expect(JSON.stringify(desk.get(id))).not.toContain("0021");
  from("a", "我手机号是13800000021", -1000);
  expect(of("a")).toEqual([]);
  expect(people.undo(undo)).toBe(true);
  expect(of("a")).toHaveLength(1);
  people.set([id], "contact", B);
  expect(of("a").map((c) => c.text)).toEqual(["139 0000 0007"]);
  people.set(["wechat:a"], "email", "a@example.com");
  expect(of("a").map((c) => c.text)).toEqual(["139 0000 0007", "a@example.com"]);
  expect(() => people.set(["wechat:a"], "phone", "下周见")).toThrow();
});
test("not of a hidden app, of somebody not wanted, or from before all was forgotten; and it goes with the rest", () => {
  people.hide("wechat", true);
  from("a", "我手机号是13800000021");
  people.hide("wechat", false);
  expect(of("a")).toEqual([]);
  from("a", "我手机号是13800000021");
  unmeet(desk, "wechat:a");
  expect(desk.db.query("select count(*) n from local where k glob 'contact:*'").get()).toEqual({ n: 0 });
  from("a", "我手机号是13800000021");
  expect(desk.db.query("select count(*) n from local where k glob 'contact:*'").get()).toEqual({ n: 0 });
  from("c", "我手机号是13800000021");
  forget(desk);
  expect(of("c")).toEqual([]);
  from("c", "我手机号是13800000021", 60_000);
  expect(of("c")).toEqual([]);
  expect(GOES_BACK as readonly string[]).toContain("contact:");
});
test("every chat app, and a group only for somebody who is known there", () => {
  from("ou_x", "my number is 13800000021", 0, "lark");
  from("s", "my number is 13800000021x", 0, "slack");
  from("g", "我手机号是13900000007", 0, "slack", false);
  expect(of("ou_x")).toHaveLength(1);
  expect(of("g")).toMatchObject([{ group: true, where: "爬山" }]);
  takeContacts(desk, "slack", [{ message_id: "z", msg_type: "text", content: "我手机号是13900000008", time: now, sender: { id: "stranger", name: "路人" } }], "me_id", { name: "爬山", direct: false });
  expect(desk.db.query("select count(*) n from local where k glob 'contact:slack:stranger*'").get()).toEqual({ n: 0 });
});
