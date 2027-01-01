// One matter under several names: joined where it is plain, asked about where it is not, and parted again. All made up.
import { beforeEach, expect, test } from "bun:test";
import { join } from "node:path";
import type { Answer } from "../src/confined.ts";
import { after, dayAt, dailyPath, Ledger, make, type Deps, type Matter, type Word } from "../src/daily.ts";
import { ends, mark, rootOf, standings } from "../src/daily-ends.ts";
import { doubtful, plain, settle, split, told, wondered } from "../src/daily-kin.ts";
import { Matters } from "../src/matters.ts";
import { memoryPage, sourcesOf } from "../src/platforms/oncall-memory.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const at = (d: number, h = 10) => new Date(2026, 11, d, h).getTime(), day = (d: number) => "2026-12-" + String(d).padStart(2, "0"), NOW = at(29, 12);
let l: Ledger;
beforeEach(() => { l = new Ledger(":memory:"); });
const m = (id: string, d: number, title: string, more: Partial<Matter> = {}): Matter => ({ id, title, outcome: title + "，在做", state: "open", who: "ou_gu", name: "顾言", group: false, others: [], app: "lark", chat: "oc_pay", where: "", from: at(d), to: at(d, 11), sent: 1, session: "claude-1", sessionName: "退款接口", life: false, ...more });
const put = (d: number, ...matters: Matter[]) => l.put({ day: day(d), made: at(d, 23), headline: "", matters, decided: [], open: [], tries: 1 });
const roots = () => l.reports().flatMap((r) => r.matters.map((x) => x.id + ":" + rootOf(x)));

test("the same words in the same place are one matter, without an AI", () => {
  put(26, m("a", 26, "退款接口超时"));
  put(27, m("b", 27, "退款接口超时问题"));
  put(28, m("c", 28, "退款接口超时", { first: "b" }));
  expect(plain(l, NOW)).toBe(1);
  expect(roots()).toEqual(["a:a", "b:a", "c:a"]);
  // The report stays as it was written.
  expect(l.raw().flatMap((r) => r.matters.map((x) => x.first))).toEqual([undefined, undefined, "b"]);
});
test("what only looks alike is not joined by its words", () => {
  const apart: [string, Matter, Matter][] = [
    ["another release", m("a", 26, "Release Starmap v1.8.2"), m("b", 27, "Release Starmap v1.8.3")],
    ["another place", m("a", 26, "退款接口超时"), m("b", 27, "退款接口超时", { who: "ou_x", chat: "oc_x", session: "claude-2" })],
    ["the next weekly", m("a", 15, "写项目周报总结", { state: "done" }), m("b", 22, "写项目周报总结")],
    ["work and private life", m("a", 26, "退款接口超时"), m("b", 27, "退款接口超时", { life: true })],
  ];
  for (const [why, a, b] of apart) {
    l = new Ledger(":memory:");
    put(Number(new Date(a.from).getDate()), a); put(Number(new Date(b.from).getDate()), b);
    expect([why, plain(l, NOW)]).toEqual([why, 0]);
  }
  // Two of one day were told apart when both were in sight: that is not even a question.
  l = new Ledger(":memory:");
  put(26, m("a", 26, "退款接口超时"), m("b", 26, "退款接口超时"));
  expect([plain(l, NOW), doubtful(l, NOW, false)]).toEqual([0, []]);
});
test("what may be one goes along in the question of the day, once, and costs no question of its own", async () => {
  put(26, m("a", 26, "退款接口超时"));
  put(27, m("b", 27, "退款渠道响应慢"), m("c", 27, "搬办公室", { chat: "", session: "claude-3", who: "" }));
  const asked: string[] = [], schemas: object[] = [], word = (id: string, agent: boolean): Word => ({ app: "lark", chat: "oc_pay", where: "顾言", direct: true, id, at: at(28), who: "ou_gu", name: "顾言", text: "退款", mine: agent, agent });
  let now = at(29, 5), say = (): Answer => ({ ok: true, text: JSON.stringify({ headline: "", matters: [], same: [{ pair: 1, one: "yes" }, { pair: 9, one: "yes" }] }) });
  const d: Deps = { now: () => now, ledger: l, lang: () => "zh", ask: async (q, schema) => { asked.push(q); schemas.push(schema); return say(); }, gather: async () => ({ words: [word("1", false), word("2", true)], work: [], decided: [], open: [] }), sent: async () => [] };
  now = at(28, 20);
  await make(d, day(28), new AbortController().signal);
  expect(asked[0]).not.toContain("Pairs:"); // the day goes on
  now = at(29, 5);
  await make(d, day(28), new AbortController().signal);
  expect(asked).toHaveLength(2);
  expect(asked[1]!.split("Pairs:\n")[1]!.split("\nLines:")[0]!.split("\n")).toHaveLength(1);
  expect(JSON.stringify(schemas[1])).toContain('"same"');
  expect(roots()).toEqual(["a:a", "b:a", "c:c"]);
  await make(d, day(28), new AbortController().signal);
  expect(asked[2]).not.toContain("Pairs:");
});
test("the AI's no is final, its doubt goes to the user, one a day, and nonsense changes nothing", () => {
  put(26, m("a", 26, "退款接口超时"), m("x", 26, "导出报表太慢", { chat: "oc_x" }));
  put(27, m("b", 27, "退款渠道响应慢"), m("y", 27, "报表导出改后台", { chat: "oc_x" }));
  const pairs = () => doubtful(l, NOW, false), of = (id: string) => pairs().findIndex((p) => p.a.id === id) + 1;
  for (const bad of ["", "null", "{}", '{"same":[null,{"pair":1.5,"one":"yes"},{"pair":1,"one":"maybe"}]}']) settle(l, pairs(), bad, NOW);
  expect(pairs().map((p) => p.a.id).sort()).toEqual(["a", "x"]);
  settle(l, pairs(), JSON.stringify({ same: [{ pair: of("a"), one: "unsure" }, { pair: of("x"), one: "unsure" }] }), NOW);
  expect(pairs()).toEqual([]);
  const first = wondered(l, NOW)!;
  expect(told(l, first.id, true, NOW)).toBeTrue();
  expect(told(l, first.id, true, NOW)).toBeFalse();
  expect(wondered(l, NOW)).toBeUndefined();
  const second = wondered(l, NOW + 86_400_000)!;
  expect(second.id).not.toBe(first.id);
  expect(told(l, second.id, false, NOW + 86_400_000)).toBeTrue();
  expect(wondered(l, NOW + 3 * 86_400_000)).toBeUndefined();
  // Taken back.
  expect(told(l, second.id, true, NOW + 86_400_000)).toBeTrue();
  expect(new Set(roots().map((r) => r.split(":")[1])).size).toBe(2);
  expect(told(l, "no:such", true, NOW)).toBeFalse();
  // Nobody answers: it goes away by itself.
  l = new Ledger(":memory:");
  put(26, m("a", 26, "退款接口超时")); put(27, m("b", 27, "退款渠道响应慢"));
  settle(l, doubtful(l, NOW, false), '{"same":[{"pair":1,"one":"unsure"}]}', NOW);
  expect([wondered(l, NOW)?.id, wondered(l, NOW + 15 * 86_400_000)]).toEqual(["a:b", undefined]);
});
test("a wrong join comes apart for good, whoever made it", () => {
  put(26, m("a", 26, "退款接口超时"));
  put(27, m("b", 27, "退款接口超时"));
  put(28, m("c", 28, "退款接口超时", { first: "b" }));
  put(29, m("d", 29, "别的事", { first: "a" }));
  plain(l, NOW);
  expect(roots()).toEqual(["a:a", "b:a", "c:a", "d:a"]);
  // What came along with it goes with it.
  expect(split(l, "c", NOW)).toBe("b");
  expect(roots()).toEqual(["a:a", "b:b", "c:b", "d:a"]);
  expect(plain(l, NOW)).toBe(0);
  // The AI took it for the matter when it made the report.
  expect(split(l, "d", NOW)).toBe("d");
  expect(roots()).toEqual(["a:a", "b:b", "c:b", "d:d"]);
  expect([split(l, "a", NOW), split(l, "none", NOW)]).toEqual([undefined, undefined]);
  expect([told(l, "c:a", true, NOW), told(l, "d:a", true, NOW)]).toEqual([true, true]);
  expect(roots()).toEqual(["a:a", "b:a", "c:a", "d:a"]);
});
test("how one ended goes along, and comes back when they part", () => {
  put(26, m("a", 26, "退款接口超时"));
  put(27, m("b", 27, "退款接口超时"));
  mark(l, "b", true, at(28));
  plain(l, NOW);
  const state = (id: string) => standings(l, NOW).of(l.reports().flatMap((r) => r.matters).find((x) => x.id === id)!).state;
  expect([state("a"), state("b")]).toEqual(["done", "done"]);
  split(l, "b", NOW);
  expect([state("a"), state("b"), ends(l).has("a")]).toEqual(["open", "done", false]);
});

test("the page: one matter with all its days, the user's name and cuts kept, parted again, and what was forgotten stays so", () => {
  const home = tempDir("kin-"), env = { SHIKIGAMI_HOME: home, HOME: home }, now = Date.now(), DAY = 86_400_000;
  l = new Ledger(dailyPath(env));
  const one = (id: string, ago: number, title: string, more: Partial<Matter> = {}) => m(id, 1, title, { from: now - ago * DAY, to: now - ago * DAY, ...more });
  const file = (d: string, ...matters: Matter[]) => l.put({ day: d, made: now, headline: "", matters, decided: [], open: [], tries: 1 });
  file(after(dayAt(now), -4), one("a", 4, "退款接口超时"));
  file(after(dayAt(now), -3), one("b", 3, "退款渠道响应慢", { chat: "oc_two" }), one("z", 3, "搬办公室", { chat: "oc_z", session: "", who: "" }));
  const desk = { db: l.db, get: () => "zh" } as never, sources = { ...sourcesOf(() => desk, env, (() => ({ list: () => [], share: () => new Map(), says: () => false })) as never, () => null), people: () => [] };
  const page = memoryPage(() => desk, env, undefined, () => new Matters(join(home, "m.sqlite"), sources));
  type View = { matters: { id: string; title: string }[]; pair?: { id: string; a: { title: string }; b: { title: string } } };
  const view = () => page.view("") as View, ids = () => view().matters.map((x) => x.id).sort();
  expect(ids()).toEqual(["a", "b", "z"]);
  page.rename("b", "渠道的事");
  page.unlink("b", "chat", "lark:oc_two");
  l.db.query("insert into pairs values('a','b','unsure',?)").run(now);
  expect(view().pair).toMatchObject({ id: "a:b", a: { title: "退款接口超时" }, b: { title: "渠道的事" } });
  expect(page.view("ou_gu")).not.toHaveProperty("pair");
  expect(page.same("a:b", true)).toBeTrue();
  expect([ids(), view().pair]).toEqual([["a", "z"], undefined]);
  const got = page.one("a") as { title: string; steps: { id: string; apart?: true }[]; links: { ref: string }[] };
  expect([got.title, got.steps.map((s) => [s.id, s.apart]), got.links.some((x) => x.ref === "lark:oc_two")]).toEqual(["渠道的事", [["a", undefined], ["b", true]], false]);
  expect([page.split("a", "a"), page.split("a", "z"), page.split("a", "b")]).toEqual([false, false, true]);
  expect(ids()).toEqual(["a", "b", "z"]);
  // Forgotten first, and joined afterwards.
  page.forget("b");
  expect(page.same("b:a", true)).toBeTrue();
  expect([ids(), JSON.stringify(page.one("a"))]).toEqual([["a", "z"], expect.not.stringContaining("渠道响应慢")]);
  l.close();
});
