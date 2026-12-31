// The week or the day that the app draws: the user's own calendar, what was agreed in chats, who is on leave, when a colleague is taken, and when Shikigami asks something. Read only. Nothing of a calendar is written down.
import type { DatesPage } from "./oncall-app.ts";
import { atClock, dayKey, leaves, plus } from "./away.ts";
import { why, larkPrimary } from "./calendar.ts";
import { span, type Unknown } from "./free.ts";
import { followAhead, followBefore, type Followed } from "./followup.ts";
import { personOf, persons } from "./people.ts";
import type { Desk } from "./oncall.ts";

type Row = Record<string, any>;
const HOUR = 3_600_000, DAY = 24 * HOUR, KEEP = 2 * 60_000;
export interface Own { title: string; from: number; to: number; whole?: true; where?: string; by?: string }
const kept = new WeakMap<Desk, Map<string, { read: number; events: Own[] }>>();
const at = (t: Row | undefined): number => (t?.date ? atClock(String(t.date)) : Number(t?.timestamp) * 1000);

/** What stands in the user's own calendars in Lark. */
async function own(desk: Desk, book: string | undefined, from: number, to: number, now: number): Promise<Own[]> {
  const cache = kept.get(desk) ?? new Map<string, { read: number; events: Own[] }>(), key = [desk.plan()?.owner, book, from, to].join(" ");
  kept.set(desk, cache);
  for (const [k, x] of cache) if (now - x.read >= KEEP || x.read > now) cache.delete(k);
  const had = cache.get(key);
  if (had) return had.events;
  if (desk.api.identity() !== desk.plan()?.owner) throw Error("not signed in"); // another account
  const read = async (id: string): Promise<Row[]> => {
    // From a week before: what lasts for days may have begun by then.
    const r = await desk.api.get("calendar", "events", "instance_view", "--params", JSON.stringify({ calendar_id: id, start_time: String(Math.floor((from - 7 * DAY) / 1000)), end_time: String(Math.floor(to / 1000)) }));
    if (r?.items !== undefined && !Array.isArray(r.items)) throw Error("unreadable");
    return (r?.items ?? []) as Row[];
  };
  const main = await read(await larkPrimary(desk));
  // The calendar that Shikigami keeps may be gone: that is no reason to show nothing.
  const ours = book === undefined ? [] : await read(book).catch(() => []);
  const events = [...main, ...ours].filter((x) => x.status !== "cancelled" && x.self_rsvp_status !== "decline" && x.self_rsvp_status !== "removed").map((x): Own => {
    const by = x.event_organizer?.user_id && x.event_organizer.user_id !== desk.plan()?.owner ? String(x.event_organizer.display_name ?? "") : "", where = String(x.location?.name ?? "").slice(0, 80);
    return { title: String(x.summary ?? "").slice(0, 120), from: at(x.start_time), to: at(x.end_time), ...(x.start_time?.date ? { whole: true as const } : {}), ...(where ? { where } : {}), ...(by ? { by } : {}) };
  }).map((x) => (x.whole && x.to <= x.from ? { ...x, to: atClock(plus(dayKey(x.from), 1)) } : x)).filter((x) => x.to > from && x.from < to && x.to > x.from).sort((a, b) => a.from - b.from);
  cache.set(key, { read: now, events });
  return events;
}

export interface Ask {
  /** The first day, as 2006-01-02, and how many. */
  from: string; days: number;
  /** Whose calendar is read, and whether they were chosen by the user. */
  with: { id: string; name: string; key: string }[]; chosen: boolean;
  dates?: DatesPage; followed: (d: Desk, list: Followed[]) => object[]; desks: Desk[]; now: number;
}
export async function agenda(main: Desk, a: Ask): Promise<object> {
  const from = atClock(a.from), to = atClock(plus(a.from, a.days)), last = plus(a.from, a.days - 1), iso = (t: number) => new Date(t).toISOString(), day = (x: { whole?: true; from: number; to: number }) => (x.whole ? { day: dayKey(x.from), last: dayKey(x.to - 1) } : {});
  const within = a.dates?.within?.(from, to), lark = !!main.plan(), folk = persons(main.db);
  const [mine, people] = await Promise.all([
    lark ? own(main, within?.book, from, to, a.now).then((events) => ({ events, why: undefined as Unknown | undefined }), (e) => ({ events: [] as Own[], why: (String(e).includes("not signed in") ? "signin" : why(e).why) as Unknown })) : undefined,
    Promise.all(a.with.map(async (p) => ({ id: p.id, name: p.name, ...(await span(main, p.key, p.name, from, to, a.now)) }))),
  ]);
  const read = mine !== undefined && !mine.why;
  // Where the calendar was read, it has their invitation, and what the user changed there, as they are now.
  const plans = (within?.plans ?? []).filter((p) => !(read && (p.invited || (p.yours && within?.book))));
  const same = (e: Own) => plans.some((p) => p.title === e.title && (p.at ? Date.parse(p.at) === e.from : p.day === dayKey(e.from)));
  return {
    lark, why: mine?.why ?? "", colleagues: a.desks.some((d) => d.app === "lark" || d.app === "dingtalk"),
    events: (mine?.events ?? []).filter((e) => !same(e)).map((e) => ({ title: e.title, from: iso(e.from), to: iso(e.to), ...day(e), where: e.where ?? "", by: e.by ?? "" })),
    plans,
    people: people.filter((p) => a.chosen || p.slots.length > 0).map((p) => ({ id: p.id, name: p.name, why: p.why ?? "", slots: p.slots.map((x) => ({ title: x.title ?? "", from: iso(x.from), to: iso(x.to), ...day(x), leave: x.leave === true })) })),
    leaves: leaves(main.db, from).filter((l) => l.from <= last).map((l) => ({ id: personOf(folk, l.who)?.id ?? l.who, name: l.name, day: l.from, last: l.to })),
    before: a.desks.flatMap((d) => a.followed(d, followBefore(d, from, to, a.now))),
    ahead: a.desks.flatMap((d) => followAhead(d, from, to).map((x) => ({ id: d.ref + ":" + x.id, at: iso(x.at) }))),
  };
}
