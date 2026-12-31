import { afterEach, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import type { Desk } from "../src/platforms/lark/oncall.ts";
import { pulseOf } from "../src/platforms/lark/oncall-pulse.ts";

const open: Database[] = [];
afterEach(() => { for (const db of open.splice(0)) db.close(); });
const NOW = new Date(2026, 11, 31, 15).getTime(), MIN = 60_000;
function desk(app: string, events: [number, string, string][], rooms: object[] = [], more: object = {}): Desk {
  const db = new Database(":memory:");
  open.push(db);
  db.exec("create table events(at integer,chat text,state text,run text)");
  for (const [at, chat, state] of events) db.run("insert into events values(?,?,?,'')", [at, chat, state]);
  return { app, db, plan: () => ({}), trial: () => false, get: () => undefined, rooms: () => rooms, ...more } as unknown as Desk;
}
const room = (chat: string, status: string, at: number, until = NOW + MIN) => ({ run: "r", status, at, until, target: { chat } });
const of = (...desks: Desk[]) => pulseOf(desks, NOW, (d, chat) => d.app + ":" + chat);

test("counts what was found in the chat since midnight, over all apps", () => {
  const lark = desk("lark", [[NOW - 20 * 60 * MIN, "a", "delivered"], [NOW - 9 * MIN, "a", "delivered"], [NOW - 3 * MIN, "a", "delivered"], [NOW - 2 * MIN, "b", "sending"], [NOW - MIN, "b", "review"]]);
  expect(of(lark, desk("slack", [[NOW - 5 * MIN, "c", "delivered"]]))).toEqual({
    writing: [], today: 3, replied: [{ app: "lark", name: "lark:a", at: NOW - 3 * MIN }, { app: "slack", name: "slack:c", at: NOW - 5 * MIN }] as never,
  });
});

test("names whom an answer is written for, and nobody while it is paused, tried out or given up", () => {
  const rooms = [room("a", "drafting", NOW - MIN), room("b", "drafting", NOW - 1), room("c", "queued", NOW), room("d", "drafting", NOW - 9 * MIN, NOW - MIN)];
  expect(of(desk("lark", [], rooms)).writing.map((x) => x.name)).toEqual(["lark:b", "lark:a"]);
  expect(of(desk("lark", [], rooms, { trial: () => true })).writing).toEqual([]);
  expect(of(desk("lark", [], rooms, { get: () => ({ at: 1 }) })).writing).toEqual([]);
});
