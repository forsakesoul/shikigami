// What goes to lark-cli for the calendar, against made-up answers. Nothing here reaches Lark.
import { expect, test } from "bun:test";
import { Shut } from "../src/calendar.ts";
import { larkCalendar } from "../src/platforms/lark/calendar.ts";

type Call = { verb: string; params: Record<string, any>; data?: Record<string, any> };
function lark(answer: (c: Call) => object, owner = "ou_me") {
  const calls: Call[] = [];
  const get = async (...a: string[]) => { const c: Call = { verb: a.slice(0, 3).join(" "), params: JSON.parse(a[a.indexOf("--params") + 1]!), ...(a.includes("--data") ? { data: JSON.parse(a[a.indexOf("--data") + 1]!) } : {}) }; calls.push(c); return answer(c); };
  return { calls, cal: larkCalendar({ api: { get, identity: () => owner }, plan: () => ({ owner: "ou_me" }) } as never, "en") };
}
const AT = Date.UTC(2027, 0, 7, 7), e = { title: "Review", at: AT, end: AT + 3_600_000, note: "Mina · Design" };

test("the calendar is private from the start, and one from before is found again", async () => {
  const made = lark((c) => (c.verb.endsWith("list") ? { calendar_list: [{ calendar_id: "x", role: "owner", type: "shared", description: "mine" }] } : { calendar: { calendar_id: "cal", permissions: "private" } }));
  expect(await made.cal.make()).toBe("cal");
  expect(made.calls[1]!.data).toMatchObject({ permissions: "private", summary: "Shikigami" });
  const about = made.calls[1]!.data!.description as string;
  const found = lark(() => ({ calendar_list: [{ calendar_id: "old", role: "owner", type: "shared", permissions: "private", description: about }] }));
  expect(await found.cal.make()).toBe("old");
  expect(found.calls).toHaveLength(1);
  // Lark did not follow: nothing is written into one that others can see.
  const open = lark((c) => (c.verb.endsWith("list") ? { calendar_list: [] } : c.verb.endsWith("create") ? { calendar: { calendar_id: "cal", permissions: "show_only_free_busy" } } : { permissions: "show_only_free_busy" }));
  await expect(open.cal.make()).rejects.toThrow();
});

test("an entry invites nobody, notifies nobody and rings nowhere", async () => {
  const x = lark(() => ({ event: { event_id: "e1" } }));
  await x.cal.add("cal", "key", e); await x.cal.alter("cal", "e1", e); await x.cal.remove("cal", "e1");
  const [add, alter, remove] = x.calls;
  expect(add).toMatchObject({ verb: "calendar events create", params: { calendar_id: "cal", idempotency_key: "key" }, data: { summary: "Review", visibility: "private", free_busy_status: "free", need_notification: false, reminders: [], vchat: { vc_type: "no_meeting" }, start_time: { timestamp: String(AT / 1000) } } });
  expect(JSON.stringify(add!.data)).not.toContain("attendees");
  expect(alter!.data!.need_notification).toBe(false);
  expect(remove!.params.need_notification).toBe("false");
});

test("whole days: Lark takes the last day itself and gives back the one after", async () => {
  const mid = (d: number) => new Date(2027, 0, d).getTime(), whole = { title: "Lin on leave", at: mid(4), end: mid(7), whole: true as const, note: "" };
  const x = lark(() => ({ event: { event_id: "e1", summary: "Lin on leave", status: "confirmed", start_time: { date: "2027-01-04", timezone: "UTC" }, end_time: { date: "2027-01-07", timezone: "UTC" } } }));
  await x.cal.add("cal", "key", whole);
  expect(x.calls[0]!.data).toMatchObject({ start_time: { date: "2027-01-04" }, end_time: { date: "2027-01-06" } });
  expect(await x.cal.read("cal", "e1")).toMatchObject({ at: whole.at, end: whole.end, whole: true });
});

test("deleted is known by its state; an answer that says nothing is not taken for deleted", async () => {
  const row = { event_id: "e1", summary: "Review", start_time: { timestamp: String(AT / 1000) }, end_time: { timestamp: String(AT / 1000 + 3600) }, status: "confirmed" };
  const read = (more: object) => lark(() => ({ event: { ...row, ...more } })).cal.read("cal", "e1");
  expect(await read({ status: "cancelled" })).toBeUndefined();
  // How Lark says it when the attendees are asked for too; any other refusal is not a deletion.
  const refused = (code: number) => lark(() => { throw Error("events failed " + code); }).cal.read("cal", "e1");
  expect(await refused(193003)).toBeUndefined();
  await expect(refused(193000)).rejects.toThrow(Shut);
  const as = (await read({}))!.mark;
  expect((await read({}))!.mark).toBe(as);
  for (const more of [{ summary: "x" }, { description: "x" }, { reminders: [{ minutes: 5 }] }, { location: { name: "Room" } }, { attendees: [{ attendee_id: "u" }] }, { recurrence: "FREQ=DAILY" }]) expect((await read(more))!.mark).not.toBe(as);
  await expect(lark(() => ({})).cal.read("cal", "e1")).rejects.toThrow(Shut);
});

test("why it does not work: permission, login, or something else; never as another account", async () => {
  const fails = (s: string) => lark(() => { throw Error("events failed " + s); }).cal.may().then(() => "", (x: Shut) => x.why);
  expect([await fails("99991679"), await fails("missing_scope"), await fails("auth"), await fails("190002")]).toEqual(["scope", "scope", "signin", "failed"]);
  const other = lark(() => ({}), "ou_other");
  expect(await other.cal.may().then(() => "", (x: Shut) => x.why)).toBe("signin");
  expect(other.calls).toEqual([]);
});

test("busy is what takes the user's time: not declined, not free, not a whole day; and who invited", async () => {
  const t = (h: number) => ({ timestamp: String(AT / 1000 + h * 3600) }), row = (summary: string, from: number, to: number, more = {}) => ({ summary, start_time: t(from), end_time: t(to), status: "confirmed", ...more });
  const x = lark((c) => (c.verb.endsWith("primary") ? { calendars: [{ calendar: { calendar_id: "main" } }] } : { items: [row("a", 0.5, 2, { event_organizer: { user_id: "ou_lin", display_name: "Lin" } }), row("own", -1, 0.5, { event_organizer: { user_id: "ou_me", display_name: "Me" } }), row("no", 0, 1, { self_rsvp_status: "decline" }), row("free", 0, 1, { free_busy_status: "free" }), row("past", -2, 0), { summary: "day", start_time: { date: "2027-01-07" }, end_time: { date: "2027-01-07" } }] }));
  expect((await x.cal.busy(AT, AT + 3_600_000)).map((m) => [m.title, m.by])).toEqual([["a", "Lin"], ["own", ""]]);
});
