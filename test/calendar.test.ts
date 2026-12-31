// Plans in the calendar of a chat app, against a made-up calendar and a made-up Mac: written once, moved whole, and what the user touched is left alone.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { calendarRound, clashes, Shut, type Calendar, type Meeting } from "../src/calendar.ts";
import { change, choose, look, moved, moves, noted, turnOff, turnOn, undo, waiting, wrote, type Entry, type Plan } from "../src/dates.ts";

const HOUR = 3_600_000, START = new Date(2026, 11, 28, 10).getTime(), at = (h: number) => START + h * HOUR;
let dir: string, env: NodeJS.ProcessEnv, now: number;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "calendar-")); env = { OCS_HOME: dir }; now = START; });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

type Row = Entry & { key: string; gone?: true; more?: string };
/** `cut`: the call with this number does its work and its answer is lost; `before`: it never arrives. */
class Lark implements Calendar {
  rows = new Map<string, Row>(); books = 0; deleted = false; n = 0; cut = 0; before = false; shut?: Shut["why"]; meetings: Meeting[] = []; calls: string[] = []; removed: string[] = [];
  private async step<T>(name: string, work: () => T): Promise<T> {
    this.calls.push(name);
    if (this.shut) throw new Shut(this.shut);
    const lost = ++this.n === this.cut;
    if (lost && this.before) throw new Shut("failed");
    const got = work();
    if (lost) throw new Shut("failed");
    return got;
  }
  may() { return this.step("may", () => {}); }
  make() { return this.step("make", () => { if (this.books === 0 || this.deleted) { this.books++; this.deleted = false; } return "book" + this.books; }); }
  there() { return this.step("there", () => !this.deleted); }
  read(_: string, id: string) { return this.step("read", () => { const r = this.rows.get(id)!; return r.gone ? undefined : { title: r.title, at: r.at, end: r.end, note: r.note, mark: JSON.stringify(r) }; }); }
  find(_: string, e: Entry) { return this.step("find", () => [...this.rows].find(([, r]) => !r.gone && r.title === e.title && r.at === e.at)?.[0]); }
  add(_: string, key: string, e: Entry) { return this.step("add", () => { const old = [...this.rows].find(([, r]) => r.key === key); if (old) return old[0]; const id = "e" + (this.rows.size + 1); this.rows.set(id, { ...e, key }); return id; }); }
  alter(_: string, id: string, e: Entry) { return this.step("alter", () => { Object.assign(this.rows.get(id)!, e); }); }
  remove(_: string, id: string) { return this.step("remove", () => { this.removed.push(id); this.rows.get(id)!.gone = true; }); }
  busy(from: number, to: number) { return this.step("busy", () => this.meetings.filter((m) => m.end > from && m.at < to)); }
  shown() { return [...this.rows.values()].filter((r) => !r.gone).map((r) => [r.title, r.at]); }
}
/** The app: what it does with Calendar on the Mac, by its own rules. */
class Mac {
  rows = new Map<string, { title: string; at: number; touched?: true }>(); taken: string[] = []; n = 0;
  write() {
    for (const p of waiting(look(env, now), now)) {
      if (!p.time || !("at" in p.time)) continue;
      const row = p.ref ? this.rows.get(p.ref) : undefined;
      if (p.ref && (!row || row.touched)) { wrote(env, p, p.state === "off" && !row ? "removed" : "hands", now); continue; }
      if (p.state === "off") { if (p.ref) { this.rows.delete(p.ref); this.taken.push(p.ref); } wrote(env, p, "removed", now); continue; }
      const ref = p.ref ?? [...this.rows].find(([, r]) => r.title === p.title && r.at === (p.time as { at: number }).at)?.[0] ?? "m" + ++this.n;
      this.rows.set(ref, { title: p.title, at: p.time.at });
      wrote(env, p, { ref }, now);
    }
  }
  /** `lost`: it is out, and the app was closed before it could say so. */
  move(lost = false) {
    for (const { plan, step } of moves(look(env, now), now)) {
      const row = this.rows.get(plan.ref!);
      if (step === "check") { moved(env, plan.id, row && !row.touched ? "still" : "touched", now); continue; }
      if (row?.touched) { moved(env, plan.id, "touched", now); continue; }
      if (row) { this.rows.delete(plan.ref!); this.taken.push(plan.ref!); }
      if (!lost) moved(env, plan.id, "moved", now);
    }
  }
  shown() { return [...this.rows.values()].map((r) => [r.title, r.at]); }
}
const told: string[] = [];
const round = async (lark: Lark | undefined) => { await calendarRound({ env, now: () => now, calendar: () => lark, note: (p) => p.from.who + " · " + p.where, clash: async (p) => { told.push(p.title); } }); now += 11 * 60_000; };
/** For a move, which has to follow a look within minutes. */
const quick = async (lark: Lark) => { const t = now; await round(lark); now = t + 20_000; };
const plan = (id: string, more: Partial<Plan> = {}): Plan => ({ id, source: "lark", chat: "lark:c", where: "Design", title: "Review " + id, time: { at: at(24) }, from: { who: "Mina", at: START, quote: "the words" }, state: "on", due: true, made: START, ...more });
const put = (...p: Plan[]) => change(env, now, (s) => { s.plans.push(...p); });
const get = (id = "a") => look(env, now).plans.find((p) => p.id === id)!;
const on = () => turnOn(env, ["lark"], "en", now);
const retime = (h: number, id = "a") => change(env, now, (s) => { Object.assign(s.plans.find((p) => p.id === id)!, { time: { at: at(h) }, due: true }); });
/** As an older version left it: written on the Mac. */
const older = (mac: Mac, id = "a") => { on(); put(plan(id)); change(env, now, (s) => { s.place = "mac"; }); mac.write(); change(env, now, (s) => { s.place = undefined; }); };

test("not turned on, an upgrade makes no calendar and asks nothing, whatever is left from before", async () => {
  const lark = new Lark(), mac = new Mac();
  older(mac); put(plan("b"), plan("d", { time: { day: "2026-12-30" } }));
  turnOff(env, now);
  await round(lark); mac.move(); await round(lark);
  expect(lark.calls).toEqual([]);
  expect(moves(look(env, now), now)).toEqual([]);
  expect(waiting(look(env, now), now).map((p) => p.id)).toEqual(["b", "d"]); // as before
});

test("what the user wrote down themselves goes where they chose although dates are off, and an overlap is not told again", async () => {
  const lark = new Lark();
  lark.meetings = [{ title: "Dentist", at: at(24), end: at(25) } as Meeting];
  put(plan("a", { own: true, from: { who: "", at: START, quote: "" }, where: "" }));
  told.length = 0;
  await round(lark);
  expect(lark.calls).toEqual([]); // nothing was chosen: the Mac has it
  expect(waiting(look(env, now), now).map((p) => p.id)).toContain("a");
  choose(env, "far", now);
  await round(lark); await round(lark);
  expect(lark.shown()).toEqual([["Review a", at(24)]]);
  expect(told).toEqual([]);
});

test("turned on, the calendar is made with the first entry that has an hour, and not before", async () => {
  const lark = new Lark();
  on(); put(plan("d", { time: { day: "2026-12-30" } }));
  await round(lark); await round(lark);
  expect(lark.calls).toEqual(["may"]);
  put(plan("a"));
  await round(lark);
  expect(lark.books).toBe(1);
  expect(lark.shown()).toEqual([["Review a", at(24)]]);
  expect([...lark.rows.values()][0]!.note).toBe("Mina · Design");
  expect(waiting(look(env, now), now).map((p) => p.id)).toEqual(["d"]); // a day is for Reminders
  const calls = lark.calls.length;
  await round(lark);
  expect(lark.calls.length).toBe(calls); // nothing to do costs nothing
});

test("without Lark or without the permission it stays on the Mac; with an expired login it waits", async () => {
  on(); put(plan("a"));
  await round(undefined);
  expect(waiting(look(env, now), now)).toHaveLength(1);
  change(env, now, (s) => { s.place = undefined; });
  const lark = new Lark(); lark.shut = "signin";
  await round(lark);
  expect(look(env, now)).toMatchObject({ stuck: { why: "signin" } });
  expect(waiting(look(env, now), now)).toEqual([]);
  lark.shut = "scope";
  await round(lark);
  expect(look(env, now)).toMatchObject({ place: "mac", stuck: { why: "scope" } });
  expect(waiting(look(env, now), now)).toHaveLength(1);
  expect(lark.rows.size).toBe(0);
});

test("moved, called off, brought back: the same calendar follows", async () => {
  const lark = new Lark();
  on(); put(plan("a")); await round(lark);
  retime(30); await round(lark);
  expect(lark.shown()).toEqual([["Review a", at(30)]]);
  expect(lark.rows.size).toBe(1);
  undo(env, "a", now); await round(lark);
  expect(lark.shown()).toEqual([]);
  expect(get().due).toBeUndefined();
  change(env, now, (s) => { Object.assign(s.plans[0]!, { state: "on", due: true }); }); await round(lark);
  expect(lark.shown()).toEqual([["Review a", at(30)]]);
});

test("what the user changed or deleted there is never changed or removed again", async () => {
  for (const hand of [(r: Row) => { r.title = "Mine"; }, (r: Row) => { r.more = "a reminder"; }, (r: Row) => { r.gone = true; }]) for (const then of [() => retime(30), () => undo(env, "a", now)]) {
    change(env, now, (s) => { s.plans = []; });
    const lark = new Lark();
    on(); put(plan("a")); await round(lark);
    hand(lark.rows.get("e1")!); const as = JSON.stringify(lark.rows.get("e1"));
    then(); await round(lark); await round(lark);
    expect(JSON.stringify(lark.rows.get("e1"))).toBe(as);
    expect(lark.removed).toEqual([]);
    expect(lark.rows.size).toBe(1);
    expect(get().hands === true || (get().state === "off" && !get().far)).toBeTrue();
  }
});

test("cut off at any call, before or after it took effect, there is one entry and nothing of others is removed", async () => {
  for (const before of [false, true]) for (let cut = 1; cut <= 24; cut++) {
    now = START; change(env, now, (s) => { for (const k of Object.keys(s)) if (k !== "read" && k !== "seen") delete (s as unknown as Record<string, unknown>)[k]; s.plans = []; });
    const lark = new Lark(); lark.cut = cut; lark.before = before;
    lark.rows.set("own", { title: "Not ours", at: at(24), end: at(25), note: "", key: "" });
    on(); put(plan("a"));
    for (let i = 0; i < 3; i++) await round(lark);
    expect([cut, before, lark.shown()]).toEqual([cut, before, [["Not ours", at(24)], ["Review a", at(24)]]]);
    retime(30); for (let i = 0; i < 3; i++) await round(lark);
    expect([cut, before, lark.shown()]).toEqual([cut, before, [["Not ours", at(24)], ["Review a", at(30)]]]);
    undo(env, "a", now); for (let i = 0; i < 3; i++) await round(lark);
    expect([cut, before, lark.shown()]).toEqual([cut, before, [["Not ours", at(24)]]]);
    expect(lark.books).toBe(1);
    expect(lark.removed).not.toContain("own");
    expect(get().hands).toBeUndefined();
  }
});

test("the answer to adding was lost: the next look searches first, and adds only what is not there", async () => {
  const lark = new Lark(), mac = new Mac();
  older(mac); await quick(lark); mac.move();
  const add = lark.add.bind(lark);
  lark.add = async (...a) => { await add(...a); throw new Shut("failed"); };
  await round(lark);
  expect(get().far).toMatchObject({ id: "" });
  expect(moves(look(env, now), now)).toEqual([]); // the Mac's is not touched before the new one is certain
  lark.calls = []; lark.add = add;
  await round(lark);
  expect(lark.calls).toContain("find");
  expect(lark.calls).not.toContain("add");
  expect(lark.rows.size).toBe(1);
  // It never arrived: searched for, not there, added.
  lark.rows.clear(); change(env, now, (s) => { s.plans[0]!.far!.id = ""; }); lark.calls = [];
  await round(lark);
  expect(lark.calls.indexOf("find")).toBeLessThan(lark.calls.indexOf("add"));
  expect(lark.calls).toContain("add");
  expect(lark.rows.size).toBe(1);
  mac.move();
  expect([lark.shown().length, mac.rows.size]).toEqual([1, 0]);
});

test("the move from the Mac: one after the other, cut off anywhere, never two for good and never none", async () => {
  for (const lost of [false, true]) for (const before of [false, true]) for (let cut = 0; cut <= 12; cut++) {
    now = START; change(env, now, (s) => { for (const k of Object.keys(s)) if (k !== "read" && k !== "seen") delete (s as unknown as Record<string, unknown>)[k]; s.plans = []; });
    const lark = new Lark(), mac = new Mac(); lark.cut = cut; lark.before = before;
    older(mac);
    for (let i = 0; i < 6; i++) {
      await round(lark);
      expect(mac.rows.size + lark.shown().length).toBeGreaterThan(0);
      mac.move(lost && i < 4);
      expect(mac.rows.size + lark.shown().length).toBeGreaterThan(0);
      await quick(lark);
      now += 11 * 60_000;
    }
    mac.move();
    expect([cut, mac.shown(), lark.shown()]).toEqual([cut, [], [["Review a", at(24)]]]);
    expect(lark.rows.size).toBe(1);
    expect(get()).toMatchObject({ state: "on" });
    expect(get().ref).toBeUndefined();
  }
});

test("while the app is closed nothing moves, and what is over stays where it is", async () => {
  const lark = new Lark(), mac = new Mac();
  older(mac); await round(lark); await round(lark);
  expect(lark.rows.size).toBe(0);
  now = at(25);
  expect(moves(look(env, now), now)).toEqual([]);
  expect(mac.rows.size).toBe(1);
});

test("changed on the Mac before or during the move: that one stays, and the new one goes", async () => {
  const lark = new Lark(), mac = new Mac();
  older(mac); await quick(lark);
  mac.rows.get("m1")!.touched = true;
  mac.move(); await quick(lark);
  expect([mac.rows.size, lark.rows.size, lark.books]).toEqual([1, 0, 0]);
  // During it.
  change(env, now, (s) => { s.plans = []; }); older(mac, "b"); await quick(lark); mac.move(); await quick(lark);
  expect(lark.shown()).toHaveLength(1);
  const ref = get("b").ref!; mac.rows.get(ref)!.touched = true;
  mac.move(); await round(lark);
  expect(lark.shown()).toEqual([]);
  expect(mac.rows.has(ref)).toBeTrue();
  expect(mac.taken).toEqual([]);
});

test("moved to another hour in the middle of it: whichever stays has the new hour", async () => {
  for (const touched of [false, true]) {
    now = START; change(env, now, (s) => { s.plans = []; s.place = undefined; s.book = undefined; });
    const lark = new Lark(), mac = new Mac();
    older(mac); await quick(lark); mac.move(); await quick(lark);
    retime(30);
    expect(moves(look(env, now), now)).toEqual([]); // first the new one is right
    await quick(lark);
    if (touched) mac.rows.get("m1")!.touched = true;
    mac.move(); mac.rows.forEach((r) => { delete r.touched; }); await round(lark); mac.write();
    expect([mac.shown(), lark.shown()]).toEqual(touched ? [[["Review a", at(30)]], []] : [[], [["Review a", at(30)]]]);
  }
});

test("changed in Lark during the move: that one stays, and the one on the Mac goes", async () => {
  const lark = new Lark(), mac = new Mac();
  older(mac); await quick(lark); mac.move(); await quick(lark);
  lark.rows.get("e1")!.title = "Mine"; retime(30);
  await round(lark); mac.move();
  expect([mac.shown(), lark.shown()]).toEqual([[], [["Mine", at(24)]]]);
});

test("back to the Mac: the same way round", async () => {
  const lark = new Lark(), mac = new Mac();
  on(); put(plan("a")); await round(lark);
  choose(env, "mac", now);
  mac.write(); expect(mac.rows.size).toBe(0); // not before it was looked at
  await round(lark); mac.write();
  expect([mac.rows.size, lark.shown().length]).toEqual([1, 1]);
  await round(lark);
  expect([mac.shown(), lark.shown()]).toEqual([[["Review a", at(24)]], []]);
  // One that the user has changed there stays there.
  change(env, now, (s) => { s.plans = []; }); choose(env, "far", now); put(plan("b")); await round(lark);
  lark.rows.get("e2")!.title = "Mine"; choose(env, "mac", now); await round(lark); mac.write(); await round(lark);
  expect(lark.shown()).toEqual([["Mine", at(24)]]);
  expect(mac.rows.size).toBe(1);
});

test("the user deleted the whole calendar: it is said, and none is made until they choose it again", async () => {
  const lark = new Lark();
  on(); put(plan("a")); await round(lark);
  lark.deleted = true; put(plan("b")); await round(lark); await round(lark);
  expect(look(env, now).stuck?.why).toBe("gone");
  expect(lark.books).toBe(1);
  choose(env, "far", now); await round(lark);
  expect(lark.books).toBe(2);
  expect(lark.rows.size).toBe(2);
});

test("what cannot be read is left alone, and one failure does not hold up the others", async () => {
  const lark = new Lark();
  on(); put(plan("a"), plan("b", { time: { at: at(48) } })); await round(lark);
  undo(env, "a", now); retime(50, "b");
  const read = lark.read.bind(lark);
  lark.read = async (b, id) => { if (id === "e1") throw new Shut("failed"); return read(b, id); };
  await round(lark);
  expect(lark.removed).toEqual([]);
  expect(lark.shown()).toEqual([["Review a", at(24)], ["Review b", at(50)]]);
  lark.read = read; await round(lark);
  expect(lark.removed).toEqual(["e1"]);
});

test("two things at once are said once; an invitation for the same makes no second entry", async () => {
  const lark = new Lark(); told.length = 0;
  lark.meetings = [{ title: "Standup", at: at(24) + HOUR / 2, end: at(26), by: "Lin" }];
  on(); put(plan("a")); await round(lark); await round(lark);
  expect(told).toEqual(["Review a"]);
  expect(clashes(look(env, now), now)).toMatchObject([{ plan: { clash: { minutes: 30 } } }]);
  noted(env, "a", now);
  expect(clashes(look(env, now), now)).toEqual([]);
  lark.meetings = [{ title: "Budget", at: at(48), end: at(49), by: "Mina" }];
  put(plan("b", { time: { at: at(48) } })); await round(lark);
  expect(lark.rows.size).toBe(1);
  expect(get("b").due).toBeUndefined();
  // With another plan, as long as both are there.
  put(plan("d", { time: { at: at(24) } })); await round(lark);
  expect(clashes(look(env, now), now)).toMatchObject([{ plan: { id: "d" }, other: { id: "a" } }]);
  undo(env, "a", now);
  expect(clashes(look(env, now), now)).toEqual([]);
});
