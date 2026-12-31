// The days that the app draws. All names, ids and calendars are invented.
import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { join } from "node:path";
import { change } from "../src/dates.ts";
import { agenda, type Ask } from "../src/platforms/lark/agenda.ts";
import { setLeave } from "../src/platforms/lark/away.ts";
import { followAhead, followBefore, type Followup } from "../src/platforms/lark/followup.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { datesPage } from "../src/platforms/oncall-dates.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const ME = "ou_me", LIN = "ou_lin", OWEN = "ou_owen", HOUR = 3_600_000, DAY = 24 * HOUR;
type Row = Record<string, any>;
const t = (day: number, h = 0, m = 0) => new Date(2027, 0, day, h, m).getTime(), iso = (x: number) => new Date(x).toISOString();
const secs = (x: number) => ({ timestamp: String(x / 1000) }), row = (summary: string, from: number, to: number, more: Row = {}): Row => ({ summary, start_time: secs(from), end_time: secs(to), ...more });
let desk: Desk, now: number, me: string, mine: Row[], ours: Row[] | Error, busy: Record<string, [number, number][]>, shown: Row[], fail: string, calls: string[][], books: Row[] | undefined, extra: Record<string, Row[]>;
beforeEach(() => {
  now = t(6, 12); me = ME; mine = []; ours = []; busy = {}; shown = []; fail = ""; calls = []; books = undefined; extra = {};
  const api = new OncallApi();
  api.identity = () => me;
  api.get = async (...a: string[]) => {
    calls.push(a);
    if (fail) throw Error(fail);
    const read = (flag: string) => (a.includes(flag) ? JSON.parse(a[a.indexOf(flag) + 1]!) : {});
    if (a[1] === "calendars" && a[2] === "list") { if (!books) throw Error("list failed"); return { calendar_list: books, has_more: false }; }
    if (a[2] === "primary") return { calendars: [{ calendar: { calendar_id: "main" } }] };
    if (a[1] === "freebusys") return { freebusy_list: (busy[read("--data").user_id] ?? []).map(([x, y]) => ({ start_time: iso(x), end_time: iso(y), rsvp_status: "accept" })) };
    if (a[0] === "api") return { calendars: [{ calendar: { calendar_id: "theirs", role: shown.length > 0 ? "reader" : "free_busy_reader" } }] };
    if (a[2] === "instance_view") {
      const id = read("--params").calendar_id;
      if (id === "book" && ours instanceof Error) throw ours;
      if (id.startsWith("own-")) { if (!extra[id]) throw Error("instance_view failed 191004"); return { items: extra[id] }; }
      return { items: id === "main" ? mine : id === "book" ? ours : shown };
    }
    throw Error("unexpected " + a.join(" "));
  };
  desk = new Desk(api, join(tempDir("agenda-"), "oncall"));
  desk.set("plan", { owner: ME, epoch: "one", allSince: 0, targets: {}, excluded: [] });
});
afterEach(() => desk.db.close());
const get = (over: Partial<Ask> = {}) => agenda(desk, { from: "2027-01-04", days: 7, with: [], chosen: true, followed: (d, list) => list.map((f) => ({ id: d.ref + ":" + f.id })), desks: [desk], now, ...over }) as Promise<Row>;
const lin = { id: LIN, name: "Lin", key: LIN }, owen = { id: OWEN, name: "Owen", key: OWEN };
const dates = (plans: Row[], place: "far" | "mac" = "far") => {
  const env = { ...process.env, OCS_HOME: tempDir("agenda-dates-") };
  change(env, now, (s) => { s.place = place; if (place === "far") s.book = "book"; for (const p of plans) s.plans.push({ source: "lark", chat: "lark:c", where: "Mina", from: { who: "Mina", at: now, quote: "see you" }, made: now, state: "on", ...p } as never); });
  return datesPage(env, () => null, () => now);
};
const ask = (id: string, over: Partial<Followup>) => desk.set("follow:" + id, { id, account: ME, chat: "oc_lin", name: "Lin", scope: "person", wish: "is it done", noted: now - 5 * DAY, due: now, state: "set", ...over });

test("the user's own calendar, without what they declined or what was called off", async () => {
  mine = [row("Weekly", t(5, 10), t(5, 11), { location: { name: "Room 3" }, event_organizer: { user_id: LIN, display_name: "Lin" } }), row("My own", t(4, 9), t(4, 10), { event_organizer: { user_id: ME, display_name: "Me" } }), row("Declined", t(5, 10), t(5, 11), { self_rsvp_status: "decline" }), row("Off", t(5, 10), t(5, 11), { status: "cancelled" }),
    { summary: "Fair", start_time: { date: "2027-01-03" }, end_time: { date: "2027-01-06" } }, { summary: "One day", start_time: { date: "2027-01-08" }, end_time: { date: "2027-01-08" } }, row("Before", t(3, 9), t(3, 10)), row("After", t(11), t(11, 1))];
  const x = await get();
  expect(x).toMatchObject({ lark: true, why: "", colleagues: true });
  expect(x.events).toEqual([
    { title: "Fair", from: iso(t(3)), to: iso(t(6)), day: "2027-01-03", last: "2027-01-05", where: "", by: "" }, { title: "My own", from: iso(t(4, 9)), to: iso(t(4, 10)), where: "", by: "" },
    { title: "Weekly", from: iso(t(5, 10)), to: iso(t(5, 11)), where: "Room 3", by: "Lin" }, { title: "One day", from: iso(t(8)), to: iso(t(9)), day: "2027-01-08", last: "2027-01-08", where: "", by: "" },
  ]);
  // Asked again within two minutes it is not read again, and nothing of it is on the disk.
  const n = calls.length;
  await get();
  expect(calls).toHaveLength(n);
  now += 3 * 60_000;
  await get();
  expect(calls.length).toBeGreaterThan(n);
  expect(JSON.stringify(desk.db.query("select * from local").all())).not.toContain("Weekly");
});

test("what is kept from a phone is not read, and the day says so", async () => {
  mine = [row("Weekly", t(5, 10), t(5, 11))];
  ask("a", { due: t(5, 9) });
  const page = dates([{ id: "p1", title: "Dentist", time: { at: t(5, 15) } }]);
  expect((await get({ dates: page, from: "2027-01-05", days: 1 })).plans).toHaveLength(1);
  const n = calls.length, x = await get({ dates: page, from: "2027-01-06", days: 1, without: ["calendar", "dates", "leaves"] });
  expect(calls).toHaveLength(n);
  expect(x).toMatchObject({ lark: false, why: "mac", events: [], plans: [], leaves: [], unread: [] });
  // One of them alone, once it may.
  expect(await get({ dates: page, from: "2027-01-05", days: 1, without: ["calendar", "leaves"] })).toMatchObject({ why: "mac", events: [], plans: [{ title: "Dentist" }] });
});

const cal = (id: string, type: string, more: Row = {}): Row => ({ calendar_id: id, type, role: "owner", summary: "Climbing club", ...more });
const reads = () => calls.filter((a) => a[2] === "instance_view").map((a) => JSON.parse(a[a.indexOf("--params") + 1]!).calendar_id as string);

test("every calendar of their own is read, once each, and nobody else's", async () => {
  books = [cal("main", "primary"), cal("own-1", "shared"), cal("book", "shared"), cal("own-gone", "shared", { is_deleted: true }), cal("own-other", "shared", { role: "reader" }), cal("own-room", "resource")];
  mine = [row("Weekly", t(5, 10), t(5, 11))];
  extra = { "own-1": [row("Climbing", t(6, 19), t(6, 21)), row("Weekly", t(5, 10), t(5, 11))] };
  const x = await get({ dates: dates([]) });
  expect(x.events.map((e: Row) => e.title)).toEqual(["Weekly", "Climbing"]);
  expect(x).toMatchObject({ why: "", unread: [] });
  expect(reads().sort()).toEqual(["book", "main", "own-1"]);
  // Another week within two minutes does not ask for the list again.
  await get({ from: "2027-01-11", dates: dates([]) });
  expect(calls.filter((a) => a[1] === "calendars" && a[2] === "list")).toHaveLength(1);
  now += 3 * 60_000;
  await get({ dates: dates([]) });
  expect(calls.filter((a) => a[1] === "calendars" && a[2] === "list")).toHaveLength(2);
  expect(JSON.stringify(desk.db.query("select * from local").all())).not.toContain("Climbing");
});

test("calendars that Lark does not give out are named by their kind and not tried; one that fails takes nothing from the rest", async () => {
  books = [cal("main", "primary"), cal("own-1", "shared"), cal("own-g1", "google"), cal("own-g2", "google")];
  mine = [row("Weekly", t(5, 10), t(5, 11))];
  extra = { "own-1": [row("Climbing", t(6, 19), t(6, 21))] };
  const said: unknown[] = [], spies = (["log", "error", "warn"] as const).map((k) => spyOn(console, k).mockImplementation((...a) => { said.push(a); }));
  const x = await get();
  expect(x).toMatchObject({ why: "", unread: ["google"], events: [{ title: "Weekly" }, { title: "Climbing" }] });
  expect(reads().sort()).toEqual(["main", "own-1"]);
  now += 3 * 60_000; extra = {};
  expect(await get()).toMatchObject({ why: "", unread: ["google", "some"], events: [{ title: "Weekly" }] });
  for (const s of spies) s.mockRestore();
  expect(said).toEqual([]);
  // Without the list there is still the first one.
  now += 3 * 60_000; books = undefined;
  expect(await get()).toMatchObject({ why: "", unread: [], events: [{ title: "Weekly" }] });
});

test("a calendar that cannot be read says why, and the rest is there all the same", async () => {
  setLeave(desk, LIN, "Lin", { from: "2027-01-07", to: "2027-01-12" }, "", now);
  ask("1", { due: t(8, 9), repeat: { every: "day", until: "2027-02-01" } as never });
  for (const [say, why] of [["missing scope", "scope"], ["login expired", "signin"], ["boom", "failed"]] as const) {
    fail = say;
    expect(await get()).toMatchObject({ lark: true, why, events: [], leaves: [{ id: LIN, name: "Lin", day: "2027-01-07", last: "2027-01-12" }] });
  }
  fail = ""; me = "ou_other"; calls = [];
  expect(await get()).toMatchObject({ why: "signin", events: [] });
  expect(calls).toEqual([]);
});

test("without Lark there are still dates, leaves and questions, and no word of a calendar", async () => {
  desk.set("plan", null);
  setLeave(desk, "slack:U1", "Owen", { from: "2027-01-07", to: "2027-01-07" }, "", now);
  const slack = { ...desk, app: "slack" } as unknown as Desk;
  expect(await get({ desks: [slack], followed: () => [], dates: dates([{ id: "p1", title: "Review", time: { at: t(6, 15) } }], "mac") })).toMatchObject({ lark: false, why: "", colleagues: false, events: [], plans: [{ title: "Review", at: iso(t(6, 15)) }], leaves: [{ name: "Owen" }] });
  expect(calls).toEqual([]);
});

test("a date from a chat stands there once, as the calendar has it now", async () => {
  const plans = [{ id: "p1", title: "Review", time: { at: t(6, 15) } }, { id: "p2", title: "Invited", time: { at: t(7, 15) }, invited: true }, { id: "p3", title: "Moved by hand", time: { at: t(7, 9) }, hands: true }, { id: "p4", title: "Report", time: { day: "2027-01-08" } },
    { id: "p5", title: "Next month", time: { day: "2027-02-08" } }, { id: "p6", title: "Off", time: { at: t(6, 9) }, state: "off" }, { id: "p7", title: "Lin on leave", time: { day: "2027-01-02", to: "2027-01-05" }, leave: { who: LIN, name: "Lin" } }];
  ours = [row("Review", t(6, 15), t(6, 16)), row("Moved by hand", t(7, 11), t(7, 12))];
  mine = [row("Invited", t(7, 15), t(7, 16))];
  const x = await get({ dates: dates(plans) });
  expect(x.plans.map((p: Row) => [p.title, p.leave === true])).toEqual([["Review", false], ["Report", false], ["Lin on leave", true]]);
  expect(x.events.map((e: Row) => e.title)).toEqual(["Moved by hand", "Invited"]);
  // Its own calendar is gone, or cannot be read: what is known stands there.
  now += 5 * 60_000; ours = Error("gone");
  expect(await get({ dates: dates(plans) })).toMatchObject({ unread: [] });
  expect((await get({ dates: dates(plans) })).plans.map((p: Row) => p.title)).toContain("Moved by hand");
  expect((await get({ dates: dates(plans) })).events.map((e: Row) => e.title)).toEqual(["Invited"]);
  now += 5 * 60_000; fail = "boom";
  expect((await get({ dates: dates(plans) })).plans.map((p: Row) => p.title)).toContain("Moved by hand");
});

test("colleagues: when they are taken, a title only where they show it, and why where nothing is seen", async () => {
  busy[LIN] = [[t(5, 10), t(5, 11)], [t(7), t(8)]];
  shown = [row("Merger talks", t(5, 10), t(5, 11)), { summary: "Annual leave", status: "confirmed", start_time: { date: "2027-01-07" }, end_time: { date: "2027-01-08" } }];
  const x = await get({ with: [lin] });
  expect(x.people).toMatchObject([{ id: LIN, name: "Lin", why: "", slots: [{ title: "Merger talks", from: iso(t(5, 10)), leave: false }, { day: "2027-01-07", last: "2027-01-07", leave: true }] }]);
  expect(x.people[0].slots).toHaveLength(2);
  expect(JSON.stringify(desk.db.query("select * from local").all())).not.toContain("Merger");
  now += 11 * 60_000; shown = [];
  expect((await get({ with: [lin] })).people[0].slots.map((s: Row) => s.title)).toEqual(["", ""]);
  // Whom nobody chose takes no place without anything to show.
  expect((await get({ with: [lin, owen], chosen: false })).people.map((p: Row) => p.name)).toEqual(["Lin"]);
  expect((await get({ with: [lin, owen] })).people).toMatchObject([{ name: "Lin" }, { name: "Owen", slots: [], why: "" }]);
  now += 11 * 60_000; fail = "list failed 191002";
  expect((await get({ with: [owen] })).people).toMatchObject([{ name: "Owen", why: "hidden", slots: [] }]);
});

test("questions: those that ended before yesterday, and every later time of a repeating one", () => {
  ask("1", { due: t(4, 15), state: "done", result: "answered", ended: t(4, 16), sent: { text: "done?", at: t(4, 15) } } as never);
  ask("2", { due: t(5, 15), state: "done", result: "cancelled", ended: t(4, 16) } as never);
  ask("3", { due: t(6, 10), state: "done", result: "answered", ended: t(6, 11) } as never); // the list has it
  expect(followBefore(desk, t(4), t(11), now).map((f) => f.id)).toEqual(["1"]);
  expect(followBefore(desk, t(11), t(18), now)).toEqual([]);
  desk.set("follow:4", { ...desk.get<Followup>("follow:1")!, id: "4", state: "set", result: undefined, ended: undefined, sent: undefined, due: t(7, 9, 30), repeat: { days: [1, 2, 3, 4, 5], hour: 9, minute: 30, until: t(13) } });
  const days = (from: number, to: number) => followAhead(desk, from, to).map((x) => { expect(x.id).toBe("4"); return new Date(x.at).getDate(); });
  expect(days(t(4), t(11))).toEqual([8]);
  expect(days(t(11), t(18))).toEqual([11, 12]);
  expect(days(t(18), t(25))).toEqual([]);
});

test("a permission that was never given is not a sign-in that ended (#629)", async () => {
  // As lark-cli 1.0.100 refuses it before Lark is asked: without a code.
  const says = (type: string, subtype: string) => { const api = new OncallApi(); api.identity = () => ME; api.run = async () => ({ code: 3, stdout: "", stderr: JSON.stringify({ ok: false, error: { type, subtype, message: "unauthorized: user authorization does not cover the required scope(s): calendar:calendar:read" } }) }); desk.api.get = (...a: string[]) => api.get(...a); };
  says("authorization", "missing_scope");
  expect(await get({ with: [lin] })).toMatchObject({ why: "scope", events: [], people: [{ why: "scope" }] });
  says("authentication", "token_expired");
  expect(await get({ with: [owen] })).toMatchObject({ why: "signin", people: [{ why: "signin" }] });
});
