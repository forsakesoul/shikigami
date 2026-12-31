// A whole chat app beside Lark, read once the user said yes to it, with one switch: who they talk with most is counted on this Mac, and
// only the chats with those go to the AI. WeChat tells all its chats, the other apps the latest of them. One chat at a time, beside the answers, and it goes on where it stopped. Groups count too, also
// those nobody handed over: by who talks with the user there, not by who talks most.
import type { LarkMessage } from "./chat.ts";
import { asksAgain, befriend, byRemark, friend, friends, mayAsk, sweepKey, typedBy } from "./friends.ts";
import { groupStudied, stopGroupStudy, studiedChat, studyGroup, studying } from "./group-study.ts";
import { partners, type GroupReader } from "./groups.ts";
import { minutes, paused, tick } from "./know.ts";
import type { Desk } from "./oncall.ts";
import { busy, forgetLines } from "./session-lines.ts";
import { apart, appOf, keyOf, metBeside, metDirect, type Met } from "./people.ts";
import { dayOf } from "./talk.ts";
import { messageTime } from "../../wake.ts";
import { later } from "../later.ts";

export interface Room { chat: string; /** Their id, where it is not the chat's. */ peer?: string; name: string; group: boolean; /** When it was last used. */ at: number }
const DAY = 86_400_000, BACK = 180 * DAY, AGAIN = 30 * DAY, TRIES = 3;
/** The AI reads about so many people. The others only get on the page of people. */
export const MOST = 40;
/** Fewer lines than this from either side is not talking. */
const FEW = 3;
interface Seen { name: string; /** Days on which the two talked. */ days: string[]; n: number; last: number; chat?: string; peer?: string; cut?: number; rooms: Record<string, { name: string; n: number; cut?: number }> }
interface Job { chat: string; cut?: number; who: string[]; tries?: number }
/** left: what is still to be counted, until there is a top. looked: who was read about in a group. again: they are counted anew, as every month. */
interface Sweep { on: boolean; id: number; owner: string; left?: (Room & { tries?: number })[]; total: number; missed: number; oldest?: number; people: Record<string, Seen>; top?: string[]; jobs: Job[]; looked: string[]; again?: true; wait?: number; /** The transcripts on this computer are read before the first chat. */ prep?: true; /** It has waited for the computer already. */ rested?: true; /** When the last chats were counted. */ ticks?: number[] }
/** The apps that can be read whole. */
export type SideApp = Exclude<Desk["app"], "lark">;
const of = (main: Desk, app: SideApp): Sweep | null => main.get<Sweep | null>(sweepKey(app)) ?? null;
/** What the AI is asked about a group is one thing for all apps: only that of this app is meant here. */
const ofApp = (main: Desk, app: SideApp): boolean => { const c = studiedChat(main); return c !== undefined && appOf(c) === app; };
const fresh = (now: number): Sweep => ({ on: true, id: now, owner: "", total: 0, missed: 0, people: {}, jobs: [], looked: [] });

/** The user's yes, or their stop. What was learned stays; begun again it goes on where it stopped. */
export function sweep(main: Desk, on: boolean, now = Date.now(), app: SideApp = "wechat"): void {
  const s = of(main, app);
  if (on) main.set(sweepKey(app), s ? { ...s, on, wait: undefined, ticks: undefined } : fresh(now)); else if (s) { if (ofApp(main, app)) stopGroupStudy(main); main.set(sweepKey(app), { ...s, on }); }
}
/** Everything that was read in that app goes, and what the user said stays. */
export function unsweep(main: Desk, app: SideApp = "wechat"): void {
  if (ofApp(main, app)) stopGroupStudy(main);
  if (app === "wechat") forgetLines(main.db);
  for (const f of friends(main)) if (f.auto && appOf(f.key) === app) befriend(main, f, false);
  main.db.transaction(() => {
    for (const n of apart(main.db)) if (n.by === "read" && appOf(n.key) === app) main.db.run("delete from local where k=?", ["apart:" + n.key + "|" + n.what]);
    main.db.run("delete from local where k=? or (k glob ? and json_extract(v,'$.no') is null)", [sweepKey(app), "met:" + app + ":*"]);
  })();
}
export const sweeping = (main: Desk, app: SideApp = "wechat", now = Date.now()): boolean => { const s = of(main, app); return s?.on === true && now >= (s.wait ?? 0); };

export interface Progress { on: boolean; /** Chats that were counted, while that goes on. */ counted?: [number, number]; /** Whom the AI is to read about, about whom something was learned, and about whom nothing. */ people: number; learned: number; none: number; /** Why it stands still: everything is paused, the computer has much to do, what sessions sent is looked up first, the app cannot be read or has another account, or the questions of today are used up. */ why?: "paused" | "busy" | "records" | "unread" | "account" | "today"; /** When it goes on, if that is known. */ next?: number; /** How long the counting takes. */ minutes?: number; /** When somebody was last read about. */ last?: number; /** The day of the oldest message there is. */ since?: string }
export function progress(main: Desk, now = Date.now(), app: SideApp = "wechat"): Progress | undefined {
  const s = of(main, app);
  if (!s) return undefined;
  const told = new Set(apart(main.db).filter((n) => n.by === "read").map((n) => n.key)), jobs = new Set(s.jobs.flatMap((j) => j.who));
  const all = (s.top ?? []).flatMap((who) => { const f = friend(main, who); return f ? [{ who, done: f.at !== undefined }] : s.looked.includes(who) || jobs.has(who) ? [{ who, done: s.looked.includes(who) }] : []; }), done = all.filter((x) => x.done);
  const desk = main.others.find((d) => d.ref === app), me = desk?.plan()?.owner, open = !s.top || done.length < all.length, waits = now < (s.wait ?? 0);
  const why = !s.on ? undefined : paused(main, desk) ? "paused" : !open ? undefined : !desk?.plan() || desk.get("error") ? "unread" : s.owner !== "" && me && me !== s.owner ? "account"
    : !s.top && waits && s.rested ? "busy" : !s.top && s.prep ? "records" : !s.top && waits && (s.left?.length ?? 0) === s.total ? "unread" : s.top && !mayAsk(main, now) ? "today" : undefined;
  const next = why === "today" ? asksAgain(main) : (why === "busy" || why === "unread") && waits ? s.wait : undefined, still = why || s.top || !s.on ? undefined : minutes(s.ticks, s.left?.length ?? 0);
  const last = Math.max(0, ...(s.top ?? []).map((who) => friend(main, who)?.at ?? 0));
  return { on: s.on, ...(next ? { next } : {}), ...(still ? { minutes: still } : {}), ...(last ? { last } : {}), ...(s.top ? {} : { counted: [s.total - (s.left?.length ?? 0), s.total] as [number, number] }), people: all.length, learned: done.filter((x) => told.has(x.who)).length, none: done.filter((x) => !told.has(x.who)).length, ...(why ? { why } : {}), ...(s.oldest ? { since: dayOf(s.oldest) } : {}) };
}

/** One chat, counted: who talked with the user there. */
async function look(app: SideApp, room: Room, reader: GroupReader, now: number): Promise<{ oldest: number; cut?: number; found: { who: string; seen: Omit<Seen, "rooms">; n: number }[] }> {
  const rows = (await (room.group ? reader.group(room.chat, now - AGAIN) : reader.past(room.chat, 1000, room.peer))).filter((m) => (messageTime(m) ?? 0) > now - BACK), cut = reader.cut?.(room.chat, rows), oldest = Math.min(now, ...rows.map((m) => messageTime(m)!));
  // What sessions wrote under the user's name is nobody's talk with them.
  const said = rows.filter((m) => !m.deleted && m.msg_type !== "system" && (m.sender?.id !== reader.owner || typedBy(reader, m, cut))), at = (m: LarkMessage) => messageTime(m)!;
  if (room.group) {
    const size = await reader.size(room.chat).catch(() => undefined);
    return { oldest, cut, found: partners(said, reader.owner, size).filter((p) => p.with >= FEW).map((p) => ({ who: keyOf(app, p.id), n: p.with, seen: { name: p.name, days: p.days, n: p.with, last: p.last } })) };
  }
  const mine = said.filter((m) => m.sender?.id === reader.owner), theirs = said.length - mine.length, line = [...said].sort((a, b) => at(a) - at(b));
  if (mine.length < FEW || theirs < FEW) return { oldest, found: [] };
  const turns = line.filter((m, i) => i > 0 && (m.sender?.id === reader.owner) !== (line[i - 1]!.sender?.id === reader.owner)).length;
  return { oldest, found: [{ who: keyOf(app, room.peer ?? room.chat), n: turns, seen: { name: room.name, days: [...new Set(mine.map((m) => dayOf(at(m))))], n: turns, last: Math.max(...said.map(at)), chat: room.chat, ...(room.peer === undefined ? {} : { peer: room.peer }), ...(cut === undefined ? {} : { cut }) } }] };
}

const met = (main: Desk, app: SideApp): Met[] => (main.db.query("select v from local where k glob ?").all("met:" + app + ":*") as { v: string }[]).map((r) => JSON.parse(r.v) as Met);
/** Everybody counted gets on the page of people. Those talked with on most days are read about. */
function choose(main: Desk, app: SideApp, s: Sweep, now: number, remarks?: ReadonlyMap<string, string>): Sweep {
  const no = new Set(met(main, app).filter((m) => m.no).map((m) => m.who));
  // Whom the user switched off one by one stays off.
  const all = Object.entries(s.people).filter(([who, p]) => !no.has(who) && !(p.chat !== undefined && s.top?.includes(who) && !friend(main, who))).sort(([, a], [, b]) => b.days.length - a.days.length || b.n - a.n || b.last - a.last), top = all.slice(0, MOST), jobs = new Map<string, Job>();
  main.db.transaction(() => {
    for (const [who, p] of all) {
      for (const [chat, r] of Object.entries(p.rooms)) metBeside(main, keyOf(app, chat), r.name, [{ who, name: p.name, last: p.last }]);
      if (p.chat !== undefined) { metDirect(main, { who, name: p.name, last: p.last }, keyOf(app, p.chat)); byRemark(main, who, p.name, remarks?.get(p.chat), now); }
    }
    for (const [who, p] of top) {
      if (p.chat !== undefined) { befriend(main, { key: who, chat: p.chat, ...(p.peer === undefined ? {} : { peer: p.peer }), name: p.name, auto: true, days: p.days, ...(p.cut === undefined ? {} : { cut: p.cut }) }, true, now); continue; }
      const [chat, r] = Object.entries(p.rooms).sort(([, a], [, b]) => b.n - a.n)[0]!, job = jobs.get(chat) ?? { chat, ...(r.cut === undefined ? {} : { cut: r.cut }), who: [] };
      job.who.push(who); jobs.set(chat, job);
    }
  })();
  return { ...s, id: now, left: undefined, people: {}, top: top.map(([who]) => who), jobs: [...jobs.values()], looked: [] };
}

/** One step: the list of chats, one chat counted, or one group read about. The direct chats are read in friends.ts. */
export async function sweepStep(main: Desk, reader: GroupReader, list: () => Promise<Room[]>, now = Date.now(), full = busy, app: SideApp = "wechat"): Promise<void> {
  const was = of(main, app), slot = sweepKey(app);
  if (!was?.on || now < (was.wait ?? 0) || reader.owner === "") return;
  if (was.owner !== "" && was.owner !== reader.owner) return; // another account is signed in now
  const still = (): Sweep | null => { const s = of(main, app); return s?.on && s.id === was.id ? s : null; }, put = (c: Partial<Sweep>) => { const s = still(); if (s) main.set(slot, { ...s, ...c } satisfies Sweep); };
  const over = ofApp(main, app) ? groupStudied(main, now) : undefined;
  if (over) {
    const job = was.jobs.find((j) => keyOf(app, j.chat) === over.chat), rest = was.jobs.filter((j) => j !== job);
    if (job) return put(over.ok ? { jobs: rest, looked: [...was.looked, ...job.who] } : { jobs: (job.tries ?? 0) + 1 < TRIES ? [...rest, { ...job, tries: (job.tries ?? 0) + 1 }] : rest });
    return;
  }
  // A computer that always has much to do gets one step every five minutes.
  if (full() && !was.rested) return put({ wait: now + 5 * 60_000, rested: true });
  if (was.rested) put({ rested: undefined });
  if (was.top && now - was.id > AGAIN) return main.set(slot, { ...fresh(now), owner: was.owner, top: was.top, again: true } satisfies Sweep);
  if (!was.left && (!was.top || was.again)) {
    let rooms: Room[];
    try { rooms = (await list()).filter((r) => now - r.at < BACK); } catch { return put({ wait: now + 10 * 60_000 }); }
    // Direct chats first: they say most.
    return put({ owner: reader.owner, left: rooms.sort((a, b) => Number(a.group) - Number(b.group) || b.at - a.at), total: rooms.length, missed: 0, people: {}, again: undefined });
  }
  if (was.left) {
    const [room, ...rest] = was.left;
    if (!room) {
      const remarks = await reader.remarks?.(Object.values(was.people).flatMap((p) => p.chat ?? [])).catch(() => undefined), s = still();
      if (s) main.set(slot, choose(main, app, s, now, remarks));
      return;
    }
    try { if (reader.ready && !(await reader.ready(now - BACK))) { if (!was.prep) put({ prep: true }); return; } } catch { return put({ wait: now + 10 * 60_000 }); }
    if (was.prep) put({ prep: undefined });
    let got: Awaited<ReturnType<typeof look>>;
    try { got = await look(app, room, reader, now); }
    catch (e) { const tries = (room.tries ?? 0) + (later(e) ? 0 : 1); return put({ wait: now + 60_000, ...(tries < TRIES ? { left: [...rest, { ...room, tries }] } : { left: rest, missed: was.missed + 1 }) }); }
    const s = still();
    if (!s) return;
    const people = { ...s.people };
    for (const { who, seen, n } of got.found) {
      const old = people[who], rooms = { ...old?.rooms, ...(room.group ? { [room.chat]: { name: room.name, n, ...(got.cut === undefined ? {} : { cut: got.cut }) } } : {}) };
      // Their name in the direct chat is the one the user gave them.
      people[who] = { ...old, ...seen, name: old?.chat !== undefined ? old.name : seen.name, days: [...new Set([...(old?.days ?? []), ...seen.days])].sort(), n: (old?.n ?? 0) + n, last: Math.max(old?.last ?? 0, seen.last), rooms };
    }
    return put({ left: rest, people, ticks: tick(s.ticks, now), oldest: Math.min(s.oldest ?? now, got.oldest) });
  }
  // The direct chats come first.
  const job = was.jobs[0];
  if (!job || studying(main) || !mayAsk(main, now) || friends(main).some((f) => f.auto && appOf(f.key) === app && f.at === undefined && now >= (f.wait ?? 0))) return;
  try {
    const rows = (await reader.group(job.chat, now - AGAIN)).filter((m) => (messageTime(m) ?? 0) > now - BACK && messageTime(m)! < was.id), names = new Map(met(main, app).filter((m) => !m.no && m.groups?.[keyOf(app, job.chat)] !== undefined).map((m) => [m.who, m.name]));
    if (!still()) return;
    if (!studyGroup(main, reader, keyOf(app, job.chat), rows, [...names].map(([who, name]) => ({ who, name })), job.cut, now)) put({ jobs: was.jobs.slice(1), looked: [...was.looked, ...job.who] });
  } catch (e) { put({ wait: now + 10 * 60_000, jobs: later(e) ? was.jobs : (job.tries ?? 0) + 1 < TRIES ? [...was.jobs.slice(1), { ...job, tries: (job.tries ?? 0) + 1 }] : was.jobs.slice(1) }); }
}
