// Words between matters, and the map around one thing. Every name and text here is invented.
import { beforeEach, expect, test } from "bun:test";
import { around } from "../src/around.ts";
import { lay, Ledger, make, question, SCHEMA, take, type Matter, type Report, type Work } from "../src/daily.ts";
import { Matters, type Folk, type Sources } from "../src/matters.ts";
import { choose, chosen, NONE, refOf, wordOf, wordTies, type Choices, type Told } from "../src/memory-words.ts";

const DAY = 86_400_000, T = new Date(2026, 11, 28, 12).getTime();
const matter = (id: string, title: string, more: Partial<Matter> = {}): Matter => ({ id, title, outcome: "", state: "done", who: "", name: "", group: false, others: [], app: "", chat: "", where: "", from: T, to: T, sent: 0, session: "", sessionName: "", life: false, ...more });
const report = (...matters: Matter[]): Report => ({ day: "2026-12-28", made: T, headline: "", matters, decided: [], open: [], tries: 1 });
const GU: Folk = { key: "ou_gu", keys: ["ou_gu", "wechat:wx_gu"], name: "顾言", names: ["老顾"], about: "支付渠道" };
let list: Matter[], choices: Choices;
const setup = () => {
  const from: Sources = { reports: () => [report(...list)], choices: () => choices, people: () => [GU], notes: () => [], sessions: () => [], said: () => new Map(), mentions: () => false }, m = new Matters(":memory:", from);
  m.sync(T);
  return { m, again: () => m.sync(T, 0), words: (id: string) => m.links(id).filter((l) => l.kind === "word" || l.kind === "project").map((l) => l.name + " " + l.why).sort() };
};
beforeEach(() => { list = []; choices = NONE; });

test("a word is no name, number, sum, secret or anything private", () => {
  const people = new Set(["顾言", "欧阳小雨", "mina"]);
  for (const w of ["支付网关", "Payment gateway", "CI", "v2 接口", "Admin page"]) expect(wordOf(w, people)).toBe(w);
  for (const w of ["顾言", "欧阳小雨的单子", "Mina", "13800001111", "3 万元", "$200", "2026-12-28", "数据库密码", "sk-abcdefghijkl", "工资", "a", "", 3, null, "https://example.com", "这是一个特别特别特别长的根本不像词的一整句话啊真的"]) expect(wordOf(w, people)).toBe("");
});
test("spellings are one word, and it is found where it stands in other matters, each with the reason", () => {
  list = [matter("a", "补单", { topic: "支付", words: ["Payment Gateway"] }), matter("b", "超时", { words: ["payment-gateway"] }), matter("c", "payment gateway 换域名"), matter("d", "对账", { outcome: "PaymentGateway 的账对上了" }), matter("e", "payments", { outcome: "Repayment gateways" })];
  const { words } = setup();
  expect(["a", "b", "c", "d", "e"].map(words)).toEqual([["Payment Gateway given", "支付 topic"], ["Payment Gateway given"], ["Payment Gateway titled"], ["Payment Gateway written"], []]);
});
test("work and private life share no word", () => {
  list = [matter("a", "订票系统", { words: ["日历"] }), matter("b", "露营", { life: true, outcome: "写进日历了" })];
  const { m, words } = setup();
  expect(words("b")).toEqual([]);
  expect(around(m, "word", refOf(false, "日历"), T)!.near.map((n) => n.ref)).toEqual(["a"]);
});
test("a word that is everywhere says nothing", () => {
  const all: Told[] = Array.from({ length: 40 }, (_, i) => ({ id: "m" + i, life: false, title: "事" + i, days: [matter("m" + i, "事" + i, { topic: i < 20 ? "接口" : "网页", words: i < 3 ? ["网关"] : [], outcome: i < 30 ? "网关" : "" })] }));
  const got = [...wordTies(all, new Set(), NONE).values()].flat();
  expect(got.filter((w) => w.name === "接口")).toEqual([]);
  // Said here and there it would be everywhere: then only where the report gave it.
  expect(got.filter((w) => w.name === "网关").map((w) => w.why)).toEqual(["given", "given", "given"]);
});
test("another name joins two words, one that is not wanted goes, and both can be taken back", () => {
  list = [matter("a", "补单", { words: ["网关"] }), matter("b", "超时", { words: ["支付网关"] })];
  const { m, again, words } = setup(), gate = refOf(false, "网关"), pay = refOf(false, "支付网关");
  // One word in another is not the same: that is for the user to say.
  expect(words("b")).toEqual(["支付网关 given"]);
  choices = choose(choices, gate, "网关", "支付网关"); again();
  expect([words("a"), words("b"), m.also(pay)]).toEqual([["支付网关 given"], ["支付网关 given"], [{ ref: gate, name: "网关" }]]);
  choices = choose(choices, pay, "支付网关", undefined); again();
  expect([words("a"), words("b"), m.search("支付网关", 12, true).filter((h) => h.kind === "word")]).toEqual([[], [], []]);
  choices = choose(choose(choices, pay, "", null), gate, "", null); again();
  expect([choices, words("a")]).toEqual([NONE, ["网关 given"]]);
  // There and back again is no circle.
  expect(chosen(choose(choose(NONE, gate, "网关", "支付网关"), pay, "支付网关", "网关"), gate, "网关")).toEqual({ ref: gate, name: "网关" });
});
test("a word that was cut from a matter stays away from it, under its new name too", () => {
  list = [matter("a", "补单", { words: ["网关"] }), matter("b", "网关超时")];
  const { m, again, words } = setup();
  expect(m.unlink("b", "word", refOf(false, "网关"))).toBeTrue();
  choices = choose(choices, refOf(false, "网关"), "网关", "支付网关"); again();
  expect([words("a"), words("b")]).toEqual([["支付网关 given"], []]);
});
test("around a matter: what belongs to it, then what that brings to mind; every line has its reason", () => {
  list = [matter("a", "八月补单", { who: "ou_gu", name: "顾言", app: "lark", chat: "oc_1", where: "对账群", words: ["网关"] }), matter("b", "退款重复", { words: ["网关"], to: T - DAY }), matter("c", "对账表", { others: [{ who: "wechat:wx_gu", name: "老顾" }], to: T - 60 * DAY }), matter("d", "搬办公室")];
  const { m } = setup(), got = around(m, "matter", "a", T)!;
  expect(got.centre).toMatchObject({ kind: "matter", name: "八月补单" });
  expect(got.near.map((n) => [n.kind, n.name, n.tie.why])).toContainEqual(["person", "顾言", "with"]);
  expect(got.near.map((n) => n.kind).sort()).toEqual(["chat", "person", "word"]);
  // Both accounts of a person are one.
  expect(got.far.map((f) => [f.ref, f.of.map((o) => got.near[o.i]!.kind + " " + o.why)]).sort()).toEqual([["b", ["word given"]], ["c", ["person named"]]]);
  expect(got.more).toBe(0);
  for (const n of got.near) expect(n.close).toBeGreaterThan(0);
  // What nothing belongs to is there alone, and what is not there is not.
  expect(around(m, "matter", "d", T)).toMatchObject({ centre: { name: "搬办公室" }, near: [], far: [] });
  expect(around(m, "matter", "zz", T)).toBeUndefined();
  expect(around(m, "word", "work:没有", T)).toBeUndefined();
});
test("around a word: its matters and what comes along with it; the newest and the rarest are the closest, and the rest is counted", () => {
  list = Array.from({ length: 11 }, (_, i) => matter("m" + i, "事 " + i, { words: i < 3 ? ["网关", "回调"] : ["网关"], to: T - i * 10 * DAY, session: i < 2 ? "claude-1" : "", sessionName: "脚本" }));
  const { m } = setup(), got = around(m, "word", refOf(false, "网关"), T)!;
  expect(got.near.length).toBe(8);
  expect(got.near.find((n) => n.name === "回调")!.tie).toMatchObject({ why: "together", n: 3 });
  expect(got.near.filter((n) => n.kind === "matter").map((n) => n.ref).slice(0, 3)).toEqual(["m0", "m1", "m2"]);
  expect([got.more, got.rest.length, got.centre.n, got.centre.with]).toEqual([5, 5, 11, ["回调"]]);
});
test("around somebody: what still runs with them first, and no word that is in every matter", () => {
  const gu = { who: "ou_gu", name: "顾言", words: ["网关"], session: "claude-1", sessionName: "脚本" };
  list = [...Array.from({ length: 4 }, (_, i) => matter("d" + i, "办完 " + i, { ...gu, to: T - i * DAY })), matter("o", "没办完", { ...gu, state: "open", to: T - 5 * DAY }), matter("q", "早就没动静", { ...gu, state: "open", to: T - 20 * DAY })];
  const got = around(setup().m, "person", "wechat:wx_gu", T)!, all = [...got.near, ...got.rest];
  expect(got.near.find((n) => n.kind === "matter")).toMatchObject({ ref: "o" });
  expect(all.map((n) => n.kind)).toContain("session");
  expect(all.map((n) => n.kind)).not.toContain("word");
  expect(got.far.map((n) => n.name)).toContain("网关");
  expect(all.findIndex((n) => n.ref === "q")).toBeGreaterThan(all.findIndex((n) => n.ref === "d0"));
});
test("it opens with what is not over, and with nothing at all it is empty", () => {
  expect(around(setup().m, "", "", T)).toMatchObject({ near: [], far: [], more: 0, centre: { n: 0 } });
  list = [matter("done", "办完的", { to: T }), ...Array.from({ length: 6 }, (_, i) => matter("o" + i, "在办 " + i, { state: "open", to: T - (i + 1) * 3_600_000, topic: "支付" }))];
  const got = around(setup().m, "", "", T)!;
  expect(got.near.map((n) => n.ref)).toEqual(["o0", "o1", "o2", "o3", "o4"]);
  expect([got.far.map((f) => f.name), got.far[0]!.of.length, got.more]).toEqual([["支付"], 3, 2]);
});
test("never more than there is room for, and quick with many", () => {
  list = Array.from({ length: 600 }, (_, i) => matter("m" + i, "事 " + i, { who: "ou_" + (i % 30), name: "某" + (i % 30) + "号", topic: "话题" + (i % 90), words: ["词" + (i % 200), "件" + (i % 77)], to: T - (i % 50) * DAY, state: i % 3 ? "done" : "open" }));
  const { m } = setup(), began = performance.now();
  for (let i = 0; i < 20; i++) { const got = around(m, "matter", "m" + i, T)!; expect(got.near.length).toBeLessThanOrEqual(8); expect(got.far.length).toBeLessThanOrEqual(14); expect(got.far.every((f) => f.of.every((o) => got.near[o.i]))).toBeTrue(); }
  expect((performance.now() - began) / 20).toBeLessThan(200);
});

// ---- the daily report

const work: Work = { id: "claude-1", name: "Billing", project: "tide", text: "The payment gateway waits 15 seconds, Mina agreed", at: T };
const said = (more: object = {}) => ({ title: "Timeout", topic: "Payments", outcome: "It waits 15 seconds", stage: null, guarded: false, state: "done", waits: null, people: [], lines: [1], again: null, ...more });
test("the words of the report: only what stands there, three at most, and whatever is wrong with them the report is made", () => {
  const l = new Ledger(":memory:"), a = { ...lay([], [work], []), words: ["Retry queue"], choices: choose(choose(NONE, "work:billing", "Billing", undefined), "work:15seconds", "15 seconds", "Waiting time") };
  const one = (words: unknown) => take(JSON.stringify({ headline: "", names: [], matters: [{ ...said(), ...(words === undefined ? {} : { words }) }] }), a, "2026-12-28", l)!.matters[0]!;
  expect(one(["payment gateway", "Unicorn", "Billing", "Payments", "retry queue", "15 seconds", "gateway"]).words).toEqual(["payment gateway", "retry queue", "Waiting time"]);
  for (const bad of [undefined, null, "gateway", 7, {}, [1, null, { a: 1 }, ["x"]], []]) expect([one(bad).title, one(bad).words]).toEqual(["Timeout", undefined]);
  expect(SCHEMA.properties.matters.items.required).toContain("words");
  expect(question(a, "en", "2026-12-28")).toContain('Words: ["Retry queue"]\nNever as words: ["Billing"]');
});
test("the next report is told the words of late and what the user took away, each in its own half of life", async () => {
  const l = new Ledger(":memory:"), now = T + DAY, asked: string[] = [];
  l.put({ ...report(matter("a", "补单", { words: ["Gateway"] }), matter("b", "露营", { life: true, words: ["Tent"] })), day: "2026-12-27" });
  l.choose("work:lamp", "Lamp", undefined); l.choose("life:shoe", "Shoe", undefined);
  const r = await make({ now: () => now, ledger: l, lang: () => "en", ask: async (q) => { asked.push(q); return { ok: true, text: JSON.stringify({ headline: "", names: [], matters: [said({ words: ["Lamp", "payment gateway"] })] }) }; }, gather: async () => ({ words: [], work: [work], decided: [], open: [] }), sent: async () => [] }, "2026-12-28", new AbortController().signal);
  expect(asked.length).toBe(1);
  expect(asked[0]).toContain('Words: ["Gateway"]\nNever as words: ["Lamp"]');
  expect(asked[0]).not.toMatch(/Tent|Shoe/);
  expect(r!.matters[0]!.words).toEqual(["payment gateway"]);
});
