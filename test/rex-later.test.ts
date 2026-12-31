// On-call that was set up before Rex moves into it by itself. Rex, launchd and the clock are made up.
import { beforeEach, expect, test } from "bun:test";
import { rexArrived, rexInstead, type RexDeps } from "../src/platforms/lark/rex-later.ts";

let notes: Map<string, unknown>, at: number, asked: number, d: RexDeps;
const desk = { get: <T>(k: string) => notes.get(k) as T | undefined, set: (k: string, v: unknown) => { notes.set(k, v); } };
beforeEach(() => {
  notes = new Map(); at = 10 * 3600_000; asked = 0;
  d = { now: () => at, mine: () => true, rex: () => "/x/rex", answers: async () => { asked++; return true; }, busy: () => false, app: () => null };
});

test("it ends for Rex only in a quiet moment, once Rex answers", async () => {
  let rex: string | null = null, busy = true, works = false;
  const arrived = rexArrived(desk, { ...d, rex: () => rex, busy: () => busy, answers: async () => works }), look = () => { at += 61_000; return arrived(); };
  busy = false; expect(await look()).toBe(false); // no Rex
  rex = "/x/rex"; busy = true; works = true; expect(await look()).toBe(false); // writing or sending
  busy = false; works = false; expect(await look()).toBe(false); // there, but not working yet
  works = true; expect(await look()).toBe(true);
  expect(await arrived()).toBe(false); // not on every round
});

test("a message that comes while Rex is asked still goes first", async () => {
  let busy = false;
  expect(await rexArrived(desk, { ...d, busy: () => busy, answers: async () => { busy = true; return true; } })()).toBe(false);
});

test("the login item looks after the tab then, and does without Rex for an hour if that fails", async () => {
  expect(await rexInstead(desk, d)).toBe("/x/rex");
  expect(notes.get("supervisor")).toBe(process.pid);
  // It started again and on-call never came up in the tab: the note is still there.
  expect(await rexInstead(desk, d)).toBeNull();
  expect(notes.get("supervisor")).toBeNull();
  expect(await rexArrived(desk, d)()).toBe(false);
  at += 3600_001;
  expect(await rexInstead(desk, d)).toBe("/x/rex");
  notes.set("rexFailed", null); // it came up
  expect(await rexInstead(desk, d)).toBe("/x/rex");
});

test("on-call in a tab, or started by hand, stays what it is", async () => {
  notes.set("supervisor", 7);
  expect(await rexInstead(desk, { ...d, mine: () => false })).toBeNull();
  expect(await rexArrived(desk, { ...d, mine: () => false })()).toBe(false);
  expect([asked, notes.get("supervisor")]).toEqual([0, 7]);
});

test("without Rex nothing changes", async () => {
  expect(await rexInstead(desk, { ...d, rex: () => null })).toBeNull();
  expect(notes.get("rexFailed")).toBeUndefined();
});
