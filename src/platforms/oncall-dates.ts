// Where dates are looked for (dates.ts), beside on-call: Lark and the mailboxes that the user said yes to. Read only.
import { asking } from "../confined.ts";
import { messageTime } from "../wake.ts";
import { agree, decline, look, lookRound, turnOff, turnOn, undo, waiting, wrote, type Deps, type Plan, type Said, type Source, type Time } from "../dates.ts";
import type { LarkMessage } from "./lark/chat.ts";
import { larkReader, type Reader } from "./lark/know.ts";
import type { Desk } from "./lark/oncall.ts";
import type { DatesPage } from "./lark/oncall-app.ts";
import { metIn, persons } from "./lark/people.ts";
import { accounts, isObject, mailCliPath, mailJson, refuseMail, sentPath, day, inboxSince, showAll, type Json } from "./mail/chat.ts";
import { addressOf, bulk, nameOf, withholds } from "./mail/round.ts";
import { cliRunner } from "./run.ts";
import type { CliRun } from "./types.ts";

const DAY = 86_400_000, PAGES = 20, SENT = 100;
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
      return { source: "lark", chat: m.chat_id!, id: String(m.message_id), at: messageTime(m)!, who: m.sender!.name ?? "", where: m.chat_name || (direct && !mine ? m.sender!.name ?? "" : ""), text: m.content!, mine, direct,
        known: friends.has(id) || known.has(id), ...(mine && reader.agent(m) ? { aside: true as const } : {}) };
    });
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
        out.push({ source: "mail", chat: address, id: text(row.gid), at: Date.parse(text(row.date).replace(" ", "T")), who: nameOf(m.from) || address, where: nameOf(m.from) || address, text: said, mine: false, direct: true, known: known.has(address) || people.has("mail:" + address) });
      }
    }
    return read === 0 && boxes.length > 0 ? null : out;
  } };
}
/** The addresses that the user has sent a mail to in the last months. Only the headers are looked at. */
async function writtenTo(run: CliRun, account: string): Promise<Set<string>> {
  const out = new Set<string>(), folder = await sentPath(run, account);
  if (folder === null) return out;
  const r = mailJson(await run(["email", "search", "--account-id", account, "--folder", folder, "--since", day(Date.now() - 90 * DAY), "--limit", String(SENT), "--timeout", "30", "--json"]));
  if (!r.ok || !Array.isArray(r.value.emails)) return out;
  const shown = await showAll(run, r.value.emails.filter(isObject).map((x) => text(x.gid)).filter(Boolean), 1);
  const list = (v: unknown): string => (Array.isArray(v) ? v.map((x) => (isObject(x) ? text(x.address) : text(x))).join(",") : text(v));
  if (shown.ok) for (const m of shown.value.mails.values() as Iterable<Json>) for (const a of (list(m.to) + "," + list(m.cc)).match(/[^\s<>,;"]+@[^\s<>,;"]+/g) ?? []) out.add(a.toLowerCase());
  return out;
}

/** Runs beside the Lark receiver, which holds the service lock. */
export async function followDates(main: Desk, d: Deps = { env: process.env, now: Date.now, ask: asking(), sources: [larkSource(main), mailSource(main)] }): Promise<void> {
  const over = new AbortController();
  while (!main.stopping) {
    try { await lookRound(d, over.signal); } catch { /* the next look */ }
    await Bun.sleep(20_000);
  }
  over.abort();
}

/** What the app says of an entry: how it was when it was written, and what came of it. */
function written(env: NodeJS.ProcessEnv, id: string, words: string, now: number): boolean {
  let x: Record<string, unknown>;
  try { x = JSON.parse(words) as Record<string, unknown>; } catch { return false; }
  const ref = text(x.ref), at = Date.parse(text(x.at)), day = text(x.day), got = x.got === "hands" || x.got === "removed" ? x.got : ref !== "" ? { ref } : undefined;
  if (!isObject(x) || got === undefined) return false;
  const time: Time | undefined = day !== "" ? { day } : Number.isNaN(at) ? undefined : { at };
  wrote(env, { id, state: x.off === true ? "off" : "on", title: text(x.title), ...(time ? { time } : {}) }, got, now);
  return true;
}
const SHOWN = 8;
const told = (t?: Time) => (t === undefined ? {} : "day" in t ? { day: t.day } : { at: new Date(t.at).toISOString() });
const shown = (p: Plan) => ({ id: p.id, title: p.title, where: p.where, ...told(p.time), moved: p.was !== undefined, yours: p.hands === true, waiting: p.due === true, who: p.from.who, quote: p.from.quote, said: new Date(p.from.at).toISOString() });
/** The app's part of it. Whether the app may press the buttons was checked before. */
export function datesPage(env: NodeJS.ProcessEnv = process.env, mail: () => CliRun | null = () => { const bin = mailCliPath(env); return bin === null ? null : cliRunner(bin, env, 90_000, refuseMail); }, now: () => number = Date.now): DatesPage {
  return {
    view() {
      try {
        const s = look(env, now()), today = new Date(now()).setHours(0, 0, 0, 0);
        const ends = (p: Plan) => (p.time === undefined ? 0 : "at" in p.time ? p.time.at : new Date(p.time.day + "T23:59").getTime());
        return {
          on: s.on !== undefined, trouble: s.trouble?.why ?? "",
          asks: s.plans.filter((p) => p.ask).map((p) => ({ ...shown(p), why: p.ask!.why, tried: p.ask!.tried === true, who: p.ask!.from.who, quote: p.ask!.from.quote, said: new Date(p.ask!.from.at).toISOString(), old: p.state === "on" ? told(p.time) : {}, at: undefined, day: undefined, ...told(p.ask!.why === "cancelled" ? undefined : p.ask!.time) })),
          // For the app, which writes the calendar: only it can hold the permission across upgrades.
          write: waiting(s, now()).map((p) => ({ ...shown(p), off: p.state === "off", ref: p.ref ?? "", ...(p.put ? { was: { title: p.put.title, ...told(p.put.time) } } : {}) })),
          made: s.plans.filter((p) => p.state === "on" && !p.ask && ends(p) >= today).sort((a, b) => ends(a) - ends(b)).slice(0, SHOWN).map(shown),
        };
      } catch (e) { console.error(e instanceof Error ? e.message : e); return undefined; }
    },
    async act(verb, id, words, locale) {
      if (verb === "dt-off") { turnOff(env, now()); return undefined; }
      if (verb === "dt-wrote") return written(env, id, words, now()) ? undefined : "gone";
      if (verb === "dt-no") return decline(env, id, now()) ? undefined : "gone";
      if (verb === "dt-undo") return undo(env, id, now()) ? undefined : "gone";
      // A time that is not understood is said beside the question.
      if (verb === "dt-yes") return agree(env, id, words, now()) === "gone" ? "gone" : undefined;
      if (verb !== "dt-on") return "gone";
      const run = mail(), all = run === null ? null : await accounts(run), boxes = all?.ok ? all.value : [];
      // Asked every time: it says what is read from now on.
      return { name: "", detail: ["Lark", ...boxes.map((a) => a.email || a.id)].join("\n"), do: async () => { turnOn(env, boxes.length > 0 ? ["lark", "mail"] : ["lark"], locale, now(), boxes.map((a) => a.id)); return undefined; } };
    },
  };
}
