// What a recorded meeting passes on: to-dos, what others said they would do, and a line in the daily report. Everything is made up.
import { beforeEach, expect, test } from "bun:test";
import { dayAt, Ledger } from "../src/daily.ts";
import { dailyPage } from "../src/platforms/oncall-daily.ts";
import { Meetings, type Recording } from "../src/meetings.ts";
import { finish, items } from "../src/platforms/lark/board.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { claim, metOn, spread, told, whose } from "../src/platforms/oncall-meetings.ts";
import { change, decide, look } from "../src/todos.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";

autoCleanupTempDirs();
const NOW = new Date(2026, 11, 15, 12).getTime(), DAY = 86_400_000, OWN = ["林知夏"];
let env: NodeJS.ProcessEnv, desk: Desk, store: Meetings;
beforeEach(() => { const dir = tempDir("met-"); env = { SHIKIGAMI_HOME: dir, OCS_HOME: dir, HOME: dir }; desk = new Desk(undefined, dir); store = new Meetings(":memory:"); });

const task = (text: string, who = "", due = "") => ({ kind: "task" as const, text, who, due, quote: text });
const rec = (id: string, at = NOW - DAY, version = "1"): Recording => ({ id, title: "茶馆周会 " + id, version, at: new Date(at).toISOString(), exact: true, seconds: 600, place: null, source: { app: "wetype", name: "" }, text: "", tasks: [], decisions: [], skipped: false });
const pass = (now = NOW) => spread(desk, env, store, OWN, now);
const todos = () => look(env, NOW).todos.filter((t) => t.state === "open").map((t) => [t.title, t.held ?? ""]);
const waits = () => items(desk).map((i) => [i.waits, i.what]);
const one = (text: string) => store.list().flatMap((m) => m.items).find((x) => x.text === text)!;

test("whose a task is: the user's own name, somebody else's, or nobody's", () => {
  store.put(rec("a"), [task("甲", "林知夏"), task("乙", "阿青"), task("丙"), task("丁", "说话人 2"), task("戊", "大家"), task("己", "知夏")], NOW);
  expect(["甲", "乙", "丙", "丁", "戊", "己"].map((t) => whose(store, one(t), OWN))).toEqual(["me", "other", "open", "open", "open", "open"]);
  expect(whose(store, one("乙"), [])).toBe("open"); // nothing tells yet who the user is
});
test("the user's go to the to-dos, others' to what waits, and nothing twice", () => {
  store.put(rec("a"), [task("订杯子", "林知夏", "2026-12-18"), task("交菜单", "阿青", "2026-12-18"), task("问房东"), { ...task("九点开门"), kind: "decided" }], NOW);
  pass(); pass();
  expect(todos()).toEqual([["订杯子", ""], ["问房东", "unsure"]]);
  expect(look(env, NOW).todos[0]).toMatchObject({ source: "recording", due: "2026-12-18", where: "茶馆周会 a", place: { id: "a" } });
  expect(waits()).toEqual([["阿青", "交菜单"]]);
  expect(items(desk)[0]!.seen).toMatchObject({ due: new Date(2026, 11, 18, 18).getTime(), source: "茶馆周会 a" });
  expect(told(desk, env, store, ["订杯子", "交菜单", "问房东"].map(one), OWN, NOW)).toEqual([{ by: "me", in: "todo" }, { by: "other", in: "wait" }, { by: "open", in: "todo" }]);
});
test("the user says whose it is: it moves, and the name is known from then on", () => {
  store.put(rec("a"), [task("交菜单", "阿青")], NOW); pass();
  claim(store, one("交菜单"), OWN); pass();
  expect([todos(), waits()]).toEqual([[["交菜单", ""]], []]);
  store.put(rec("b"), [task("买茶叶", "阿青")], NOW); pass();
  expect(todos()).toEqual([["交菜单", ""], ["买茶叶", ""]]);
  claim(store, one("交菜单"), OWN); pass();
  expect(waits()).toContainEqual(["阿青", "交菜单"]);
});
test("one without a name that is claimed is claimed alone", () => {
  store.put(rec("a"), [task("问房东"), task("修灯")], NOW); pass();
  claim(store, one("问房东"), OWN); pass();
  expect(todos()).toEqual([["问房东", ""], ["修灯", "unsure"]]);
});
test("an old recording passes nothing on by itself, only what the user says is theirs", () => {
  store.put(rec("old", NOW - 30 * DAY), [task("订杯子", "林知夏"), task("交菜单", "阿青"), task("问房东")], NOW); pass();
  expect([todos(), waits()]).toEqual([[], []]);
  claim(store, one("问房东"), OWN); pass();
  expect(todos()).toEqual([["问房东", ""]]);
});
test("what is taken out of a recording goes here too, and what the user ticked off stays so", () => {
  store.put(rec("a"), [task("订杯子", "林知夏"), task("修灯", "林知夏"), task("交菜单", "阿青"), task("送样品", "阿青")], NOW); pass();
  change(env, NOW, (s) => { decide(s, s.todos.find((t) => t.title === "修灯")!.id, "done", NOW); });
  finish(desk, items(desk).find((i) => i.what === "送样品")!.id, NOW);
  pass();
  expect([todos(), waits()]).toEqual([[["订杯子", ""]], [["阿青", "交菜单"]]]);
  store.drop(one("订杯子").id); store.drop(one("交菜单").id); pass();
  expect([todos(), waits()]).toEqual([[], []]);
  expect(look(env, NOW).todos.find((t) => t.title === "修灯")!.state).toBe("done");
});
test("the daily report has the meetings of that day, in order", () => {
  store.put(rec("late", NOW), [{ ...task("九点开门"), kind: "decided" }, task("订杯子"), { ...task("几张桌子"), kind: "open" }], NOW);
  store.put(rec("early", NOW - 3_600_000), [], NOW); store.put(rec("before", NOW - DAY), [], NOW);
  const from = new Date(2026, 11, 15).getTime();
  expect(metOn(store.list(), from, from + DAY)).toMatchObject([{ id: "early", decided: [] }, { id: "late", decided: ["九点开门"], tasks: 1, open: 1 }]);
});

test("imported Minutes stay out of to-dos and promises even beside a recording", () => {
  store.put(rec("minutes:sample"), [task("订茶叶", "林知夏"), task("订杯子", "阿青")], NOW);
  store.put(rec("a"), [task("交菜单", "林知夏")], NOW);
  pass();
  expect(todos()).toEqual([["交菜单", ""]]);
  expect(waits()).toEqual([]);
});

test("local Minutes choices do not feed the paired phone, shared tasks or promises", () => {
  const id = "minutes:" + "d".repeat(24);
  const [mine] = store.put(rec(id), [task("订杯子", OWN[0]), task("交菜单", "阿青")], NOW);
  store.set("daily:" + id, "on");
  store.set("todo:" + mine!.id, "on");
  pass();
  expect([todos(), waits()]).toEqual([[], []]);
  const ledger = new Ledger(":memory:");
  try {
    let reads = 0;
    const page = dailyPage(() => desk, () => ledger, () => NOW, () => [], undefined, () => { reads++; return store.list(); });
    const day = dayAt(NOW - DAY);
    expect(page.view(day, true)).toMatchObject({ meetings: [] });
    expect(reads).toBe(0);
    expect(page.view(day, false)).toMatchObject({ meetings: [{ id, tasks: 2 }] });
    expect(reads).toBe(1);
  } finally { ledger.close(); }
});
