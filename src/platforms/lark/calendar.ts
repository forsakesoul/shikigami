// The user's calendar in Lark, for calendar.ts: a private one of our own that nobody else sees anything of. Nobody is ever invited or notified.
import { createHash } from "node:crypto";
import { Shut, type Calendar, type Meeting, type Read } from "../../calendar.ts";
import type { Entry } from "../../dates.ts";
import type { Locale } from "../../i18n.ts";
import type { Desk } from "./oncall.ts";

type Row = Record<string, any>;
const HALF_DAY = 12 * 3_600_000;
/** In the description of the calendar: by this it is found again. */
const SIGN = "(shikigami)";
const words: Record<Locale, { name: string; about: string }> = {
  zh: { name: "式神", about: "由式神维护，只有你看得到" }, en: { name: "Shikigami", about: "Kept by Shikigami, only you can see it" },
  ja: { name: "式神", about: "式神が管理しています。見られるのは自分だけです" }, es: { name: "Shikigami", about: "Lo lleva Shikigami y solo lo ves tú" },
};
const zone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;
const seconds = (ms: number) => ({ timestamp: String(Math.floor(ms / 1000)), timezone: zone() });
/** Midnight here, of a day that Lark writes as 2027-01-05. */
const midnight = (day: unknown): number => { const [y, m, d] = String(day).split("-").map(Number); return new Date(y!, m! - 1, d!).getTime(); };
const dayText = (at: number): string => { const d = new Date(at); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const ms = (t: Row | undefined): number => (t?.date ? midnight(t.date) : Number(t?.timestamp) * 1000);
/** Lark is given the last day itself, and gives back the day after it. */
const span = (e: Entry): Row => (e.whole ? { start_time: { date: dayText(e.at) }, end_time: { date: dayText(e.end - HALF_DAY) } } : { start_time: seconds(e.at), end_time: seconds(e.end) });
/** Shut says why in a word, also where lark-cli gives a number only. */
export function why(e: unknown): Shut {
  if (e instanceof Shut) return e;
  const s = String(e);
  return new Shut(/scope|permission|9999167[29]/i.test(s) ? "scope" : /login|auth|token|sign/i.test(s) ? "signin" : "failed", e);
}

/** The ID of the user's own calendar. */
export async function larkPrimary(desk: Pick<Desk, "api">): Promise<string> {
  const id = (await desk.api.get("calendar", "calendars", "primary", "--params", "{}"))?.calendars?.[0]?.calendar?.calendar_id;
  if (typeof id !== "string") throw new Shut("failed");
  return id;
}
export interface Books { main?: string; more: string[]; /** Kinds of their calendars that Lark shows but does not give out: google, exchange. */ shut: string[] }
/** The calendars that are the user's own. */
export async function larkBooks(desk: Pick<Desk, "api">): Promise<Books> {
  const all: Row[] = [];
  let token = "";
  for (let page = 0; page < 10; page++) {
    const r = await desk.api.get("calendar", "calendars", "list", "--params", JSON.stringify({ page_size: 500, ...(token ? { page_token: token } : {}) }));
    if (!Array.isArray(r?.calendar_list)) throw new Shut("failed");
    all.push(...r.calendar_list);
    if (!r.has_more || !r.page_token) break;
    token = r.page_token;
  }
  const mine = all.filter((c) => c.role === "owner" && !c.is_deleted && typeof c.calendar_id === "string"), of = (type: string) => mine.filter((c) => c.type === type).map((c) => c.calendar_id as string);
  return { main: of("primary")[0], more: of("shared"), shut: ["google", "exchange"].filter((x) => of(x).length > 0) };
}
export function larkCalendar(desk: Pick<Desk, "api" | "plan">, locale: Locale): Calendar {
  let checked = false;
  const call = async (kind: string, verb: string, params: Row = {}, data?: Row): Promise<Row> => {
    try {
      // Another account signed in would have its calendar written.
      if (!checked && desk.api.identity() !== desk.plan()?.owner) throw new Shut("signin");
      checked = true;
      return (await desk.api.get("calendar", kind, verb, "--params", JSON.stringify(params), ...(data ? ["--data", JSON.stringify(data)] : []))) ?? {};
    } catch (e) { throw why(e); }
  };
  const main = async (): Promise<string> => {
    const id = (await call("calendars", "primary")).calendars?.[0]?.calendar?.calendar_id;
    if (typeof id !== "string") throw new Shut("failed");
    return id;
  };
  const view = async (book: string, from: number, to: number): Promise<Row[]> => {
    const r = await call("events", "instance_view", { calendar_id: book, start_time: seconds(from).timestamp, end_time: seconds(to).timestamp });
    if (r.items !== undefined && !Array.isArray(r.items)) throw new Shut("failed");
    return (r.items ?? []) as Row[];
  };
  const body = (e: Entry): Row => ({ summary: e.title, description: e.note, ...span(e), need_notification: false });
  let primary: string | undefined;
  return {
    async may() { primary = await main(); },
    async make() {
      let token = "";
      for (let page = 0; page < 10; page++) {
        const r = await call("calendars", "list", { page_size: 500, ...(token ? { page_token: token } : {}) });
        if (!Array.isArray(r.calendar_list)) throw new Shut("failed");
        // Made before, and the word of it was lost.
        const old = (r.calendar_list as Row[]).find((c) => c.role === "owner" && c.type === "shared" && !c.is_deleted && String(c.description ?? "").endsWith(SIGN));
        if (old) return priv(old);
        if (!r.has_more || !r.page_token) break;
        token = r.page_token;
      }
      const w = words[locale];
      return priv((await call("calendars", "create", {}, { summary: w.name, description: w.about + " " + SIGN, permissions: "private" })).calendar);
    },
    async there(book) { return (await call("calendars", "get", { calendar_id: book })).is_deleted !== true; },
    async read(book, id) {
      // A deleted one is refused when its attendees are asked for as well, and else comes as cancelled.
      const e = (await call("events", "get", { calendar_id: book, event_id: id, need_attendee: true }).catch((x: Shut) => { if (/\b193003\b/.test(String(x.cause))) return { event: { event_id: id, status: "cancelled" } }; throw x; })).event as Row | undefined;
      if (!e || e.event_id === undefined) throw new Shut("failed"); // not the same as deleted
      return e.status === "cancelled" ? undefined : readOf(e);
    },
    async find(book, e) {
      const got = (await view(book, e.at, e.end)).find((x) => x.status !== "cancelled" && x.summary === e.title && ms(x.start_time) === e.at && ms(x.end_time) === e.end && String(x.description ?? "").trim() === e.note.trim());
      return typeof got?.event_id === "string" ? got.event_id : undefined;
    },
    async add(book, key, e) {
      const id = (await call("events", "create", { calendar_id: book, idempotency_key: key }, { ...body(e), visibility: "private", free_busy_status: "free", vchat: { vc_type: "no_meeting" }, reminders: [], attendee_ability: "none" })).event?.event_id;
      if (typeof id !== "string") throw new Shut("failed");
      return id;
    },
    async alter(book, id, e) { await call("events", "patch", { calendar_id: book, event_id: id }, body(e)); },
    async remove(book, id) { await call("events", "delete", { calendar_id: book, event_id: id, need_notification: "false" }); },
    async busy(from, to) {
      primary ??= await main();
      return (await view(primary, from - HALF_DAY, to)).filter((x) => x.status !== "cancelled" && x.free_busy_status !== "free" && x.self_rsvp_status !== "decline" && x.self_rsvp_status !== "removed" && x.start_time?.timestamp && x.end_time?.timestamp)
        .map((x): Meeting => ({ title: String(x.summary ?? ""), at: ms(x.start_time), end: ms(x.end_time), by: x.event_organizer?.user_id && x.event_organizer.user_id !== desk.plan()?.owner ? String(x.event_organizer.display_name ?? "") || "?" : "" }))
        .filter((m) => m.end > from && m.at < to);
    },
  };
  async function priv(c: Row | undefined): Promise<string> {
    if (typeof c?.calendar_id !== "string") throw new Shut("failed");
    // Lark's own choice would show others when the user is busy.
    if (c.permissions !== "private") {
      await call("calendars", "patch", { calendar_id: c.calendar_id }, { permissions: "private" });
      if ((await call("calendars", "get", { calendar_id: c.calendar_id })).permissions !== "private") throw new Shut("failed");
    }
    return c.calendar_id;
  }
}
function readOf(e: Row): Read {
  const list = (x: unknown): Row[] => (Array.isArray(x) ? (x as Row[]) : []);
  const it: Entry = { ...(e.start_time?.date ? { whole: true as const } : {}), title: String(e.summary ?? ""), at: ms(e.start_time), end: ms(e.end_time), note: String(e.description ?? "") };
  const more = [e.start_time?.date ?? "", e.end_time?.date ?? "", e.recurrence ?? "", e.location?.name ?? "", e.visibility ?? "", e.free_busy_status ?? "", list(e.reminders).map((r) => Number(r.minutes)).sort((a, b) => a - b), list(e.attendees).map((a) => String(a.attendee_id ?? a.user_id ?? "")).sort(), list(e.attachments).length, e.vchat?.vc_type ?? "", e.vchat?.meeting_url ?? ""];
  return { ...it, mark: createHash("sha256").update(JSON.stringify([it.title, it.at, it.end, it.note, more])).digest("hex").slice(0, 24) };
}
