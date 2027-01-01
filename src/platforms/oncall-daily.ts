// Where the daily report (daily.ts) gets a day from, beside on-call: Lark chats in which an AI sent something for the user,
// the WeChat chats they named or handed over, the chats of the other apps (oncall-side.ts), what they decided, and the sessions that worked. Read only.
import { existsSync, statSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename } from "node:path";
import { sorter } from "../confined.ts";
import { commits } from "../daily-git.ts";
import { after, clean, dailyPath, dayAt, due, empty, flat, hash, isDay, Ledger, make, peopleOf, stale, startOf, terse, type Day, type Decision, type Deps, type Lapse, type Matter, type Open, type Report, type Word, type Work } from "../daily.ts";
import { check, keyOf as itemOf, loose, mark, quick, revision, rootOf, standings, worth, type Loose, type Proof, type Standing } from "../daily-ends.ts";
import { sessionAddress } from "../sessions/address.ts";
import { asksFirst, History, projectOf } from "../sessions/history.ts";
import { messageTime } from "../wake.ts";
import type { Meeting } from "../meetings.ts";
import { metOn } from "./oncall-meetings.ts";
import type { LarkMessage } from "./lark/chat.ts";
import { friends } from "./lark/friends.ts";
import { finish, finished, items, lines, nameBeside, unfinish, waits, type Line } from "./lark/board.ts";
import { larkReader, type Reader } from "./lark/know.ts";
import { gist, tell } from "./lark/notify.ts";
import { all, openAsks, titles, type Ask } from "./lark/oncall-ask.ts";
import { didBetween, type Did, type Names } from "./lark/oncall-mandate.ts";
import { didSame } from "./lark/oncall-same.ts";
import { didSignIn } from "./lark/signin.ts";
import type { DailyPage, Split } from "./lark/oncall-app.ts";
import type { Desk } from "./lark/oncall.ts";
import { circleOf, HOME, keyOf, metIn, personOf, persons, workNames } from "./lark/people.ts";
import { readSent, sentBy } from "./lark/sent-log.ts";
import { localeOf, type Locale } from "../i18n.ts";
import { chains, makeWeek, wanted, weekOf, type Chain } from "../daily-week.ts";
import { reviewAt, yearOf, type Used } from "../year.ts";

const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR, PAGES = 60;
/** Numbers of today are looked up so often, and what failed is tried again after so long. */
const EVERY = 30 * MINUTE, AGAIN = 10 * MINUTE;
/** So long a finished day waits for an app that cannot be read. It is there before the user is told in the morning. */
const WAITS = 3 * HOUR;
/** So many of the last things a session said are looked at. */
const SAID = 400;
/** From this hour on the user is told that yesterday's is there. */
const MORNING = 8;

/** The desk of a chat app beside Lark, as far as the report needs it. */
type Teller = Desk & { said(main: Desk, from: number, to: number, only?: readonly string[]): Promise<Word[]>; /** What on-call sent, without asking the app. */ counted?(main: Desk, from: number, to: number): Word[] };
type Own = LarkMessage & { chat_name?: string; chat_type?: string; chat_partner?: { open_id?: string } };
const iso = (t: number) => new Date(t).toISOString().slice(0, 19) + "Z";

/** What an AI sent in Lark under the user's name. */
export async function larkSent(desk: Desk, from: number, to: number, signal: AbortSignal, reader: Reader = larkReader(desk), by = sentBy(process.env)): Promise<Word[]> {
  const me = desk.plan().owner as string, self = desk.get("self"), names = new Map([...metIn(desk.db).map((m) => [m.who, m.name] as const), ...workNames(desk.db)]), out: Word[] = [];
  for (let page = 0, token = ""; page < PAGES; page++) {
    if (signal.aborted) return out;
    const r = await desk.api.get("im", "+messages-search", "--sender", me, "--start", iso(from), "--end", iso(to), "--page-size", "50", "--no-reactions", ...(token ? ["--page-token", token] : []));
    if (!Array.isArray(r.messages)) throw Error("Invalid search page");
    for (const m of r.messages as Own[]) {
      const at = messageTime(m), chat = m.chat_id;
      if (at === null || typeof chat !== "string" || chat === self || m.deleted || m.sender?.id !== me || !reader.agent(m)) continue;
      const direct = m.chat_type === "p2p", who = direct ? m.chat_partner?.open_id ?? "" : "";
      out.push({ app: "lark", chat, where: m.chat_name ?? "", direct, id: String(m.message_id), at, who, name: names.get(who) ?? (direct ? m.chat_name ?? "" : ""), text: m.content ?? "", mine: true, agent: true, by: by(String(m.message_id), m.content ?? "", at), ...(who && circleOf(desk, who) === "life" ? { life: true } : {}) });
    }
    token = r.has_more && r.page_token ? r.page_token : "";
    if (!token) return out;
  }
  throw Error("Search overflow");
}
/** The whole of the chats in which it did. */
export async function larkDay(desk: Desk, from: number, to: number, signal: AbortSignal, reader: Reader = larkReader(desk), by = sentBy(process.env)): Promise<Word[]> {
  const sent = await larkSent(desk, from, to, signal, reader, by), me = desk.plan().owner as string, out: Word[] = [];
  for (const chat of new Set(sent.map((w) => w.chat))) {
    if (signal.aborted) return out;
    const own = sent.filter((w) => w.chat === chat), like = own[0]!, rows = await reader.read(chat, from, to);
    const partner = like.direct ? rows.find((m) => m.sender?.id && m.sender.id !== me)?.sender : undefined, who = like.who || partner?.id || "", name = partner?.name || like.name;
    const seen = new Set<string>();
    for (const m of rows) {
      const at = messageTime(m), id = String(m.message_id), mine = m.sender?.id === me;
      if (at === null || m.deleted || (m.msg_type !== "text" && m.msg_type !== "post") || !m.content?.trim()) continue;
      const agent = mine && reader.agent(m), person = /^ou_\w+$/.test(m.sender?.id ?? "") && m.sender?.sender_type !== "app";
      seen.add(id);
      out.push({ ...like, id, at, who: mine ? (like.direct ? who : "") : person ? m.sender!.id! : "", name: mine ? name : m.sender?.name ?? "", where: like.where || name, text: m.content, mine, agent, by: agent ? by(id, m.content, at) : "" });
    }
    // More than one reading takes, or a kind without text: it still counts.
    for (const w of own) if (!seen.has(w.id)) out.push({ ...w, who, name });
  }
  return out;
}

/** What the user answered themselves: not what a rule or somebody else did for them. */
export function decisions(asks: readonly Ask[], from: number, to: number, nameOf: (owner: string) => string): Decision[] {
  return asks.flatMap((a) => {
    if (a.decided === undefined || a.decided < from || a.decided >= to || a.by || a.via === "standing" || a.via === "same" || a.phone || (a.state !== "yes" && a.state !== "no" && a.state !== "words")) return [];
    const text = clean(a.short ?? gist(a.text, 60), 80), words = a.state === "words" ? clean(a.words, 60) : "";
    return text === "" ? [] : [{ text, how: a.state, ...(words ? { words } : {}), at: a.decided, session: a.owner, name: nameOf(a.owner) }];
  });
}
/** What waited for the user until it lapsed. The session was told not to do it, and they should know that it was asked. */
export const lapses = (asks: readonly Ask[], from: number, to: number, nameOf: (owner: string) => string): Lapse[] => asks.flatMap((a) => {
  const text = a.lapsed && a.decided !== undefined && a.decided >= from && a.decided < to ? clean(a.short ?? gist(a.text, 60), 80) : "";
  return text === "" ? [] : [{ text, at: a.decided!, session: a.owner, name: nameOf(a.owner) }];
}).sort((a, b) => a.at - b.at);
/** What is open when the report is made, from the list across the sessions (lark/board.ts). Other apps' chats may be private life. */
export function opens(list: readonly Line[], asks: readonly Ask[], nameOf: (owner: string) => string): Open[] {
  return list.flatMap((x) => {
    const text = clean(x.what, 80), to = x.own ? undefined : asks.find((a) => a.owner === x.owner && a.at === x.since)?.to;
    if (text === "" || (x.chat !== undefined && !x.chat.startsWith("oc_") && (x.app === undefined || HOME[x.app] !== "work"))) return [];
    // Once they have answered, it is the session's turn again.
    const waits = to ? to.people.map((p) => p.name).join(", ") : x.answered ? "" : x.waits ?? "";
    return [{ text, waits: waits === "me" ? waits : clean(waits, 60), session: x.owner, name: x.owner ? nameOf(x.owner) : "", since: x.since, ...(x.chat ? { chat: x.chat } : {}), ...(x.own && x.id ? { id: x.id, last: x.at } : {}) }];
  }).slice(0, 12);
}
/** Whether it can still be told what a directory belongs to. A worktree that was removed may say nothing: then what was noted stays. */
const known = (dir: string) => asksFirst(dir) || existsSync(dir) || projectOf(dir).dir !== dir;
/** Sessions that somebody works in, and what they did last. */
export function worked(history: History, from: number, to: number): Work[] {
  history.glance();
  return history.list().flatMap((p): Work[] => {
    if (!p.worth) return [];
    const path = history.path(p.id);
    try { if (path === undefined || statSync(path).mtimeMs < from) return []; } catch { return []; }
    const d = history.doing(p.id);
    // How it says it stands tells more than what was asked of it.
    const text = d?.stood?.text || d?.text;
    return d === undefined || !text || d.last < from || d.last >= to ? [] : [{ id: sessionAddress(p.agent, p.id), name: flat(d.title, 60), project: known(d.dir) ? projectName(d.dir) : "", text, at: d.last, ...(d.stood ? { status: d.stood.state } : {}) }];
  });
}
/** Everything that sessions said at the end of a turn, for whoever does several things in one. */
export async function turned(history: History, from: number, to: number, signal: AbortSignal): Promise<{ work: Work[]; dirs: Set<string> }> {
  history.glance();
  const work: Work[] = [], dirs = new Set<string>();
  for (const p of history.list()) {
    if (signal.aborted) break;
    if (!p.worth) continue;
    const said = history.turns(p.id, from, to);
    if (said.length === 0) continue;
    await Bun.sleep(0); // the receiver has other things to do as well
    const d = history.doing(p.id), dir = d?.dir || p.dir, project = known(dir) ? projectName(dir) : "", name = flat(d?.title || p.title, 60), id = sessionAddress(p.agent, p.id);
    if (project !== "" && !asksFirst(dir)) dirs.add(projectOf(dir).dir);
    for (const s of said) work.push({ id, name, project, text: s.text, at: s.at, ...(s.state ? { status: s.state } : {}) });
  }
  return { work, dirs };
}
/** Who is at a chat now, for what was sent before sends said by whom. */
function atChat(desk: Desk): Map<string, string> {
  const out = new Map<string, string>();
  for (const w of waits(desk).watches) out.set(w.chat, w.owner);
  for (const m of desk.party?.members() ?? []) out.set(m.chat, m.owner);
  return out;
}

/** Whether something that was open beside the matters is over: ticked off on the board, or answered by the user or in the chat. */
export function overOf(desk: Desk, x: Open, watches: ReturnType<typeof waits>["watches"] = waits(desk).watches): { at: number; by: "board" | "answer" | "chat" } | undefined {
  const done = finished(desk).find((i) => (x.id ? i.id === x.id : i.owner === x.session && clean(i.what, 80) === x.text));
  if (done) return { at: done.over, by: "board" };
  if (x.id) return undefined;
  const ask = all(desk).find((a) => a.owner === x.session && a.at === x.since);
  if (ask) return ask.decided !== undefined && (ask.state === "yes" || ask.state === "no" || ask.state === "words") ? { at: ask.decided, by: "answer" } : undefined;
  const answered = x.chat === undefined ? 0 : Math.max(0, ...watches.filter((w) => w.chat === x.chat && w.owner === x.session).map((w) => w.answered ?? 0));
  return answered > x.since ? { at: answered, by: "chat" } : undefined;
}
/** What sessions said of how they stand, what was ticked off, and what was written in the chats of these matters. */
export async function proofsOf(main: Desk, ledger: Ledger, history: Pick<History, "statuses" | "doing">, open: readonly Loose[], since: number, chats: boolean, signal: AbortSignal, reader?: Pick<Reader, "read">, others?: (chats: string[]) => Promise<Word[]>): Promise<Proof[]> {
  const now = Date.now(), out: Proof[] = [], ids = new Set(open.map((x) => x.m.session).filter(Boolean));
  for (let day = dayAt(since); day <= dayAt(now); day = after(day)) for (const w of ledger.work(day)) {
    ids.add(w.id);
    if (w.at >= since) out.push({ at: w.at, by: "session", source: w.name, text: w.text, session: w.id, ...(w.status ? { state: w.status } : {}) });
  }
  for (const session of ids) {
    if (signal.aborted) return out;
    await Bun.sleep(0); // the receiver has other things to do as well
    const d = history.doing(session), source = d?.title ?? "", said = history.statuses(session).filter((s) => s.at >= since && s.text !== "").slice(-SAID);
    for (const s of said) out.push({ at: s.at, by: "session", source, text: s.text, session, ...(s.state ? { state: s.state } : {}) });
  }
  for (const x of finished(main)) if (x.over >= since) out.push({ at: x.over, by: "board", source: "", text: x.what, ...(x.owner ? { session: x.owner } : {}), ...(x.chat ? { chat: x.chat } : {}) });
  if (!chats) return out;
  const places = new Map<string, { from: number; name: string; life: boolean }>();
  for (const { m } of open) if (m.chat !== "") { const p = places.get(m.chat); places.set(m.chat, { from: Math.min(p?.from ?? m.from, m.from), name: m.where || m.name, life: m.life }); }
  const read = reader ?? (main.plan() ? larkReader(main) : { read: async () => [] });
  for (const [chat, p] of places) {
    if (signal.aborted) return out;
    if (!chat.startsWith("oc_")) continue;
    // One that cannot be read any more says nothing. The others still do.
    const rows = await read.read(chat, p.from, now).catch(() => []);
    for (const m of rows) {
      const at = messageTime(m);
      if (at === null || at < since || m.deleted || (m.msg_type !== "text" && m.msg_type !== "post") || !m.content?.trim()) continue;
      out.push({ at, by: "chat", source: p.name, text: (m.sender?.name ? m.sender.name + ": " : "") + m.content, chat, ...(p.life ? { life: true } : {}) });
    }
  }
  for (const w of (await others?.([...places.keys()]).catch(() => [])) ?? []) { const p = places.get(w.chat); if (p) out.push({ at: w.at, by: "chat", source: p.name, text: w.name && !w.mine ? w.name + ": " + w.text : w.text, chat: w.chat, ...(p.life ? { life: true } : {}) }); }
  return out;
}

export function dailyDeps(main: Desk, ledger: Ledger, history: History): Deps {
  const nameOf = (owner: string) => { try { return owner === "" ? "" : flat(history.doing(owner)?.title ?? "", 60); } catch { return ""; } };
  // Every other chat app that can tell what was written in a time.
  const others = () => main.others.filter((d): d is Teller => typeof (d as Partial<Teller>).said === "function" && d.plan() !== null && d.plan() !== undefined);
  const still = async (words: Word[]): Promise<Open[]> => {
    const names = new Map(words.map((w) => [w.chat, w.where || w.name]));
    for (const x of (await main.details(main.status())).coverage.separate) if (x.name) names.set(x.chat, x.name);
    return opens(lines(main, { state: waits(main), chat: (c) => names.get(c) || nameBeside(main, c), blocked: [] }, Date.now(), localeOf(main.get("locale"))).filter((x) => x.own || x.chat === undefined || names.get(x.chat) || nameBeside(main, x.chat)), openAsks(main), nameOf);
  };
  const named = (words: Word[]): Word[] => { const at = atChat(main); return words.map((w) => (w.agent && !w.by && at.has(w.chat) ? { ...w, by: at.get(w.chat)! } : w)); };
  return {
    now: Date.now, ledger, ask: sorter("daily"), lang: () => localeOf(main.get("locale")), nameOf,
    stands: (session) => { try { return history.doing(session)?.stood; } catch { return undefined; } },
    over: (x) => overOf(main, x), ticked: () => Math.max(0, ...finished(main).map((x) => x.over)),
    proofs: (open, since, chats, signal) => proofsOf(main, ledger, history, open, since, chats, signal, undefined, async (chats) => (await Promise.all(others().map((d) => d.said(main, since, Date.now(), chats).catch(() => [])))).flat()),
    async gather(from, to, signal): Promise<Day | null> {
      const chats: Word[] = [];
      let missing = false;
      for (const d of others()) try { chats.push(...await d.said(main, from, to)); } catch (e) {
        console.error("daily report, " + d.app + ": " + (e instanceof Error ? e.message : String(e)).slice(0, 200));
        missing ||= (d.counted?.(main, from, to).length ?? 0) > 0;
      }
      // An app that cannot be read just now, though on-call sent there: a day that is over waits for it a little. After that, and
      // where nothing is known of it, the rest is reported all the same.
      if (missing && Date.now() >= to && Date.now() - to < WAITS) return null;
      const lark = main.plan() ? await larkDay(main, from, to, signal) : [];
      ledger.worked(worked(history, from, to));
      const { work, dirs } = await turned(history, from, to, signal), told = new Map(work.map((w) => [w.id, w]));
      // Of a transcript that is gone there is still what was noted.
      const noted = ledger.work(dayAt(from)), at = (owner: string) => told.get(owner) ?? noted.find((w) => w.id === owner);
      work.push(...noted.filter((w) => !told.has(w.id)));
      for (const x of didBetween(main, from, to - 1)) work.push({ id: x.by, name: at(x.by)?.name || nameOf(x.by), project: at(x.by)?.project ?? "", text: x.what, at: x.at, status: "done" });
      for (const x of finished(main)) if (x.over >= from && x.over < to) work.push({ id: x.owner ?? "", name: x.owner ? at(x.owner)?.name || nameOf(x.owner) : "", project: (x.owner && at(x.owner)?.project) || "", text: x.what, at: x.over, status: "done" });
      for (const dir of dirs) for (const c of (await commits(dir, from, to, signal)) ?? []) work.push({ id: "", name: "", project: projectName(dir), text: c.text, at: c.at, commit: true, ...(c.merged === undefined ? {} : { merged: c.merged }), ...(c.tag ? { tag: c.tag } : {}) });
      const asks = all(main), now = Date.now();
      const words = named([...lark, ...chats]);
      return { words, work, decided: decisions(asks, from, to, nameOf), lapsed: lapses(asks, from, to, nameOf), open: now - to < DAY ? await still(words) : [] };
    },
    async sent(from, to, signal) {
      const got = main.plan() ? await larkSent(main, from, to, signal) : [];
      ledger.worked(worked(history, from, to));
      return named([...got, ...others().flatMap((d) => d.counted?.(main, from, to) ?? [])]);
    },
  };
}

const said: Record<Locale, { title: string; text: string }> = {
  zh: { title: "日报好了", text: "昨天的式神日报好了，在式神 App 里看。" }, en: { title: "Your daily report is ready", text: "Yesterday's report is in the Shikigami app." },
  ja: { title: "日報ができました", text: "昨日の日報は式神アプリで見られます。" }, es: { title: "Tu informe diario está listo", text: "El informe de ayer está en la app Shikigami." },
};
/** Since when there is a record of what an AI sent. */
export function firstDay(ledger: Ledger, since: number | null, now: number): string {
  const old = ledger.mark("first");
  if (old !== undefined && isDay(old)) return old;
  const first = dayAt(Math.max(since ?? now, now - 30 * DAY));
  ledger.setMark("first", first);
  return first;
}
/** The days that the page wants summed up, as long as they still need it. */
export function asked(l: Ledger, now: number): [string, string] | undefined {
  const [from = "", to = ""] = (l.mark("week") ?? "").split(" ");
  if (!isDay(from) || !isDay(to)) return undefined;
  if (wanted(l, from, to, now)) return [from, to];
  l.setMark("week", "");
  return undefined;
}
/** One look: the numbers of today, a report that is due, and the word that it is there. Returns when to look again. */
export async function dailyRound(d: Deps, first: string, state: { looked: number; /** After trouble the AI is left alone until then. */ rest?: number }, signal: AbortSignal, notify: (day: string) => Promise<void>): Promise<number> {
  const now = d.now(), today = dayAt(now);
  if (now - state.looked >= EVERY) {
    state.looked = now;
    const got = await d.sent(startOf(today), now, signal);
    if (got) d.ledger.record(got);
  }
  // Somebody looks at it and waits.
  const week = asked(d.ledger, now), anew = terse(d.ledger, first, now);
  // Days of it that are still to be written anew come first, or it would be put together twice.
  if (week && !(anew && anew >= week[0] && anew <= week[1]) && !signal.aborted) return (await makeWeek(d, week[0], week[1], signal))?.trouble ? HOUR : 0;
  const day = due(d.ledger, first, now) ?? (stale(d.ledger, now) ? today : terse(d.ledger, first, now));
  let wait = MINUTE;
  if (day !== undefined && !signal.aborted) {
    const made = await make(d, day, signal);
    // Drafting answers uses the same allowance and comes first.
    wait = made === null ? AGAIN : made.trouble ? HOUR : MINUTE;
  }
  // What ended since is seen at once where it is plain. An AI is asked about the rest, all in one, and seldom.
  if (!signal.aborted) quick(d);
  const more = wait === MINUTE && !signal.aborted && now >= (state.rest ?? 0) ? worth(d) : undefined;
  if (more && (await check(d, more === "deep", signal)) === "trouble") state.rest = d.now() + HOUR;
  const last = dayAt(startOf(today) - HOUR), r = d.ledger.report(last);
  if (r && !r.partial && !empty(r) && !r.trouble && d.ledger.mark("told") !== last && new Date(d.now()).getHours() >= MORNING) {
    d.ledger.setMark("told", last);
    await notify(last);
  }
  return wait;
}
/** Runs beside the receiver, which holds the service lock; Lark or not. */
export async function followDaily(main: Desk): Promise<void> {
  const over = new AbortController(), state: { looked: number; rest?: number } = { looked: 0 };
  let ledger: Ledger | undefined, deps: Deps | undefined;
  // Whoever opens a week does not wait for the next look, but after trouble that holds for them too.
  let early = 0;
  for (let next = Date.now() + MINUTE; !main.stopping; await Bun.sleep(5_000)) {
    // "Pause everything" holds for reading too.
    if ((Date.now() < next && !(Date.now() >= early && ledger && asked(ledger, Date.now()))) || !main.isSetUp() || (main.get("paused") ?? null) !== null) continue;
    try {
      ledger ??= new Ledger(dailyPath(process.env));
      if (!deps) { const history = new History(); ledger.moved(history.list().map((p) => ({ id: sessionAddress(p.agent, p.id), project: projectName(p.dir) }))); deps = dailyDeps(main, ledger, history); }
      const lang = deps.lang();
      const wait = await dailyRound(deps, firstDay(ledger, readSent(process.env).since, Date.now()), state, over.signal,
        (day) => tell(main, said[lang].text, { tier: "fyi", id: "daily:" + day, title: said[lang].title, body: "", open: { page: "daily", day } }));
      next = Date.now() + wait;
      early = wait > MINUTE ? next : 0;
    } catch (e) { console.error("daily report: " + (e instanceof Error ? e.message : String(e)).slice(0, 200)); early = next = Date.now() + AGAIN; }
  }
  over.abort();
}

const time = (ms: number) => new Date(ms).toISOString();
/** How it stands by now, beside what was said that day. */
const stand = (key: string, s: Standing) => ({ key, state: s.state, ...(s.state !== "done" ? (s.quiet ? { quiet: true, last: time(s.last) } : {}) : s.end ? { ended: time(s.end.at), endedDay: dayAt(s.end.at), endedBy: s.end.by, endedFrom: s.end.source, endedWhy: s.end.why } : {}) });
const shown = (r: Report, at: ReturnType<typeof standings>) => ({
  headline: r.headline, trouble: r.trouble ?? "", made: time(r.made),
  matters: r.matters.map((m) => ({ ...m, whole: m.topic !== undefined, words: undefined, ...stand(rootOf(m), at.of(m)), from: time(m.from), to: time(m.to), waits: m.waits ?? "", again: m.first !== undefined, first: undefined, others: m.others.map((o) => o.name) })),
  decided: r.decided.map((x) => ({ ...x, words: x.words ?? "", at: time(x.at) })), lapsed: (r.lapsed ?? []).map((x) => ({ ...x, at: time(x.at) })), open: r.open.map((x) => ({ ...x, ...stand(itemOf(x), at.item(x)), id: undefined, since: time(x.since) })),
});
const isSplit = (x: unknown): x is Split => x === "project" || x === "person" || x === "group";
/** What the project of a directory is called. The home directory and temporary ones are none. */
function projectName(dir: string): string {
  const at = projectOf(dir);
  return dir === "" || at.dir === homedir() || at.dir === "/" || [tmpdir(), "/tmp", "/private", "/var"].some((d) => at.dir === d || at.dir.startsWith(d + "/")) ? "" : flat(at.name, 40);
}
/** Sessions that somebody worked in. */
export const usedOf = (history: Pick<History, "list">): Used[] => history.list().flatMap((p) => (p.worth ? [{ at: p.last, project: projectName(p.dir) }] : []));
/** The app's part of it, on the Mac and on a paired phone. */
export function dailyPage(desk: () => Desk, open: () => Ledger = () => new Ledger(dailyPath(process.env)), now: () => number = Date.now, used: () => Used[] = () => { const h = new History(); try { return usedOf(h); } finally { h.close(); } }, named: <T>(use: (names: Names) => T) => T = titles, met: () => Meeting[] = () => []): DailyPage {
  let ledger: Ledger | undefined;
  const at = () => (ledger ??= open());
  /** Seven days from the one asked for, or up to now. */
  const week = (asked: string, far: boolean): object => {
    const l = at(), t = now(), today = dayAt(t), from = isDay(asked) && asked <= today ? asked : after(today, -6), end = after(from, 6), to = end < today ? end : today;
    const people = persons(desk().db), projects = l.projects(), all = chains(l, from, to, t), by = new Map(all.map((c) => [c.root, c])), sum = weekOf(l, from, to), making = wanted(l, from, to, t), days = l.days();
    if (making) l.setMark("week", from + " " + to);
    const project = (m: Matter) => { const p = m.life ? "" : m.project || (projects.get(m.session) ?? ""); return p === basename(homedir()) ? "" : p; }, told = (k: string) => (far && k !== "" ? hash(k) : k);
    const mine = (c: Chain) => c.now.state !== "done" && c.last.waits === "me";
    const entry = (list: Chain[], o: { text?: string; topic?: string; stage?: string; minor?: boolean }) => {
      const c = list.find((x) => mine(x)) ?? list.find((x) => x.now.state !== "done") ?? list.at(-1)!, m = c.last, one = list.length === 1;
      return { ...m, first: undefined, from: time(Math.min(...list.map((x) => x.days[0]!.m.from))), to: time(Math.max(...list.map((x) => x.last.to))), waits: m.waits ?? "", others: [], sent: 0, project: project(m), person: told(m.group ? "" : personOf(people, m.who)?.id ?? m.who), room: told(m.group || m.where !== "" ? m.chat : ""),
        ...stand(c.root, c.now), ...(one ? {} : { key: "" }), id: c.root, stage: o.stage ?? c.stage, topic: o.topic ?? m.topic ?? "", guarded: list.some((x) => x.days.some((d) => d.m.guarded)), whole: o.text !== undefined || m.topic !== undefined, outcome: o.text ?? m.outcome, minor: o.minor === true, ...(far ? { who: "", chat: "", session: "" } : {}),
        // What each day said of it is where it is from.
        told: list.flatMap((x) => x.days.map((d) => ({ day: d.day, text: d.m.topic !== undefined ? d.m.outcome || d.m.title : [d.m.title, d.m.outcome].filter(Boolean).join(" · ") }))).sort((a, b) => (a.day < b.day ? -1 : 1)) };
    };
    const used = new Set(sum?.entries.flatMap((e) => e.of)), put = (sum?.entries ?? []).flatMap((e) => { const list = e.of.flatMap((r) => by.get(r) ?? []); return list.length === 0 ? [] : [entry(list, { text: e.text, topic: e.topic, stage: e.stage ?? "" })]; });
    const reports = l.reports(from, to), last = reports.at(-1), standing = standings(l, t);
    return {
      span: "week", day: from, from, to, today, first: l.mark("first") ?? today, days, year: 0, making, trouble: sum?.trouble ?? "", ready: reports.length > 0, partial: last?.partial === true, made: time(sum?.made ?? last?.made ?? t), headline: sum?.headline ?? "", names: l.names(),
      people: 0, sent: Object.keys(days).filter((d) => d >= from && d <= to).reduce((n, d) => n + l.counts(d).sent, 0), hours: [], kind: "", split: l.mark("split") ?? "project", steps: [],
      // Those that the summary leaves out are there too, after it.
      matters: [...put, ...all.filter((c) => !used.has(c.root)).map((c) => entry([c], { minor: put.length > 0 && !c.last.life && !mine(c) }))],
      decided: reports.flatMap((r) => r.decided.map((x) => ({ ...x, words: x.words ?? "", at: time(x.at), ...(far ? { session: "" } : {}) }))),
      lapsed: reports.flatMap((r) => (r.lapsed ?? []).map((x) => ({ ...x, at: time(x.at), ...(far ? { session: "" } : {}) }))),
      // What is open is as of now, so that of an older week says nothing.
      open: to === today && last ? last.open.map((x) => ({ ...x, ...stand(itemOf(x), standing.item(x)), id: undefined, since: time(x.since), project: projects.get(x.session) ?? "", person: "", room: "", ...(far ? { session: "", chat: "" } : {}) })) : [],
    };
  };
  return {
    renew() { try { ledger?.close(); } catch { /* it was broken */ } ledger = undefined; },
    latest() { try { const r = at().db.query("select max(day) day, count(*) n from reports").get() as { day: string | null; n: number }; return { latest: r.day ?? "", count: r.n, rev: revision(at()) }; } catch { return undefined; } },
    view(asked, far, o = {}) {
      if (o.span === "week") return week(asked, far === true);
      const l = at(), today = dayAt(now()), people = persons(desk().db), projects = l.projects();
      if (isSplit(o.by)) l.setMark("split", o.by);
      const same = (who: string) => personOf(people, who)?.id ?? who, project = (session: string) => { const p = projects.get(session) ?? ""; return p === basename(homedir()) ? "" : p; };
      // Private life belongs to no project. A phone tells people and chats apart, and does not learn which they are.
      const whose = { project: (m: Matter) => (m.life ? "" : m.project || project(m.session)), person: (m: Matter) => (m.group ? "" : same(m.who)), group: (m: Matter) => (m.group || m.where !== "" ? m.chat : "") };
      const told = (k: string) => (far && k !== "" ? hash(k) : k), of = (m: Matter) => ({ project: whose.project(m), person: told(whose.person(m)), room: told(whose.group(m)) });
      const kind = isSplit(o.kind) && o.key ? o.kind : undefined, want = kind === "person" ? same(o.key!) : o.key;
      const its = (k: string) => k !== "" && (k === want || hash(k) === want), mine = (m: Matter) => kind === undefined || its(whose[kind](m)), by = (session: string) => kind === undefined || (kind === "project" && its(project(session)));
      const days = kind === undefined ? l.days() : Object.fromEntries(l.reports().flatMap((x) => { const n = x.matters.filter(mine).length; return n > 0 ? [[x.day, n]] : []; })), known = Object.keys(days).filter((d) => d <= today).sort();
      const last = known.at(-1) === today && (l.report(today)?.matters.length ?? 0) === 0 ? known.at(-2) : known.at(-1);
      const day = isDay(asked) && asked <= today ? asked : last ?? today, whole = l.report(day), c = l.counts(day);
      const near = (chat?: string) => { const m = chat ? whole?.matters.find((x) => x.chat === chat) : undefined; return m ? of(m) : { person: "", room: "" }; };
      const r = whole && kind !== undefined ? { ...whole, matters: whole.matters.filter(mine), decided: whole.decided.filter((x) => by(x.session)), lapsed: whole.lapsed?.filter((x) => by(x.session)), open: whole.open.filter((x) => by(x.session) || (kind === "group" && x.chat !== undefined && its(x.chat))) } : whole;
      const live = day === today ? { decided: decisions(all(desk()), startOf(today), now(), () => "").filter((x) => by(x.session)).map((x) => ({ ...x, words: x.words ?? "", at: time(x.at) })), lapsed: lapses(all(desk()), startOf(today), now(), () => "").filter((x) => by(x.session)).map((x) => ({ ...x, at: time(x.at) })) } : {};
      const did = [...didBetween(desk(), startOf(day), startOf(after(day)) - 1), ...didSame(desk(), startOf(day), startOf(after(day)) - 1), ...didSignIn(desk(), startOf(day), startOf(after(day)) - 1)].sort((a, b) => a.at - b.at).filter((d) => by(d.by)), worked = new Map(did.length > 0 ? l.work(day).map((w) => [w.id, w.name]) : []);
      const steps = did.length === 0 ? [] : named((names) => { const who = new Map([...new Set(did.map((d) => d.by))].map((by) => [by, worked.get(by) || names(by) || ""])); return did.map((d: Did & { under?: string }) => ({ text: d.what, undo: d.undo, ...(d.under ? { under: d.under } : {}), at: time(d.at), session: d.by, name: who.get(d.by)! })); });
      const got = {
        steps, day, today, names: l.names(), first: l.mark("first") ?? today, days, year: reviewAt(day, today, Object.keys(days)),
        people: peopleOf(r, c, same).length, sent: kind === undefined ? c.sent : [...new Map((r?.matters ?? []).map((m) => [m.chat, m.sent])).values()].reduce((a, b) => a + b, 0), hours: kind === undefined ? c.hours : [],
        kind: kind ?? "", split: l.mark("split") ?? "project", ready: r !== undefined, partial: r?.partial === true,
        // Read where they are kept, so what the user takes out is gone here too. Not on a phone, and in no part of a day.
        meetings: far || kind !== undefined ? [] : metOn(met(), startOf(day), startOf(after(day))),
        ...(r ? shown(r, standings(l, now())) : { headline: "", trouble: "", matters: [], decided: [], lapsed: [], open: [] }), ...live,
      };
      const matters = got.matters.map((m, i) => ({ ...m, ...of(r!.matters[i]!) })), open = got.open.map((x) => ({ ...x, ...near(x.chat), project: project(x.session) }));
      // Nothing can be opened from a phone, so it is not told where things are.
      return far ? { ...got, steps: got.steps.map((x) => ({ ...x, session: "" })), matters: matters.map((m) => ({ ...m, who: "", chat: "", session: "" })), decided: got.decided.map((x) => ({ ...x, session: "" })), lapsed: got.lapsed.map((x) => ({ ...x, session: "" })), open: open.map((x) => ({ ...x, session: "", chat: "" })) } : { ...got, matters, open };
    },
    mark(id, over) {
      // It is the same item as on the board, where the sessions see it. One that cannot be put back there stays over.
      const item = id.startsWith("b:") ? id.slice(2) : undefined;
      if (item !== undefined && !over && ![...items(desk()), ...finished(desk())].some((x) => x.id === item)) return false;
      if (!mark(at(), id, over, now())) return false;
      if (item !== undefined) { if (over) finish(desk(), item, now()); else unfinish(desk(), item); }
      return true;
    },
    year(asked) {
      const l = at(), today = dayAt(now()), people = persons(desk().db);
      if (!Number.isInteger(asked) || reviewAt(asked + "-12-31", today, Object.keys(l.days())) !== asked) return undefined;
      const { latest, sessions, ...y } = yearOf(l, asked, now(), (who) => personOf(people, who)?.id ?? who, (who) => circleOf(desk(), who) === "work", used());
      return { ...y, ...(latest === undefined ? {} : { latest: time(latest) }), ...(sessions ? { sessions: { ...sessions, latest: time(sessions.latest) } } : {}) };
    },
  };
}
