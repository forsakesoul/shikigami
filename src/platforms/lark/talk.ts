// How often the user talks to whom, for the rings of the app's graph: with whom, on which day, and whether in a direct chat or by an
// answer or a mention in a group. No text is kept and none goes to a model. Only while the learning is on, and only on this Mac.
import { randomUUID } from "node:crypto";
import { clean } from "./duty.ts";
import { larkTime, type LarkMessage } from "./chat.ts";
import { friends, type FriendReader } from "./friends.ts";
import { learning } from "./know.ts";
import type { Desk } from "./oncall.ts";
import { APPS, appOf, hiddenApp, HOME, metIn, social, type AppName } from "./people.ts";
import { readSent, type SentLog } from "./sent-log.ts";
import { readsAsAi } from "./style.ts";
import { messageTime } from "../../wake.ts";

const DAY = 86_400_000, BACK = 90, SLICE = 5, PAGES = 200, PAGE = 50;
/** So many days with a direct message of the user's own in the last 30 make the inner ring. Who writes to fewer than ENOUGH people so often
 *  has a lower bar, down to about once a week: the inner ring is for those who are closest to this user, not for the busiest of all users. */
export const OFTEN = 8, WEEKLY = 4, ENOUGH = 12;
export function barOf(days: readonly number[]): number {
  for (let n = OFTEN; n > WEEKLY; n--) if (days.filter((d) => d >= n).length >= ENOUGH) return n;
  return WEEKLY;
}
interface Days { /** Days of direct messages. */ p: string[]; /** Days of answers and mentions in groups. */ g: string[]; name?: string }
interface Talk { id: string; owner: string; upTo: number; /** What the first count has not looked at yet. */ left: [number, number][]; whole: boolean; at: number; people: Record<string, Days> }
/** Another app: days for those the user named, and in WeChat for the others when the chat was last used. part: only those named were looked at. */
interface Private { owner: string; at: number; part?: true; people: Record<string, { p: string[]; last?: string }> }

export const dayOf = (ms: number): string => { const d = new Date(ms); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-"); };
const recent = (days: Iterable<string>, now: number): string[] => { const first = dayOf(now - BACK * DAY); return [...new Set(days)].filter((d) => d >= first).sort(); };
const iso = (t: number) => new Date(t).toISOString().slice(0, 19) + "Z";
const stored = (desk: Desk): Talk | null => { const t = desk.get<Talk | null>("talk"); return t && t.owner === desk.plan()?.owner ? t : null; };

/** Things the user said, not what they passed on. */
const SAID = new Set(["text", "post", "image", "file", "audio", "media", "sticker"]);
type Own = LarkMessage & { chat_type?: string; chat_partner?: { open_id?: string }; reply_to?: string; mentions?: { id?: string }[] };
/** Typed by the user? What agents send is on record since some day; before it, what plainly reads like one is left out. */
function typed(m: Own, log: SentLog): boolean {
  const at = larkTime(m.create_time) ?? null, text = m.content ?? "";
  return m.deleted !== true && m.marked !== true && SAID.has(m.msg_type ?? "") && at !== null && !log.has(String(m.message_id), text, at) && !((log.since === null || at < log.since) && readsAsAi(text, process.env));
}

/** One step of the count: a part of the last 90 days, or once a day what is new. True: something changed. */
export async function countTalk(desk: Desk, now = Date.now(), env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  const owner = desk.plan()?.owner;
  if (!owner || !learning(desk).on || hiddenApp(desk, "lark") || (desk.get("paused") ?? null) !== null) return false;
  let t = stored(desk);
  if (!t) {
    t = { id: randomUUID(), owner, upTo: now, left: [], whole: false, at: now, people: {} };
    for (let d = 0; d < BACK; d += SLICE) t.left.push([now - (d + SLICE) * DAY, now - d * DAY]);
    desk.set("talk", t);
  }
  const first = t.left[0], part: [number, number] | undefined = first ?? (t.whole && now - t.at < DAY ? undefined : [Math.max(t.upTo - DAY, now - BACK * DAY), now]);
  if (!part) return false;
  const log = readSent(env), found = new Map<string, { p: Set<string>; g: Set<string> }>(), answers = new Map<string, Set<string>>();
  const add = (who: string | undefined, kind: "p" | "g", day: string) => { if (!who || who === owner || !/^ou_\w+$/.test(who)) return; const x = found.get(who) ?? { p: new Set(), g: new Set() }; x[kind].add(day); found.set(who, x); };
  await Promise.all((["p2p", "group"] as const).map(async (type) => {
    for (let page = 0, token = ""; ; page++) {
      if (page >= PAGES) throw Error("Search overflow");
      const r = await desk.api.get("im", "+messages-search", "--sender", owner, "--chat-type", type, "--start", iso(part[0]), "--end", iso(part[1]), "--page-size", String(PAGE), "--no-reactions", ...(token ? ["--page-token", token] : []));
      if (!Array.isArray(r.messages)) throw Error("Invalid search page");
      for (const m of r.messages as Own[]) {
        if (m.sender?.id !== owner || !typed(m, log)) continue;
        const day = dayOf(larkTime(m.create_time)!);
        if (type === "p2p") { add(m.chat_partner?.open_id, "p", day); continue; }
        // "@all" has no ID of a person.
        for (const x of m.mentions ?? []) add(x.id, "g", day);
        if (m.reply_to) answers.set(m.reply_to, (answers.get(m.reply_to) ?? new Set()).add(day));
      }
      token = r.has_more && r.page_token ? r.page_token : "";
      if (!token) return;
    }
  }));
  const ids = [...answers.keys()];
  for (let i = 0; i < ids.length; i += PAGE) {
    const r = await desk.api.get("im", "+messages-mget", "--message-ids", ids.slice(i, i + PAGE).join(","), "--no-reactions");
    for (const m of (Array.isArray(r.messages) ? r.messages : []) as LarkMessage[]) if (m.sender?.sender_type === "user") for (const day of answers.get(String(m.message_id)) ?? []) add(m.sender.id, "g", day);
  }
  const people = { ...t.people };
  for (const [who, x] of found) people[who] = { ...people[who], p: [...(people[who]?.p ?? []), ...x.p], g: [...(people[who]?.g ?? []), ...x.g] };
  for (const [who, x] of Object.entries(people)) { const p = recent(x.p, now), g = recent(x.g, now); if (p.length + g.length === 0) delete people[who]; else people[who] = { ...x, p, g }; }
  const left = t.left.slice(first ? 1 : 0), next: Talk = { ...t, left, people, ...(first ? {} : { upTo: now, at: now }), whole: left.length === 0 };
  // Names for those who are nowhere else. Whoever Lark does not know, such as a bot, stays without one and does not show.
  if (next.whole) for (const asks = Object.keys(people).filter((k) => people[k]!.name === undefined); asks.length > 0;) {
    const some = asks.splice(0, 20);
    try {
      const r = await desk.api.get("contact", "+search-user", "--user-ids", some.join(","), "--page-size", String(some.length)), names = new Map(((Array.isArray(r?.users) ? r.users : []) as { open_id?: string; localized_name?: string }[]).map((u) => [u.open_id, clean(u.localized_name ?? "")]));
      for (const k of some) people[k] = { ...people[k]!, name: names.get(k) ?? "" };
    } catch { break; } // asked again tomorrow
  }
  // Turned off, forgotten or begun anew in the meantime: this is nobody's any more.
  if (!learning(desk).on || stored(desk)?.id !== t.id) return false;
  desk.set("talk", next);
  return true;
}

/** Whoever the user named is counted without Lark too: their chat is read anyway. */
const counts = (main: Desk): boolean => learning(main).on || (!main.plan() && friends(main).length > 0);
/** slot: app and account, where an app has two. */
export const privateDue = (main: Desk, now = Date.now(), app: AppName = "wechat", slot: string = app): boolean => counts(main) && now - (main.get<Private | null>("talk-" + slot)?.at ?? 0) >= DAY;
/** Once a day in each app: for those the user named, on which days the user wrote; with the learning on, also the times in the list of chats, where there is one. */
export async function countPrivate(main: Desk, reader: FriendReader, chats: () => Promise<{ chat: string; at: number }[]>, now = Date.now(), app: AppName = "wechat", slot: string = app): Promise<boolean> {
  const old = main.get<Private | null>("talk-" + slot), all = learning(main).on;
  if (!counts(main) || reader.owner === "" || (old && old.owner === reader.owner && now - old.at < DAY)) return false;
  const people: Private["people"] = {};
  if (all) for (const c of await chats()) if (c.at > 0) people[app + ":" + c.chat] = { p: [], last: dayOf(c.at) };
  for (const f of friends(main).filter((x) => appOf(x.key) === app && reader.holds?.(x.chat) !== false)) {
    // Forty chats at once would keep the answers waiting: these are counted when they are read.
    if (f.auto) { people[f.key] = { ...people[f.key], p: recent(f.days ?? [], now) }; continue; }
    const rows = await reader.past(f.chat, 1000);
    const p = recent(rows.flatMap((m) => { const at = messageTime(m); return at && m.sender?.id === reader.owner && m.marked !== true && !reader.ours(m.content ?? "") && !readsAsAi(m.content ?? "", process.env) ? [dayOf(at)] : []; }), now);
    for (const k of new Set([f.key, ...(app === "wechat" ? ["wechat:" + f.chat] : [])])) people[k] = { ...people[k], p };
  }
  if (!counts(main)) return false;
  main.set("talk-" + slot, { owner: reader.owner, at: now, people, ...(all && app === "wechat" ? {} : { part: true as const }) } satisfies Private);
  return true;
}

/** What was counted in an app, with a second account in it as well. */
function counted(desk: Desk, app: AppName): Private | null {
  const x = desk.get<Private | null>("talk-" + app), more = app !== "wechat" ? [] : (desk.db.query("select v from local where k glob 'talk-wechat~*' and v!='null' order by rowid").all() as { v: string }[]).map((r) => JSON.parse(r.v) as Private);
  return more.length === 0 ? x ?? null : [...(x ? [x] : []), ...more].reduce((a, b) => ({ ...a, people: { ...a.people, ...b.people } }));
}

export interface Spoken { /** 1 often, 2 at times, 3 never. */ ring: 1 | 2 | 3; /** Days of direct messages in the last 30, and in the last 90. */ days: number; long?: number; /** The last direct one, and the last in a group. */ last?: string; group?: string; }
/** off: nothing was counted. counting: not all of it yet, so nobody has a ring. */
export type Counted = { state: "done"; often: number } | { state: "counting" | "off"; often: number };
export function spoken(desk: Desk, now: number): { counted: Counted; names: Map<string, string>; of(keys: readonly string[], group?: number, direct?: { days: readonly string[]; last: number }): Spoken | undefined } {
  const t = stored(desk), w = new Map(APPS.flatMap((a) => { const x = counted(desk, a); return x ? [[a, x] as const] : []; })), on = learning(desk).on, lark = t?.whole === true && (on || now - t.at < 7 * DAY), whole = lark || (!desk.plan() && [...w.values()].some((x) => now - x.at < 7 * DAY));
  const month = dayOf(now - 30 * DAY), first = dayOf(now - BACK * DAY);
  const wrote = new Map<string, Set<string>>(), add = (k: string, days: readonly string[]) => { const s = wrote.get(k) ?? new Set(); for (const d of days) if (d > month) s.add(d); wrote.set(k, s); };
  if (lark) for (const [k, x] of Object.entries(t!.people)) add(k, x.p);
  for (const x of w.values()) for (const [k, y] of Object.entries(x.people)) add(k, y.p);
  for (const m of metIn(desk.db)) if (m.direct) add(m.who, m.days ?? []);
  const often = barOf([...wrote.values()].map((s) => s.size));
  return {
    counted: { state: whole ? "done" : on && (desk.plan() || w.size > 0) ? "counting" : "off", often },
    names: new Map(lark ? Object.entries(t!.people).flatMap(([k, x]) => (x.name ? [[k, x.name] as const] : [])) : []),
    /** group: when they last talked with the user in a group beside Lark. direct: in a direct chat there, however long ago. */
    of(keys, met, talks) {
      if (!whole && !talks) return undefined;
      const p = new Set<string>(), g = new Set<string>(), listed: string[] = [];
      let tells = met !== undefined, beyond = false;
      if (met !== undefined) g.add(dayOf(met));
      if (talks) { tells = true; for (const d of talks.days) p.add(d); }
      for (const k of keys) {
        const app = appOf(k), x = w.get(app)?.people[k];
        if (!k.includes(":")) { if (!lark) continue; tells = true; for (const d of t!.people[k]?.p ?? []) p.add(d); for (const d of t!.people[k]?.g ?? []) g.add(d); }
        else if (w.has(app) || app === "wechat") { if (x) { tells = true; for (const d of x.p) p.add(d); if (x.last && x.last >= first) listed.push(x.last); } else if (w.has(app) && !w.get(app)!.part && !k.startsWith(app + ":@")) tells = true; }
        else if (app === "mail" || (HOME[app] === "fans" && keys.every((x) => social(appOf(x))))) beyond = tells = true; // they came to the user's own page there
      }
      if (!tells) return undefined; // only known by name there
      const direct = [...p].filter((d) => d >= first).sort(), groups = [...g].filter((d) => d >= first).sort(), days = direct.filter((d) => d > month).length, last = [...direct, ...listed, ...(talks ? [dayOf(talks.last)] : [])].sort().at(-1), group = groups.at(-1);
      return { ring: days >= often ? 1 : last || group || beyond ? 2 : 3, days, ...(direct.length > 0 ? { long: direct.length } : {}), ...(last ? { last } : {}), ...(group ? { group } : {}) };
    },
  };
}
