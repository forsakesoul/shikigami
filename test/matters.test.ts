// Matters and what belongs to them. Every name, id and text here is invented.
import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Matter, Report } from "../src/daily.ts";
import { Matters, pieces, type Folk, type Item, type Page, type Sources } from "../src/matters.ts";
import cases from "./matters-cases.json";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const T = new Date(2026, 11, 26, 12).getTime(), DAY = 86_400_000;
const matter = (id: string, title: string, outcome: string, more: Partial<Matter> = {}): Matter => ({ id, title, outcome, state: "done", who: "", name: "", group: false, others: [], app: "", chat: "", where: "", from: T, to: T + 3_600_000, sent: 0, session: "", sessionName: "", life: false, ...more });
const report = (day: string, ...matters: Matter[]): Report => ({ day, made: T, headline: "", matters, decided: [], open: [], tries: 1 });
const GU: Folk = { key: "ou_gu", keys: ["ou_gu", "wechat:wx_gu"], name: "顾言", names: ["老顾"], about: "支付渠道" };
function setup(reports: Report[], people: Folk[] = [], notes: Page[] = [], talk: Record<string, string> = {}, items: Item[] = []) {
  const at = { reports, people, notes, talk, items };
  const sources: Sources = {
    reports: () => at.reports, people: () => at.people, notes: () => at.notes, items: () => at.items,
    sessions: () => Object.keys(at.talk).map((a) => ({ id: a, address: a, title: a, dir: "/x", last: T })),
    said: (q) => new Map(Object.entries(at.talk).map(([a, body]) => { const has = new Set(pieces(body)); return [a, q.filter((p) => has.has(p)).length]; })),
    mentions: (a, text) => (at.talk[a] ?? "").includes(text),
  };
  const m = new Matters(":memory:", sources);
  m.sync(T);
  return { m, at, again: () => m.sync(T, 0) };
}
const refund = () => [
  report("2026-12-26", matter("a1", "退款超时", "渠道响应慢", { state: "open", who: "ou_gu", name: "顾言", app: "lark", chat: "oc_pay", where: "支付联调群", session: "claude-1", sessionName: "退款接口" })),
  report("2026-12-28", matter("b2", "退款超时处理", "超时改成 30 秒，失败重试两次", { first: "a1", from: T + 2 * DAY, to: T + 2 * DAY, others: [{ who: "wechat:wx_gu", name: "老顾" }], session: "claude-1", sessionName: "退款接口" })),
];

test("days of one matter are one, with whom and where, and how it ended last", () => {
  const { m } = setup(refund(), [GU]);
  expect(m.list()).toMatchObject([{ id: "a1", title: "退款超时", outcome: "超时改成 30 秒，失败重试两次", state: "done", from: T, to: T + 2 * DAY }]);
  expect(m.steps("a1").map((s) => s.text)).toEqual(["渠道响应慢", "超时改成 30 秒，失败重试两次"]);
  expect(m.links("a1").map((l) => l.kind + " " + l.ref + " " + l.why).sort()).toEqual(["chat lark:oc_pay asked", "person ou_gu with", "person wechat:wx_gu named", "session claude-1 worked"]);
  // One person with two accounts.
  expect(m.list("wechat:wx_gu").map((t) => t.id)).toEqual(["a1"]);
  expect(m.list("ou_nobody")).toEqual([]);
});
test("what the user cuts, renames or forgets stays so when the reports change", () => {
  const { m, at, again } = setup(refund(), [GU]);
  expect([m.rename("a1", "退款接口超时"), m.unlink("a1", "chat", "lark:oc_pay"), m.unlink("a1", "chat", "lark:oc_pay")]).toEqual([true, true, false]);
  at.reports = [...refund(), report("2026-12-29", matter("c3", "退款超时", "上线了", { first: "a1", to: T + 3 * DAY, app: "lark", chat: "oc_pay" }), matter("d4", "搬办公室", "一月搬"))];
  again();
  expect(m.get("a1")).toMatchObject({ title: "退款接口超时", renamed: true, outcome: "上线了" });
  expect(m.links("a1").some((l) => l.kind === "chat")).toBeFalse();
  expect(m.forget("a1")).toBeTrue();
  at.reports = at.reports.map((r) => ({ ...r, matters: r.matters.map((x) => ({ ...x, outcome: x.outcome + "。" })) }));
  again();
  expect(m.list().map((t) => t.id)).toEqual(["d4"]);
  expect(m.search("退款超时")).toEqual([]);
  expect(JSON.stringify(m.db.query("select * from gone").all())).not.toContain("a1");
});
test("a note belongs to a matter when its session wrote the path and it is about the same; not by words alone", () => {
  const note = (path: string, title: string, text: string): Page => ({ path, title, text, at: T });
  const { m, at, again } = setup(refund(), [], [note("work/pay.md", "退款", "退款超时：失败重试两次"), note("work/other.md", "退款超时旧笔记", "退款超时"), note("work/nas.md", "NAS", "备份")], { "claude-1": "写进 work/pay.md 和 work/nas.md 了" });
  expect(m.links("a1").filter((l) => l.kind === "note").map((l) => l.ref)).toEqual(["work/pay.md"]);
  at.notes = [];
  again();
  expect(m.links("a1").some((l) => l.kind === "note")).toBeFalse();
  expect(m.search("失败重试").map((h) => h.kind)).toEqual(["matter"]);
});
test("somebody is found by any of their names, and is gone from the search once they are forgotten", () => {
  const { m, at, again } = setup(refund(), [GU]);
  expect(m.search("老顾").map((h) => h.kind + " " + h.ref)).toContain("person ou_gu");
  at.people = [];
  again();
  expect(m.search("老顾").some((h) => h.kind === "person")).toBeFalse();
});
test("no password is indexed or shown", () => {
  const { m } = setup([], [], [{ path: "home/nas.md", title: "NAS", text: "放在客厅柜子里\n密码：sunflower\n备份每周一次", at: T }]);
  expect(m.search("sunflower")).toEqual([]);
  expect(m.search("备份每周")).toMatchObject([{ kind: "note", line: "备份每周一次" }]);
  expect(JSON.stringify(m.db.query("select * from words").all())).not.toContain("sunflower");
  expect(JSON.stringify(m.search("NAS 密码"))).not.toContain("sunflower");
});
test("a session is found by what was said in it", () => {
  const { m } = setup([], [], [], { "claude-1": "把超时从 10 秒改成 30 秒", "claude-2": "换图标" });
  expect(m.search("超时 改成 30 秒")).toMatchObject([{ kind: "session", ref: "claude-1" }]);
});
test("the questions people ask: the right matter comes up, and nothing where there is none", () => {
  const { m } = setup([report("2026-12-26", ...cases.docs.map(([id, title, text]) => matter(id!, title!, text!)))]);
  let first = 0, three = 0, silent = 0, sure = 0;
  const missed: string[] = [];
  for (const [q, want] of cases.qs as [string, string][]) {
    const hits = m.search(q), got = hits.map((h) => h.ref);
    if (want === "") { if (hits.every((h) => h.weak)) silent++; else missed.push(q + " -> " + got.join()); continue; }
    if (!hits[0]?.weak && got[0] === want) sure++;
    if (got[0] === want) first++;
    if (got.slice(0, 3).includes(want)) three++; else missed.push(q);
  }
  if (process.env.SHOW_MISSED) console.log({ first, three, silent, sure, missed });
  expect(first).toBeGreaterThanOrEqual(33);
  expect(sure).toBeGreaterThanOrEqual(28);
  expect(silent).toBe(6);
});
test("a matter that got a new name is found by the old one and the new one", () => {
  const { m } = setup(refund(), [GU]);
  m.rename("a1", "渠道对接");
  for (const q of ["渠道对接怎么样了", "退款超时最后怎么定的"]) expect(m.search(q)[0]).toMatchObject({ kind: "matter", ref: "a1", title: "渠道对接" });
});

const item = (kind: "date" | "todo", ref: string, title: string, more: Partial<Item> = {}): Item => ({ kind, ref, title, line: "2026-12-30 · 支付联调群", app: "lark", chat: "lark:oc_pay", at: T + DAY, circle: "work", ...more });
test("a date agreed in the same chat about the same belongs to it; the same words elsewhere are only a suggestion", () => {
  const { m, at, again } = setup(refund(), [GU], [], {}, [item("date", "p1", "退款超时上线"), item("date", "p2", "吃饭"), item("todo", "t1", "确认退款超时文档", { chat: "", app: "mail" }), item("todo", "t2", "退款超时的私事", { chat: "", app: "wechat", circle: "life" })]);
  expect(m.links("a1").filter((l) => l.kind === "date" || l.kind === "todo").map((l) => l.ref + " " + l.why)).toEqual(["p1 agreed"]);
  expect(m.maybe("a1").map((x) => x.kind + " " + x.ref + " " + x.why)).toEqual(["todo t1 words"]);
  expect(m.settle("a1", "todo", "t1", true)).toBeTrue();
  expect(m.links("a1").find((l) => l.ref === "t1")).toMatchObject({ kind: "todo", why: "said" });
  // What the user took away is not linked again, and not suggested.
  expect(m.unlink("a1", "date", "p1")).toBeTrue();
  at.items = at.items.map((x) => (x.ref === "p1" ? { ...x, title: "退款超时正式上线" } : x));
  at.reports = [...at.reports, report("2026-12-29", matter("c3", "退款超时", "上线了", { first: "a1", to: T + 3 * DAY }))];
  again();
  expect([m.links("a1").map((l) => l.ref).includes("p1"), m.links("a1").map((l) => l.ref).includes("t1"), m.maybe("a1")]).toEqual([false, true, []]);
  expect(m.search("吃饭")).toMatchObject([{ kind: "date", ref: "p2", line: "2026-12-30 · 支付联调群" }]);
  at.items = [];
  again();
  expect([m.search("吃饭"), m.links("a1").some((l) => l.kind === "todo")]).toEqual([[], false]);
});
const two = () => [...refund(), report("2026-12-27",
  matter("x1", "渠道对账 #4412", "差三笔", { state: "open", who: "ou_gu", name: "顾言", app: "lark", chat: "oc_ledger", where: "对账群" }),
  matter("x2", "账单核对", "#4412 里补上了", { who: "ou_gu", name: "顾言" }), matter("x3", "搬办公室", "一月搬", { who: "ou_gu", name: "顾言" }), matter("x4", "渠道对账 #4412", "家里的", { life: true, who: "ou_gu", name: "顾言" }))];
test("two that name the same number may be one; private life and what only shares a person are not suggested", () => {
  const { m } = setup(two(), [GU]);
  expect(m.maybe("x1").map((x) => x.ref + " " + x.why)).toEqual(["x2 number"]);
  expect(m.settle("x2", "matter", "x1", false)).toBeTrue();
  expect([m.maybe("x1"), m.maybe("x2")]).toEqual([[], []]);
  expect([m.merge("x1", "x4"), m.merge("x1", "x1"), m.merge("x1", "nothing")]).toEqual([false, false, false]);
});
test("merged matters stay one when the reports change, can be taken apart as they were, and are forgotten together", () => {
  const { m, at, again } = setup(two(), [GU]);
  m.rename("x2", "核对账单"); m.unlink("x2", "person", "ou_gu");
  expect(m.merge("x1", "x2")).toBeTrue();
  expect([m.get("x2"), m.get("x1")!.title, m.parts("x1")]).toEqual([undefined, "渠道对账 #4412", [{ id: "x2", title: "核对账单" }]]);
  // Both of the same day are there.
  expect(m.steps("x1").map((s) => s.text).sort()).toEqual(["#4412 里补上了", "差三笔"]);
  at.reports = [...at.reports, report("2026-12-29", matter("x5", "账单核对", "核完了", { first: "x2", to: T + 3 * DAY }))];
  again();
  expect(m.get("x1")).toMatchObject({ outcome: "核完了", state: "done" });
  expect(m.search("账单核对")[0]).toMatchObject({ ref: "x1" });
  expect([m.split("x1", "x2"), m.split("x1", "x2")]).toEqual([true, false]);
  expect([m.get("x1")!.outcome, m.get("x2")!.title, m.get("x2")!.outcome, m.links("x2").length, m.maybe("x1")]).toEqual(["差三笔", "核对账单", "核完了", 0, []]);
  m.merge("x1", "x2");
  expect(m.forget("x1")).toBeTrue();
  at.reports = at.reports.map((r) => ({ ...r, made: r.made + 1, matters: r.matters.map((x) => ({ ...x, outcome: x.outcome + "。" })) }));
  again();
  expect(m.list().map((t) => t.id).sort()).toEqual(["a1", "x3", "x4"]);
});
test("a group is found by its name, with what was talked about in it; a chat with one person is found by the person", () => {
  const { m } = setup([...refund(), report("2026-12-27", matter("y1", "请假", "批了", { who: "wechat:wx_gu", name: "老顾", app: "wechat", chat: "wx_gu", where: "老顾" }))], [GU]);
  expect(m.search("支付联调群")[0]).toMatchObject({ kind: "chat", ref: "lark:oc_pay", title: "支付联调群", line: "退款超时" });
  expect(m.search("老顾").some((h) => h.kind === "chat")).toBeFalse();
  expect(m.list("lark:oc_pay").map((t) => t.id)).toEqual(["a1"]);
});
test("nothing of a forgotten matter is left in the files", () => {
  const path = join(tempDir("matters-"), "m.sqlite"), at = { reports: [report("2026-12-26", matter("a1", "zebrafish migration", "quokka settled"))] };
  const m = new Matters(path, { reports: () => at.reports, people: () => [], notes: () => [], sessions: () => [], said: () => new Map(), mentions: () => false });
  m.sync(T);
  const all = () => ["", "-wal"].map((x) => (existsSync(path + x) ? readFileSync(path + x).toString("latin1") : "")).join("");
  expect(all()).toContain("quokka");
  m.forget("a1");
  expect(all()).not.toMatch(/quokka|zebrafish/);
  m.close();
});
