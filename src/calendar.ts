// Has the calendar of a chat app follow the plans of dates.ts. This file knows no chat app: Lark's part is platforms/lark/calendar.ts.
// Only what was written here is ever changed or taken out, and only while it reads as it was written: anything else is the user's.
// What cannot be read is left as it is. Every step is kept before it is taken, so that one that was cut off goes on and nothing is written twice.
import { randomUUID } from "node:crypto";
import { alike, change, entryOf, fresh, goes, look, over, same, setPlace, type Dates, type Entry, type Far, type Plan, type Stuck } from "./dates.ts";

const MINUTE = 60_000, AGAIN = 10 * MINUTE;

/** Why the calendar cannot be used now. */
export class Shut extends Error { constructor(public why: Exclude<Stuck, "gone">, cause?: unknown) { super("calendar: " + why, { cause }); } }
/** An entry as it stands there. `mark` tells whether anything about it that a user may change is different. */
export interface Read extends Entry { mark: string }
/** Something in the user's own calendar. */
export interface Meeting { title: string; at: number; end: number; /** Who invited the user; empty for their own. */ by: string }
/** What a chat app gives. Everything throws Shut when it does not work. */
export interface Calendar {
  /** Whether it can be used at all. Changes nothing. */
  may(): Promise<void>;
  /** The one that is ours: found again, or made, private. */
  make(): Promise<string>;
  /** False: the user has deleted it. */
  there(book: string): Promise<boolean>;
  /** Undefined: it was deleted. */
  read(book: string, id: string): Promise<Read | undefined>;
  /** One that says exactly this already. */
  find(book: string, e: Entry): Promise<string | undefined>;
  /** Twice with the same key makes one. */
  add(book: string, key: string, e: Entry): Promise<string>;
  alter(book: string, id: string, e: Entry): Promise<void>;
  remove(book: string, id: string): Promise<void>;
  /** What takes up the user's time in between. */
  busy(from: number, to: number): Promise<Meeting[]>;
}
export interface Deps {
  env: NodeJS.ProcessEnv; now: () => number;
  /** Undefined: there is no such chat app here. */
  calendar: () => Calendar | undefined;
  note: (p: Plan) => string;
  clash?: (p: Plan, other?: Plan) => Promise<void>;
}

const wanted = (d: Deps, p: Plan): Entry | undefined => { const e = entryOf(p); return e && { ...e, note: d.note(p) }; };
/** Without the note, which a calendar may give back in another form. */
const fits = (a: Entry, b: Entry | undefined): boolean => b !== undefined && a.title.trim() === b.title.trim() && a.at === b.at && a.end === b.end;
const ours = (far: Far, got: Read): boolean => got.mark === far.mark || fits(got, far.next);

/** What there is to do for a plan there. Nothing of it asks the calendar, so that a quiet round costs nothing. */
export function job(s: Dates, p: Plan, now: number): "drop" | "take" | "clear" | "leave" | "add" | "alter" | undefined {
  if (p.drop === "far" && p.far) return "drop";
  if (p.hands) return undefined;
  if (p.state === "off") return p.far ? "take" : p.due && p.ref === undefined && !p.maybe && (p.leave !== undefined || goes(s, p) === "far") ? "clear" : undefined;
  if (p.state !== "on") return undefined;
  const far = goes(s, p) === "far";
  if (p.far) {
    if (!far && p.ref !== undefined) return "leave";
    if (p.far.id === "" || p.far.next || (entryOf(p) && !alike(p.far.put, entryOf(p)))) return "alter";
    if (!far) return p.still === undefined ? "leave" : undefined;
    return p.due ? "alter" : undefined;
  }
  if (!far || p.maybe || over(p.time!, now) || same(p.invited, p.time)) return undefined;
  // Never a calendar for somebody who has not turned it on, unless they wrote the entry themselves.
  if (!s.on && s.book === undefined && !p.own) return undefined;
  return p.ref === undefined ? (p.due ? "add" : undefined) : s.on && !p.due && fresh(p, now) ? "add" : undefined;
}

/** One look. Only the service does it, which there is one of. */
export async function calendarRound(d: Deps, stopped: () => boolean = () => false): Promise<void> {
  const first = look(d.env, d.now()), calendar = d.calendar();
  if (first.on && first.reach !== (calendar ? true : undefined)) change(d.env, d.now(), (s) => { s.reach = calendar ? true : undefined; });
  if (first.stuck?.why === "gone" || (first.stuck && d.now() - first.stuck.at < AGAIN)) return;
  try {
    if (first.place === undefined) {
      if (!first.on) return;
      if (!calendar) { change(d.env, d.now(), (s) => setPlace(s, "mac", d.now())); return; }
      try { await calendar.may(); } catch (e) {
        if (!(e instanceof Shut && e.why === "scope")) throw e;
        // Without the permission it stays as it was; the page says why.
        change(d.env, d.now(), (s) => { setPlace(s, "mac", d.now()); s.stuck = { why: "scope", at: d.now() }; });
        return;
      }
      change(d.env, d.now(), (s) => { if (s.on && s.place === undefined) setPlace(s, "far", d.now()); });
    }
    if (!calendar) return;
    let s = look(d.env, d.now());
    const todo = s.plans.filter((p) => job(s, p, d.now()) !== undefined).map((p) => p.id);
    if (todo.length === 0) return;
    if (s.book !== undefined && !(await calendar.there(s.book))) {
      // Deleted as a whole: what was in it is the user's decision, and no new one is made behind their back.
      change(d.env, d.now(), (x) => { x.stuck = { why: "gone", at: d.now() }; for (const p of x.plans) if (p.far) Object.assign(p, { far: undefined, still: undefined, drop: undefined }, p.ref !== undefined ? { stays: true } : { hands: true, due: undefined }); });
      return;
    }
    let failed: unknown;
    for (const id of todo) {
      if (stopped()) return;
      s = look(d.env, d.now());
      const p = s.plans.find((x) => x.id === id), what = p && job(s, p, d.now());
      // One that fails does not hold up the others.
      if (p && what) try { await one(d, calendar, s, p, what); } catch (e) { if (e instanceof Shut && e.why !== "failed") throw e; failed = e; }
    }
    if (failed) throw failed;
    if (look(d.env, d.now()).stuck) change(d.env, d.now(), (x) => { x.stuck = undefined; });
  } catch (e) {
    const why = e instanceof Shut ? e.why : "failed";
    change(d.env, d.now(), (s) => { s.stuck = { why, at: d.now() }; });
  }
}

async function one(d: Deps, calendar: Calendar, s: Dates, p: Plan, what: NonNullable<ReturnType<typeof job>>): Promise<void> {
  const keep = (fn: (x: Plan, s: Dates) => void): void => change(d.env, d.now(), (all) => { const x = all.plans.find((y) => y.id === p.id); if (x) fn(x, all); });
  if (what === "clear") return keep((x) => { if (x.state === "off" && !x.far && x.ref === undefined) x.due = undefined; });
  if (what === "add") {
    const e = wanted(d, p)!, met = p.ref === undefined && !p.leave ? await meets(calendar, s, p, e) : undefined;
    if (met === "invited") return keep((x) => { if (same(x.time, p.time)) Object.assign(x, { invited: p.time, due: undefined }); });
    if (s.book === undefined) {
      const made = await calendar.make();
      change(d.env, d.now(), (x) => { x.book = made; });
    }
    const far: Far = { key: randomUUID(), id: "", put: e, mark: "" };
    let begun = false;
    // Moved or called off meanwhile: the next look sees to it.
    keep((x, all) => { if (all.book !== undefined && !x.far && alike(entryOf(x), e) && job(all, x, d.now()) === "add") { x.far = far; begun = true; } });
    if (!begun) return;
    if (!(await settle(d, calendar, p.id, false))) return;
    if (met) await say(d, p.id, p, met);
    return;
  }
  // The word of what was added is still missing.
  if (p.far!.id === "" && !(await settle(d, calendar, p.id, true))) return;
  const all = look(d.env, d.now()), now = all.plans.find((x) => x.id === p.id), far = now?.far, book = all.book;
  if (!now || !far || book === undefined) return;
  const got = await calendar.read(book, far.id);
  if (what === "alter") {
    if (got === undefined || !ours(far, got)) return keep(theirs);
    const e = wanted(d, now);
    // Only a day is left of it: the Mac takes it.
    if (!e) return keep((x) => { x.still = d.now(); x.due = true; });
    const again = !same({ at: far.put.at }, now.time);
    if (!fits(got, e) || far.put.note !== e.note) {
      keep((x) => { if (x.far) x.far.next = e; });
      await calendar.alter(book, far.id, e);
    }
    const after = await calendar.read(book, far.id);
    if (after === undefined) return keep(theirs);
    keep((x) => { if (!x.far) return; x.far = { key: x.far.key, id: x.far.id, put: e, mark: after.mark }; if (x.state === "on" && alike(entryOf(x), e) && goes(all, x) === "far") x.due = undefined; });
    if (again && !now.leave) { const met = await meets(calendar, all, now, e); if (met && met !== "invited") await say(d, p.id, now, met); }
    return;
  }
  if (what === "leave" && now.ref === undefined) {
    if (got === undefined || !ours(far, got)) return keep(theirs);
    return keep((x) => { if (x.far && x.ref === undefined) Object.assign(x, { still: d.now(), due: true }); });
  }
  // From here on it goes, if it is as it was written. Gone already: this was cut off, or the user did it.
  if (got !== undefined && !ours(far, got)) return keep((x) => { if (what === "drop") Object.assign(x, { far: undefined, drop: undefined }); else theirs(x); });
  if (got !== undefined) await calendar.remove(book, far.id);
  keep((x) => Object.assign(x, { far: undefined, still: undefined, ...(x.drop === "far" ? { drop: undefined } : {}), ...(x.state === "off" && x.ref === undefined ? { due: undefined } : {}) }));
}
/** The user has changed or deleted it there. A copy on the Mac, left from a move, goes. */
function theirs(x: Plan): void { Object.assign(x, { hands: true, due: undefined, ask: undefined, still: undefined, far: undefined, ...(x.ref !== undefined ? { drop: "mac" } : {}) }); }

/** Adds what was kept to be added, and notes its name and how it reads. False: the user has it in hand already. */
async function settle(d: Deps, calendar: Calendar, id: string, again: boolean): Promise<boolean> {
  const s = look(d.env, d.now()), far = s.plans.find((x) => x.id === id)?.far, book = s.book;
  if (!far || book === undefined) return false;
  const name = (again ? await calendar.find(book, far.put) : undefined) ?? await calendar.add(book, far.key, far.put), got = await calendar.read(book, name), good = got !== undefined && (!again || fits(got, far.put));
  change(d.env, d.now(), (all) => {
    const x = all.plans.find((y) => y.id === id);
    if (x?.far?.key !== far.key) return;
    if (!good) return theirs(x);
    x.far = { ...x.far, id: name, mark: got.mark };
    if (x.state === "on" && goes(all, x) === "far" && alike(entryOf(x), far.put)) x.due = undefined;
  });
  return good;
}

type Met = { minutes: number; other?: Plan };
const plain = (t: string): string => t.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
/** What else is at that time. "invited": they have sent an invitation for this very thing. */
async function meets(calendar: Calendar, s: Dates, p: Plan, e: Entry): Promise<Met | "invited" | undefined> {
  const there = await calendar.busy(e.at, e.end), title = plain(e.title);
  const it = there.find((m) => m.by !== "" && m.at === e.at && (m.by === p.from.who || (plain(m.title).length > 1 && title.length > 1 && (plain(m.title).includes(title) || title.includes(plain(m.title))))));
  if (it) return "invited";
  const others = s.plans.filter((x) => x.id !== p.id && x.state === "on" && x.time && "at" in x.time && !same(x.invited, x.time)).map((x) => ({ ...entryOf(x)!, other: x }));
  let most: Met | undefined;
  for (const m of [...there.map((x) => ({ ...x, other: undefined })), ...others]) {
    const minutes = Math.round((Math.min(m.end, e.end) - Math.max(m.at, e.at)) / MINUTE);
    if (minutes > (most?.minutes ?? 0)) most = { minutes, ...(m.other ? { other: m.other } : {}) };
  }
  return most;
}
async function say(d: Deps, id: string, p: Plan, met: Met): Promise<void> {
  let told = false;
  change(d.env, d.now(), (s) => { const x = s.plans.find((y) => y.id === id); if (x?.state === "on" && same(x.time, p.time) && !same(x.clash?.time, p.time)) { x.clash = { time: p.time!, minutes: met.minutes, ...(met.other ? { other: met.other.id } : {}) }; told = true; } });
  // Of their own entry they were told before they kept it.
  if (told && !p.own) await d.clash?.(p, met.other).catch(() => {});
}
/** Still so: neither was moved or called off since, as far as is known here. */
export function clashes(s: Dates, now: number): { plan: Plan; other?: Plan }[] {
  return s.plans.flatMap((plan) => {
    const c = plan.clash;
    if (!c || c.seen || plan.state !== "on" || !same(c.time, plan.time) || over(c.time, now)) return [];
    if (c.other === undefined) return [{ plan }];
    const other = s.plans.find((x) => x.id === c.other), a = entryOf(plan), b = other && entryOf(other);
    return other?.state === "on" && a && b && a.at < b.end && b.at < a.end ? [{ plan, other }] : [];
  });
}
