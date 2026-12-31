// Where dates are looked for (dates.ts), beside on-call: Lark, the chats covered in other apps, and the mailboxes that the user said yes to. Read only.
import { asking, sorter } from "../confined.ts";
import { messageTime } from "../wake.ts";
import { calendarRound, clashes, type Deps as CalendarDeps } from "../calendar.ts";
import { choose, look, lookRound, moved, moves, noted, turnOff, turnOn, undo, waiting, wrote, type Along, type Dates, type Deps, type Plan, type Said, type Source, type Time } from "../dates.ts";
import { keep, ringing } from "../draft.ts";
import { APPS, CHAT_APPS, localeOf, type Locale } from "../i18n.ts";
import { dueNow, HEARD_FORM, HEARD_SCHEMA, heardOne, heardPart, lineOf, mayPass, takeHeard, toldDue } from "./heard.ts";
import { AppTrouble } from "./app-trouble.ts";
import { wroteHere } from "./oncall-gate.ts";
import { heardDays, heardLeaves } from "./lark/away.ts";
import { covered } from "./lark/beside.ts";
import { larkCalendar } from "./lark/calendar.ts";
import type { LarkMessage } from "./lark/chat.ts";
import { larkReader, type Reader } from "./lark/know.ts";
import type { Desk } from "./lark/oncall.ts";
import type { DatesPage } from "./lark/oncall-app.ts";
import { tell } from "./lark/notify.ts";
import { readable } from "./lark/oncall-policy.ts";
import { appOf, circleOf, keyOf, metIn, personOf, persons } from "./lark/people.ts";
import { accounts, isObject, mailCliPath, refuseMail, inboxSince, showAll, writtenTo } from "./mail/chat.ts";
import { active, change as changeTodos, hash, look as lookTodos, offer, saidDone } from "../todos.ts";
import { addressOf, bulk, nameOf, withholds } from "./mail/round.ts";
import { cliRunner } from "./run.ts";
import type { CliRun } from "./types.ts";

const DAY = 86_400_000, PAGES = 20;
const text = (v: unknown): string => (typeof v === "string" ? v : "");
/** Looked up once a day: whom the user writes to changes slowly. */
function daily<T>(make: () => Promise<T>): () => Promise<T> {
  let got: { at: number; value: T } | undefined;
  return async () => { if (!got || Date.now() - got.at > DAY) got = { at: Date.now(), value: await make() }; return got.value; };
}

/** What people wrote in every Lark chat, by one search. */
export function larkSource(desk: Desk, reader: Reader = larkReader(desk)): Source {
  const written = daily(async () => new Set((await reader.chats(Date.now() - 30 * DAY)).map((c) => c.chat)));
  const friends = new Set<string>();
  return { name: "lark", every: 10 * 60_000, async read(since, signal) {
    const me = desk.plan()?.owner as string | undefined, rows: (LarkMessage & { chat_name?: string; chat_type?: string })[] = [];
    if (!me) return [];
    for (let page = 0, token = ""; page < PAGES; page++) {
      if (signal.aborted) return null;
      const r = await desk.api.get("im", "+messages-search", "--start", new Date(since).toISOString().slice(0, 19) + "Z", "--sender-type", "user", "--page-size", "50", "--no-reactions", ...(token ? ["--page-token", token] : []));
      if (!Array.isArray(r.messages)) return null;
      rows.push(...r.messages);
      token = r.has_more && r.page_token ? r.page_token : "";
      if (!token) break;
    }
    const chats = await written(), self = desk.get("self");
    const known = new Set([...metIn(desk.db).filter((m) => m.direct).map((m) => m.who), ...persons(desk.db).flatMap((p) => p.accounts.map((a) => a.key))]);
    const good = rows.filter((m) => m.chat_id !== self && !m.deleted && (m.msg_type === "text" || m.msg_type === "post") && m.content?.trim() && m.sender?.id && messageTime(m) !== null);
    // Somebody the user answers in private is known in a group too.
    for (const m of good) if (m.chat_type === "p2p" && m.sender!.id !== me && chats.has(m.chat_id!)) friends.add(m.sender!.id!);
    return good.map((m): Said => {
      const mine = m.sender!.id === me, id = m.sender!.id!, direct = m.chat_type === "p2p";
      return { source: "lark", chat: m.chat_id!, id: String(m.message_id), at: messageTime(m)!, who: m.sender!.name ?? "", ...(mine || !/^ou_\w+$/.test(id) ? {} : { by: id }), where: m.chat_name || (direct && !mine ? m.sender!.name ?? "" : ""), text: m.content!, mine, direct,
        known: friends.has(id) || known.has(id), ...(mine && reader.agent(m) ? { aside: true as const } : {}) };
    });
  } };
}

export function deskSource(main: Desk, desk: Desk, env: NodeJS.ProcessEnv = process.env): Source {
  /** Chats that could not be read, and from when they are read the next time. */
  const behind = new Map<string, number>();
  return { name: desk.app, every: 10 * 60_000, async read(since, signal) {
    const chats = covered(main, desk);
    if (chats.length === 0) return [];
    if (!desk.api.owner) desk.ready();
    const me = desk.api.owner, out: Said[] = [], lately = await desk.api.lately?.(Math.min(since, ...behind.values()));
    const known = new Set([...metIn(main.db).filter((m) => m.direct).map((m) => m.who), ...persons(main.db).flatMap((p) => p.accounts.map((a) => a.key))]);
    const folk = persons(main.db);
    let read = 0, failed = 0;
    // Those left over come first: where an app rations, the first chat would take the one page every time.
    for (const t of chats.toSorted((a, b) => Number(behind.has(b.chat)) - Number(behind.has(a.chat)))) {
      if (signal.aborted) return null;
      if (lately && !lately.has(t.chat)) continue;
      const late = behind.has(t.chat), from = Math.max(Math.min(since, behind.get(t.chat) ?? since), Date.now() - 3 * DAY);
      let rows: LarkMessage[];
      try { rows = desk.api.past ? await desk.api.past(t.chat, 100) : (await desk.api.read({ ...t, since: from })).messages; } catch (e) {
        if (e instanceof AppTrouble && e.login) throw e;
        behind.set(t.chat, from); failed++; continue; // one chat does not hold up the others
      }
      if (desk.api.owner !== me) return null; // another account
      behind.delete(t.chat); read++;
      for (const m of rows) {
        const at = messageTime(m), id = m.sender?.id, mine = id === me, direct = t.scope === "person";
        if (at === null || at < from || !id || m.deleted || !readable(m) || !m.content?.trim() || !["user", undefined].includes(m.sender?.sender_type)) continue;
        // A leave is noted for those the user works with, under their Lark account if they have one.
        const key = keyOf(desk.app, direct ? t.peer ?? id : id), by = personOf(folk, key)?.accounts.find((a) => appOf(a.key) === "lark")?.key ?? key;
        // Whoever is covered in private is somebody the user picked, or has written to.
        out.push({ source: desk.app, chat: t.chat, id: String(m.message_id), at, who: mine ? "" : direct ? t.name : m.sender?.name ?? "", where: t.name, text: m.content, mine, direct, ...(mine ? {} : { from: key }), known: !mine && (direct || known.has(key)), ...(!mine && circleOf(main, by) === "work" ? { by } : {}),
          ...(late ? { late: true as const } : {}), ...(mine && (desk.fromHere(t.chat, m) || wroteHere(env, desk.app, m.content)) ? { aside: true as const } : {}) });
      }
    }
    return read === 0 && failed > 0 ? null : out;
  } };
}

/** New mails. Codes, passwords and what is sent to many are left out here already. */
export function mailSource(desk: Pick<Desk, "db">, mail: () => CliRun | null = () => { const bin = mailCliPath(process.env); return bin === null ? null : cliRunner(bin, process.env, 90_000, refuseMail); }): Source {
  const written = new Map<string, () => Promise<Set<string>>>();
  return { name: "mail", every: 30 * 60_000, async read(since, signal, boxes) {
    const run = mail();
    if (run === null) return null;
    const all = await accounts(run);
    if (!all.ok) return null;
    const own = new Set(all.value.map((a) => a.email.toLowerCase())), out: Said[] = [];
    const people = new Set(persons(desk.db).flatMap((p) => p.accounts.map((a) => a.key)));
    let read = 0;
    for (const box of all.value.filter((a) => boxes.includes(a.id))) {
      if (signal.aborted) return null;
      const list = await inboxSince(run, box.id, since);
      if (!list.ok) continue;
      read++;
      const rows = list.value.rows.filter((r) => Date.parse(text(r.date).replace(" ", "T")) > since && !own.has(addressOf(r.from)));
      if (rows.length === 0) continue;
      const shown = await showAll(run, rows.map((r) => text(r.gid)));
      if (!shown.ok) return null;
      if (!written.has(box.id)) written.set(box.id, daily(() => writtenTo(run, box.id)));
      const known = await written.get(box.id)!();
      for (const row of rows) {
        const m = shown.value.mails.get(text(row.gid)), address = addressOf(row.from);
        if (!m || bulk(address, m)) continue;
        const said = text(m.subject ?? row.subject) + "\n" + text(m.body).replace(/^\s*>.*$/gm, ""); // not what an earlier mail said
        if (withholds(said)) continue;
        out.push({ source: "mail", chat: address, id: text(row.gid), at: Date.parse(text(row.date).replace(" ", "T")), who: nameOf(m.from) || address, where: nameOf(m.from) || address, text: said, mine: false, direct: true, from: "mail:" + address, known: known.has(address) || people.has("mail:" + address) });
      }
    }
    return read === 0 && boxes.length > 0 ? null : out;
  } };
}
/** Whom people pass something on from, found in the same questions. Lark's chats are read for it with the people there (lark/know.ts). */
export const hearsay = (main: Desk): Along => ({
  form: HEARD_FORM, schema: HEARD_SCHEMA,
  rules: (lines, speak) => { const passed = lines.filter((m) => m.source !== "lark").map(lineOf).filter((l) => mayPass(main, l)); return passed.length === 0 ? "" : heardPart(main, passed, speak); },
  take: (found, at, all) => takeHeard(main, found, (n) => { const m = at(n); return m && m.source !== "lark" ? lineOf(m) : undefined; }, all.map(lineOf)),
});
const askWords: Record<Locale, (via: string, name: string, what: string) => string> = {
  zh: (v, n, t) => "问" + v + "：" + n + "那边「" + t + "」好了没有", en: (v, n, t) => "Ask " + v + " whether " + n + " has done: " + t, ja: (v, n, t) => v + "さんに確認：" + n + "さんの「" + t + "」", es: (v, n, t) => "Preguntar a " + v + " si " + n + " ya hizo: " + t,
};
/** What somebody is to do whom the user knows only through others, and the day has come: one to-do, to ask whoever passed it on. Nobody is asked by itself. */
export function remindHeard(main: Desk, env: NodeJS.ProcessEnv = process.env, now = Date.now()): void {
  if (!active(lookTodos(env, now))) return;
  const due = dueNow(main, now), open = lookTodos(env, now).todos.filter((t) => t.source === "heard" && t.state === "open");
  const over = open.filter((t) => t.place && heardOne(main.db, t.place.account)?.words.find((w) => w.id === t.place!.id)?.over);
  if (due.length + over.length === 0) return;
  changeTodos(env, now, (s) => {
    for (const { heard: h, word: w, via } of due) {
      if (now - w.at > 60 * DAY) continue;
      const t = offer(s, { source: "heard", thread: hash("heard:" + w.id), from: hash(via.key), ask: hash(w.id), who: via.name, where: w.where, what: askWords[s.on!.locale](via.name, h.name, w.text), kind: "do", due: w.due!, at: now, standing: "known", sure: true, place: { id: w.id, account: h.id } }, now);
      if (t?.held === "wait") delete t.held;
    }
    for (const t of s.todos) if (over.some((o) => o.id === t.id)) saidDone(s, t, now + 1, "");
  });
  for (const d of due) toldDue(main, d);
}

const itIsTime: Record<Locale, string> = { zh: "时间到了", en: "It is time", ja: "時間になりました", es: "Es la hora" };
/** What the user wrote down and wanted to be told of. Away from the Mac it goes where a fault does. */
export async function remindOwn(main: Desk, env: NodeJS.ProcessEnv = process.env, now = Date.now()): Promise<void> {
  for (const p of ringing(env, now)) {
    const at = (p.time as { at: number }).at, d = new Date(at), clock = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
    await tell(main, clock + " " + p.title, { tier: "fault", id: "date:" + p.id + ":" + at, title: itIsTime[localeOf(main.get("locale"))], open: { page: "dates" } }, now);
  }
}

/** Runs beside the Lark receiver, which holds the service lock. */
export async function followDates(main: Desk, d: Deps = { env: process.env, now: Date.now, ask: sorter("dates"), careful: asking(undefined, undefined, false, "dates"), sources: [larkSource(main), ...main.others.map((d) => deskSource(main, d)), mailSource(main)], days: heardDays, mailDays: () => active(lookTodos(process.env, Date.now())), along: hearsay(main) }): Promise<void> {
  const over = new AbortController(), book = calendarDeps(main);
  // Beside it, as a question to the AI may take minutes.
  void (async () => { while (!main.stopping) { await heardLeaves(main).catch(() => {}); try { await calendarRound(book, () => main.stopping); } catch { /* the next look */ } await Bun.sleep(20_000); } })();
  // By itself: a look can take minutes, and a reminder is for a minute.
  void (async () => { while (!main.stopping) { await remindOwn(main, d.env, d.now()).catch(() => {}); await Bun.sleep(20_000); } })();
  while (!main.stopping) {
    try { await lookRound(d, over.signal); } catch { /* the next look */ }
    try { remindHeard(main, d.env, d.now()); } catch { /* the next look */ }
    await Bun.sleep(20_000);
  }
  over.abort();
}

const clashWords: Record<Locale, { title: (when: string) => string; with: (a: string, b: string, n: number) => string; yours: (a: string, n: number) => string }> = {
  zh: { title: (t) => t + " 两件事撞了", with: (a, b, n) => "「" + a + "」和「" + b + "」重叠 " + n + " 分钟，要你来挪", yours: (a, n) => "「" + a + "」和你日历里的一场会重叠 " + n + " 分钟，要你来挪" },
  en: { title: (t) => "Two things at once, " + t, with: (a, b, n) => "“" + a + "” and “" + b + "” overlap by " + n + " minutes. Moving one is up to you", yours: (a, n) => "“" + a + "” overlaps by " + n + " minutes with a meeting in your calendar. Moving one is up to you" },
  ja: { title: (t) => t + " の予定が重なっています", with: (a, b, n) => "「" + a + "」と「" + b + "」が " + n + " 分重なっています。調整はお任せします", yours: (a, n) => "「" + a + "」がカレンダーの予定と " + n + " 分重なっています。調整はお任せします" },
  es: { title: (t) => "Dos cosas a la vez, " + t, with: (a, b, n) => "«" + a + "» y «" + b + "» coinciden " + n + " minutos. Mover una es cosa tuya", yours: (a, n) => "«" + a + "» coincide " + n + " minutos con una reunión de tu calendario. Mover una es cosa tuya" },
};
const tags: Record<Locale, string> = { zh: "zh-CN", en: "en-US", ja: "ja-JP", es: "es-ES" };
export function calendarDeps(desk: Desk, env: NodeJS.ProcessEnv = process.env, now: () => number = Date.now): CalendarDeps {
  const locale = (): Locale => look(env, now()).on?.locale ?? localeOf(desk.get("locale"));
  return {
    env, now, calendar: () => (desk.app === "lark" && desk.plan()?.owner ? larkCalendar(desk, locale()) : undefined),
    // Who and where, never what was written.
    note: (p) => [...new Set([p.from.who, p.where, new Date(p.from.at).toLocaleDateString(tags[locale()], { month: "short", day: "numeric" })])].filter(Boolean).join(" · "),
    clash: async (p, other) => {
      if (!p.time || !("at" in p.time)) return;
      const w = clashWords[locale()], n = look(env, now()).plans.find((x) => x.id === p.id)?.clash?.minutes ?? 0;
      const when = new Date(p.time.at).toLocaleString(tags[locale()], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
      await tell(desk, other ? w.with(p.title, other.title, n) : w.yours(p.title, n), { tier: "fyi", id: "clash:" + p.id + ":" + p.time.at, title: w.title(when), open: { page: "dates" } });
    },
  };
}

/** What the app says of an entry: how it was when it was written, and what came of it. */
function written(env: NodeJS.ProcessEnv, id: string, words: string, now: number): boolean {
  let x: Record<string, unknown>;
  try { x = JSON.parse(words) as Record<string, unknown>; } catch { return false; }
  if (x.got === "still" || x.got === "moved" || x.got === "touched") return moved(env, id, x.got, now);
  const ref = text(x.ref), at = Date.parse(text(x.at)), day = text(x.day), got = x.got === "hands" || x.got === "removed" ? x.got : ref !== "" ? { ref } : undefined;
  if (!isObject(x) || got === undefined) return false;
  const time: Time | undefined = day !== "" ? { day } : Number.isNaN(at) ? undefined : { at };
  wrote(env, { id, state: x.off === true ? "off" : "on", title: text(x.title), ...(time ? { time } : {}) }, got, now);
  return true;
}
const placeWords: Record<Locale, { mail: string; covered: string; short: string }> = {
  zh: { mail: "邮件", covered: "只看式神接管的聊天", short: "（只看接管的）" }, en: { mail: "Mail", covered: "only chats that Shikigami covers", short: " (covered chats only)" }, ja: { mail: "メール", covered: "式神が担当するチャットだけ", short: "（担当するチャットのみ）" }, es: { mail: "Correo", covered: "solo los chats que cubre Shikigami", short: " (solo los chats que cubre)" },
};
const SHOWN = 8, HOUR = 3_600_000, midnightOf = (day: string): number => new Date(day + "T00:00").getTime();
const told = (t?: Time) => (t === undefined ? {} : "day" in t ? { day: t.day, ...(t.to ? { to: t.to } : {}) } : { at: new Date(t.at).toISOString() });
const shownIn = (s: Dates) => (p: Plan) => ({ id: p.id, title: p.title, where: p.where, ...told(p.time), moved: p.was !== undefined, yours: p.hands === true, waiting: p.due === true && !(p.leave && s.place !== "far"), ...(p.invited && !p.due ? { invited: true } : {}), who: p.from.who, quote: p.from.quote, said: new Date(p.from.at).toISOString() });
/** The app's part of it. Whether the app may press the buttons was checked before. */
export function datesPage(env: NodeJS.ProcessEnv = process.env, mail: () => CliRun | null = () => { const bin = mailCliPath(env); return bin === null ? null : cliRunner(bin, env, 90_000, refuseMail); }, now: () => number = Date.now): DatesPage {
  return {
    view() {
      try {
        const s = look(env, now()), shown = shownIn(s), today = new Date(now()).setHours(0, 0, 0, 0);
        const ends = (p: Plan) => (p.time === undefined ? 0 : "at" in p.time ? p.time.at : new Date((p.time.to ?? p.time.day) + "T23:59").getTime());
        return {
          on: s.on !== undefined, reads: (s.on?.sources ?? []).map((x) => { const app = CHAT_APPS.find((a) => a === x), l = s.on!.locale; return app ? APPS[app][l] + (app === "lark" ? "" : placeWords[l].short) : placeWords[l].mail; }), trouble: s.trouble?.why ?? "",
          asks: [], // for apps up to 0.15.0, which list what the user has to decide
          // Called off by them, until its day is over: the user may see it differently.
          gone: s.plans.filter((p) => p.gone && !p.hands && ends(p) >= today).sort((a, b) => ends(a) - ends(b)).slice(0, SHOWN).map((p) => ({ ...shown(p), who: p.gone!.who, quote: p.gone!.quote, said: new Date(p.gone!.at).toISOString() })),
          // For the app, which writes the calendar: only it can hold the permission across upgrades.
          write: waiting(s, now()).map((p) => ({ ...shown(p), off: p.state === "off", ref: p.ref ?? "", ...(p.put ? { was: { title: p.put.title, ...told(p.put.time) } } : {}) })),
          move: moves(s, now()).map((m) => ({ ...shown(m.plan), ...(m.plan.put!.from ? { who: m.plan.put!.from.who, said: new Date(m.plan.put!.from.at).toISOString() } : {}), step: m.step, ref: m.plan.ref!, was: { title: m.plan.put!.title, ...told(m.plan.put!.time) } })),
          clash: clashes(s, now()).map((c) => ({ ...shown(c.plan), minutes: c.plan.clash!.minutes, other: c.other?.title ?? "" })),
          place: s.place ?? "", reach: s.reach === true, stuck: s.stuck?.why ?? "",
          made: s.plans.filter((p) => p.state === "on" && ends(p) >= today).sort((a, b) => ends(a) - ends(b)).slice(0, SHOWN).map(shown),
        };
      } catch (e) { console.error(e instanceof Error ? e.message : e); return undefined; }
    },
    within(from, to) {
      const s = look(env, now()), has = (t: Time) => ("at" in t ? t.at < to && t.at + HOUR > from : midnightOf(t.day) < to && midnightOf(t.to ?? t.day) + DAY > from);
      return { plans: s.plans.filter((p) => p.state === "on" && p.time !== undefined && has(p.time)).map((p) => ({ ...shownIn(s)(p), ...(p.leave ? { leave: true } : {}) })), ...(s.place === "far" && s.book !== undefined ? { book: s.book } : {}) };
    },
    async act(verb, id, words, locale, apps = []) {
      if (verb === "dt-off") { turnOff(env, now()); return undefined; }
      if (verb === "dt-wrote") return written(env, id, words, now()) ? undefined : "gone";
      if (verb === "dt-place") { if (words !== "far" && words !== "mac") return "gone"; choose(env, words, now()); return undefined; }
      if (verb === "dt-noted") return noted(env, id, now()) ? undefined : "gone";
      if (verb === "dt-new") return keep(env, words, now()) ? undefined : "gone";
      if (verb === "dt-undo") return undo(env, id, now()) ? undefined : "gone";
      if (verb !== "dt-on") return "gone";
      const run = mail(), all = run === null ? null : await accounts(run), boxes = all?.ok ? all.value : [];
      // Asked every time: it says what is read from now on.
      const sources = [...apps, ...(boxes.length > 0 ? ["mail"] : [])];
      if (sources.length === 0) return "gone";
      return { name: "", detail: [...apps.map((a) => APPS[a][locale] + (a === "lark" ? "" : " · " + placeWords[locale].covered)), ...boxes.map((a) => a.email || a.id)].join("\n"), do: async () => { turnOn(env, sources, locale, now(), boxes.map((a) => a.id)); return undefined; } };
    },
  };
}
