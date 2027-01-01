// What others said they would do, put on the list by a program. All invented.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { finish, items } from "../src/platforms/lark/board.ts";
import { notices } from "../src/platforms/lark/notify.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { promised, remindDue, unpromised } from "../src/platforms/lark/wait-seen.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const T = 1_800_000_000_000, HOUR = 3_600_000;
const ONE = { ref: "meeting:m1:1", who: "林知夏", key: "ou_lin", what: "周五前给接口文档", due: T + HOUR, source: "接口周会", quote: "文档我周五前给" };
let desk: Desk;
const told = () => notices(desk).filter((n) => n.text.includes("周五前给接口文档")).length;
beforeEach(() => { const api = new OncallApi("ou_me"); api.identity = () => "ou_me"; desk = new Desk(api, tempDir("seen-")); desk.set("locale", "zh"); desk.exec = async () => ""; });
afterEach(() => desk.db.close());

test("one ref is one item: added, the same, changed", () => {
  expect([promised(desk, ONE, T), promised(desk, ONE, T), promised(desk, { ...ONE, what: "周五前给接口文档和示例" }, T)]).toEqual(["added", "same", "changed"]);
  expect(items(desk)).toMatchObject([{ waits: "林知夏", what: "周五前给接口文档和示例", owner: "", seen: { source: "接口周会", key: "ou_lin" } }]);
});
test("ticked off, it stays off; taken off by its program, it may come back", () => {
  promised(desk, ONE, T);
  expect([unpromised(desk, ONE.ref), unpromised(desk, ONE.ref), items(desk).length]).toEqual([true, false, 0]);
  expect(promised(desk, ONE, T)).toBe("added");
  finish(desk, items(desk)[0]!.id, T);
  expect(promised(desk, { ...ONE, what: "别的说法" }, T)).toBe("over");
  expect(items(desk)).toEqual([]);
});
test("the user is reminded once, again only for a new time, and never without one", async () => {
  promised(desk, ONE, T);
  promised(desk, { ...ONE, ref: "meeting:m1:2", what: "没说时间的", due: undefined }, T);
  await remindDue(desk, T);
  expect(told()).toBe(0);
  await remindDue(desk, T + HOUR); await remindDue(desk, T + 2 * HOUR);
  promised(desk, ONE, T + 2 * HOUR);
  await remindDue(desk, T + 3 * HOUR);
  expect(told()).toBe(1);
  promised(desk, { ...ONE, due: T + 5 * HOUR }, T + 3 * HOUR);
  await remindDue(desk, T + 6 * HOUR);
  expect(told()).toBe(2);
});
test("what is missing is refused", () => { for (const bad of [{ who: " " }, { what: "" }, { ref: "" }, { who: "me" }, { due: NaN }]) expect(() => promised(desk, { ...ONE, ...bad }, T)).toThrow(); });
