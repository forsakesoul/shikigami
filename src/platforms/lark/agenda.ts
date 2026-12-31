// The week or the day that the app draws: the user's own calendar, what was agreed in chats, who is on leave, when a colleague is taken, and when Shikigami asks something. Read only. Nothing of a calendar is written down.
import type { DatesPage } from "./oncall-app.ts";
import { atClock, dayKey, leaves, plus } from "./away.ts";
import { larkBooks, larkPrimary, why, type Books } from "./calendar.ts";
import { span, type Unknown } from "./free.ts";
import { followAhead, followBefore, type Followed } from "./followup.ts";
import { personOf, persons } from "./people.ts";
import type { Desk } from "./oncall.ts";

type Row = Record<string, any>;
const HOUR = 3_600_000, DAY = 24 * HOUR, KEEP = 2 * 60_000;
export interface Own { title: string; from: number; to: number; whole?: true; where?: string; by?: string }
interface Mine { events: Own[]; /** Whether the first calendar and the one that Shikigami keeps were read. */ main: boolean; book: boolean; unread: string[] }
interface Cache { mine: Map<string, { read: number; got: Mine }>; books?: { read: number; of: string; got: Books } }
const kept = new WeakMap<Desk, Cache>();
const at = (t: Row | undefined): number => (t?.date ? atClock(String(t.date)) : Number(t?.timestamp) * 1000);

/** What stands in the user's own calendars in Lark. */
async function own(desk: Desk, book: string | undefined, from: number, to: number, now: number): Promise<Mine> {
  const cache: Cache = kept.get(desk) ?? { mine: new Map() }, me = String(desk.plan()?.owner), key = [me, book, from, to].join(" "), old = (x: { read: number }) => now - x.read >= KEEP || x.read > now;
  kept.set(desk, cache);
  for (const [k, x] of cache.mine) if (old(x)) cache.mine.delete(k);
  if (cache.books && (old(cache.books) || cache.books.of !== me)) cache.books = undefined;
  const had = cache.mine.get(key);
  if (had) return had.got;
  if (desk.api.identity() !== desk.plan()?.owner) throw Error("not signed in"); // another account
  const read = async (id: string): Promise<Row[]> => {
    // From a week before: what lasts for days may have begun by then.
    const r = await desk.api.get("calendar", "events", "instance_view", "--params", JSON.stringify({ calendar_id: id, start_time: String(Math.floor((from - 7 * DAY) / 1000)), end_time: String(Math.floor(to / 1000)) }));
    if (r?.items !== undefined && !Array.isArray(r.items)) throw Error("unreadable");
    return (r?.items ?? []) as Row[];
  };
  const books = cache.books?.got ?? await larkBooks(desk).then((got) => { cache.books = { read: now, of: me, got }; return got; }, (): Books => ({ more: [], shut: [] }));
  // The calendar that Shikigami keeps may be gone: that is no reason to say that something is missing.
  const main = books.main ?? await larkPrimary(desk), ids = [...new Set([main, ...books.more, ...(book === undefined ? [] : [book])])], rows: Row[] = [], failed = new Map<string, unknown>();
  for (let i = 0; i < ids.length; i += 5) await Promise.all(ids.slice(i, i + 5).map((id) => read(id).then((x) => rows.push(...x), (e) => failed.set(id, e))));
  if (failed.has(main) && ids.every((id) => failed.has(id) || id === book)) throw failed.get(main);
  const seen = new Set<string>(), events = rows.filter((x) => x.status !== "cancelled" && x.self_rsvp_status !== "decline" && x.self_rsvp_status !== "removed").map((x): Own => {
    const by = x.event_organizer?.user_id && x.event_organizer.user_id !== me ? String(x.event_organizer.display_name ?? "") : "", where = String(x.location?.name ?? "").slice(0, 80);
    return { title: String(x.summary ?? "").slice(0, 120), from: at(x.start_time), to: at(x.end_time), ...(x.start_time?.date ? { whole: true as const } : {}), ...(where ? { where } : {}), ...(by ? { by } : {}) };
  }).map((x) => (x.whole && x.to <= x.from ? { ...x, to: atClock(plus(dayKey(x.from), 1)) } : x)).filter((x) => x.to > from && x.from < to && x.to > x.from)
    // The same meeting can stand in two of them.
    .filter((x) => { const k = JSON.stringify([x.title, x.from, x.to]); return x.title === "" || (!seen.has(k) && !!seen.add(k)); }).sort((x, y) => x.from - y.from);
  const got = { events, main: !failed.has(main), book: book !== undefined && !failed.has(book), unread: [...books.shut, ...([...failed.keys()].some((id) => id !== book) ? ["some"] : [])] };
  cache.mine.set(key, { read: now, got });
  return got;
}

/** calendar: the user's own in Lark. dates: found in messages, or written down. leaves: of colleagues. */
export type Private = "calendar" | "dates" | "leaves";
export interface Ask {
  /** The first day, as 2006-01-02, and how many. */
  from: string; days: number;
  /** Whose calendar is read, and whether they were chosen by the user. */
  with: { id: string; name: string; key: string }[]; chosen: boolean;
  /** What does not go to a phone: these are not read at all, and the phone says so. */
  without?: readonly Private[];
  dates?: DatesPage; followed: (d: Desk, list: Followed[]) => object[]; desks: Desk[]; now: number;
}
export async function agenda(main: Desk, a: Ask): Promise<object> {
  const from = atClock(a.from), to = atClock(plus(a.from, a.days)), last = plus(a.from, a.days - 1), iso = (t: number) => new Date(t).toISOString(), day = (x: { whole?: true; from: number; to: number }) => (x.whole ? { day: dayKey(x.from), last: dayKey(x.to - 1) } : {});
  const may = (x: Private): boolean => !a.without?.includes(x);
  const within = may("dates") ? a.dates?.within?.(from, to) : undefined, lark = !!main.plan() && may("calendar"), folk = persons(main.db);
  const [mine, people] = await Promise.all([
    lark ? own(main, within?.book, from, to, a.now).then((x) => ({ ...x, why: undefined as Unknown | undefined }), (e) => ({ events: [] as Own[], main: false, book: false, unread: [] as string[], why: (String(e).includes("not signed in") ? "signin" : why(e).why) as Unknown })) : undefined,
    Promise.all(a.with.map(async (p) => ({ id: p.id, name: p.name, ...(await span(main, p.key, p.name, from, to, a.now)) }))),
  ]);
  // Where the calendar was read, it has their invitation, and what the user changed there, as they are now.
  const plans = (within?.plans ?? []).filter((p) => !((p.invited && mine?.main) || (p.yours && mine?.book)));
  const same = (e: Own) => plans.some((p) => p.title === e.title && (p.at ? Date.parse(p.at) === e.from : p.day === dayKey(e.from)));
  return {
    lark, why: a.without?.length ? "mac" : mine?.why ?? "", unread: mine?.unread ?? [], colleagues: a.desks.some((d) => d.app === "lark" || d.app === "dingtalk"),
    events: (mine?.events ?? []).filter((e) => !same(e)).map((e) => ({ title: e.title, from: iso(e.from), to: iso(e.to), ...day(e), where: e.where ?? "", by: e.by ?? "" })),
    plans,
    people: people.filter((p) => a.chosen || p.slots.length > 0).map((p) => ({ id: p.id, name: p.name, why: p.why ?? "", slots: p.slots.map((x) => ({ title: x.title ?? "", from: iso(x.from), to: iso(x.to), ...day(x), leave: x.leave === true })) })),
    leaves: (may("leaves") ? leaves(main.db, from) : []).filter((l) => l.from <= last).map((l) => ({ id: personOf(folk, l.who)?.id ?? l.who, name: l.name, day: l.from, last: l.to })),
    before: a.desks.flatMap((d) => a.followed(d, followBefore(d, from, to, a.now))),
    ahead: a.desks.flatMap((d) => followAhead(d, from, to).map((x) => ({ id: d.ref + ":" + x.id, at: iso(x.at) }))),
  };
}
