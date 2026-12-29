// Who is on leave, and until when (#207). The user says it to any session, in a note to themselves or on the tab; nobody's chat has to be
// covered for it. Until they are back no session writes to them, unless the user says so all the same or they wrote themselves; follow-ups
// wait, and what comes up for them is kept and brought to the user on the day they return. It ends by itself.
import type { Database } from "bun:sqlite";
import type { Locale } from "../../i18n.ts";
import { num, when } from "../../when.ts";
import { ME } from "./card.ts";
import { larkTime, type LarkMessage } from "./chat.ts";
import { clean } from "./duty.ts";
import { absent, comesUp, type Absent } from "./left.ts";
import { person } from "./know.ts";
import { tell } from "./notify.ts";
import type { Desk } from "./oncall.ts";

/** Days are written as 2026-12-29 and mean the day on this Mac. `to` is the last day off. */
export interface Leave { who: string; name: string; from: string; to: string; why?: string; at: number; items: { text: string; at: number; owner?: string }[]; /** Back before that day, and what was kept is not told yet. */ over?: true }
const LATELY = 24 * 3_600_000, MOST = 400, ITEMS = 30, MORNING = 9;

export const dayKey = (at: number): string => { const d = new Date(at); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-"); };
/** A clock time on that day. */
export const atClock = (day: string, hour = 0, minute = 0): number => { const [y, m, d] = day.split("-").map(Number) as [number, number, number]; return new Date(y, m - 1, d, hour, minute).getTime(); };
export const plus = (day: string, n: number): string => { const d = new Date(atClock(day, 12)); d.setDate(d.getDate() + n); return dayKey(d.getTime()); };
/** The first working day after it. */
export function backOn(l: Pick<Leave, "to">): string {
  let d = plus(l.to, 1);
  while ([0, 6].includes(new Date(atClock(d, 12)).getDay())) d = plus(d, 1);
  return d;
}
export const dayText = (day: string, l: Locale): string => new Date(atClock(day, 12)).toLocaleDateString(l, { month: l === "zh" || l === "ja" ? "long" : "short", day: "numeric" });
export const spanText = (x: Pick<Leave, "from" | "to">, l: Locale): string => dayText(x.from, l) + (x.from === x.to ? "" : " – " + dayText(x.to, l));

const all = (db: Database): Leave[] => (db.query("select v from local where k like 'away:%' and v!='null'").all() as { v: string }[]).map((r) => JSON.parse(r.v) as Leave).sort((a, b) => a.to.localeCompare(b.to) || a.name.localeCompare(b.name));
/** Those on leave now or later. */
export const leaves = (db: Database, now = Date.now()): Leave[] => all(db).filter((l) => !l.over && l.to >= dayKey(now));
export const awayAt = (db: Database, at = Date.now()): ReadonlyMap<string, Leave> => new Map(leaves(db, at).filter((l) => l.from <= dayKey(at)).map((l) => [l.who, l]));
/** Those of them whom the text names, by a name that can only mean them. */
export function namedAway(db: Database, text: string, at = Date.now()): Leave[] {
  const there = awayAt(db, at);
  if (there.size === 0) return [];
  const names: Absent[] = absent(db, new Map([...there].map(([who, l]) => [who, { name: l.name, at: 0 }])));
  return names.filter((a) => text.includes(a.who) || comesUp(text, a)).map((a) => there.get(a.who)!);
}

export function setLeave(desk: Desk, who: string, name: string, span: { from: string; to: string }, why = "", now = Date.now()): Leave {
  if (!/^ou_\w+$/.test(who)) throw Error("Only for colleagues in Lark");
  if (span.to < span.from) throw Error("It ends before it begins");
  if (span.to < dayKey(now)) throw Error("That leave is over already");
  if (atClock(span.to) - now > MOST * 86_400_000) throw Error("That is more than a year ahead");
  const old = desk.get<Leave | null>("away:" + who), l: Leave = { who, name, from: span.from, to: span.to, ...(clean(why) ? { why: clean(why).slice(0, 60) } : {}), at: now, items: old?.items ?? [] };
  desk.set("away:" + who, l);
  return l;
}
/** Back, or never away. What was kept is brought to the user at the next look. */
export function endLeave(desk: Desk, who: string): Leave | undefined {
  const l = desk.get<Leave | null>("away:" + who);
  if (!l) return undefined;
  if (l.items.length > 0) desk.set("away:" + who, { ...l, over: true }); else desk.db.run("delete from local where k=?", ["away:" + who]);
  return l;
}
export function keepFor(desk: Desk, who: string, text: string, owner?: string, now = Date.now()): Leave {
  const l = desk.get<Leave | null>("away:" + who), t = text.replace(/\s+/g, " ").trim();
  if (!l || l.over || l.to < dayKey(now)) throw Error("Not on leave: write to them, or note a follow-up");
  if (t === "" || t.length > 300) throw Error("Say in at most 300 characters what is to be taken up with them");
  if (l.items.some((x) => x.text === t)) return l;
  if (l.items.length >= ITEMS) throw Error("There are " + ITEMS + " matters for them already: tell the user");
  const next = { ...l, items: [...l.items, { text: t, at: now, ...(owner ? { owner } : {}) }] };
  desk.set("away:" + who, next);
  return next;
}
/** One look of the service: who is back, and what waited for them. */
export async function leaveRound(desk: Desk, at = Date.now()): Promise<void> {
  for (const l of all(desk.db)) {
    if (!l.over && at < atClock(backOn(l), MORNING)) continue;
    if (l.items.length > 0) {
      if (new Date(at).getHours() < MORNING) continue;
      const w = words[locale(desk)];
      await tell(desk, w.back(l.name) + "\n" + l.items.map((x, i) => (i + 1) + ". " + x.text).join("\n") + "\n" + w.ask, { tier: "fault", title: w.back(l.name), body: l.items.map((x) => x.text).join("; "), who: l.who }, at);
    }
    // Unless it was changed meanwhile.
    if (JSON.stringify(desk.get("away:" + l.who)) === JSON.stringify(l)) desk.db.run("delete from local where k=?", ["away:" + l.who]);
  }
}
const locale = (desk: Desk): Locale => { const l = desk.get<string>("locale"); return l === "zh" || l === "ja" || l === "es" ? l : "en"; };

// ---- what is said about it ----

const words: Record<Locale, { back: (n: string) => string; ask: string; until: (day: string) => string }> = {
  zh: { back: (n) => n + " 休假回来了，这几件事在等 TA：", ask: "要我去问的话，跟任何一个会话说一声。", until: (d) => "休假到 " + d },
  en: { back: (n) => n + " is back from leave. This waited for them:", ask: "Tell any session if it should ask.", until: (d) => "on leave until " + d },
  ja: { back: (n) => n + " さんが休暇から戻りました。待っていた用件：", ask: "確認が必要なら、どのセッションにでも伝えてください。", until: (d) => d + " まで休暇" },
  es: { back: (n) => n + " ha vuelto de vacaciones. Esto le esperaba:", ask: "Si hay que preguntarle, díselo a cualquier sesión.", until: (d) => "de vacaciones hasta el " + d },
};
/** Do they write here themselves, although they are on leave? Then they may be answered. */
export const wroteLately = (messages: readonly LarkMessage[], l: Leave, now = Date.now()): boolean =>
  messages.some((m) => m.sender?.id === l.who && m.deleted !== true && (larkTime(m.create_time) ?? 0) >= Math.max(atClock(l.from), now - LATELY));
export const untilText = (l: Pick<Leave, "to">, lang: Locale): string => words[lang].until(dayText(l.to, lang));

/** Instead of a message to somebody on leave. */
export function leaveText(lang: Locale, list: readonly Leave[]): string {
  const who = list.map((l) => l.name + " (" + untilText(l, lang) + ")").join(", "), keep = list.map((l) => "shikigami lark oncall away '" + l.name.replace(/'/g, "") + "' later '…'").join("\n");
  return {
    zh: "shikigami lark: 没发出去。" + who + "，别打扰 TA。不急的事先记下，TA 回来那天会提醒用户：\n" + keep + "\n急的话，看有没有别人能答（shikigami lark oncall know）。用户明确说现在就要发给 TA，才加 --anyway 再发；不要自己决定。",
    en: "shikigami lark: not sent. " + who + ": leave them alone. Keep what can wait; the user is reminded on the day they are back:\n" + keep + "\nIf it cannot wait, see who else can answer (shikigami lark oncall know). Send with --anyway only if the user said in so many words that it goes to them now; do not decide that yourself.",
    ja: "shikigami lark: 送信していません。" + who + "。休暇中は連絡しないでください。急がない用件は控えておくと、復帰日にユーザーへ知らせます:\n" + keep + "\n急ぎなら、ほかに答えられる人を探してください（shikigami lark oncall know）。--anyway は、今送るようユーザーがはっきり言ったときだけ付けてください。",
    es: "shikigami lark: no enviado. " + who + ": no le molestes. Guarda lo que pueda esperar; el día que vuelva se le recuerda al usuario:\n" + keep + "\nSi no puede esperar, mira quién más puede responder (shikigami lark oncall know). Usa --anyway solo si el usuario dijo claramente que se envíe ahora; no lo decidas tú.",
  }[lang];
}

// ---- reading days ----

const plain = (s: string) => s.normalize("NFKC").toLowerCase().trim().normalize("NFD").replace(/([a-z])\p{M}+/gu, "$1").normalize("NFC");
const HAN = "[零〇一二两三四五六七八九十]", N = "(\\d{1,3}|" + HAN + "{1,3})", WD = "[一二三四五六日天]", JD = "[日月火水木金土]曜日?";
const EN = "(?:sun|mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?)(?:day)?\\b", ES = "(?:domingo|lunes|martes|miercoles|jueves|viernes|sabado)\\b";
const MON = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?", MES = "(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)";
/** Days that when() can read, as whole words at the beginning. */
const NAMED = new RegExp("^(?:今天|明天|后天|大后天|(?:下下|下|这|本)?个?(?:周|星期|礼拜)" + WD + "|today\\b|tomorrow\\b|the day after tomorrow\\b|(?:on |this )?" + EN + "|今日|本日|明日|明後日|(?:(?:再来週|来週|今週)の?)?" + JD +
  "|hoy\\b|pasado manana\\b|manana\\b|(?:el )?" + ES + "|" + MON + " \\d{1,2}(?:st|nd|rd|th)?\\b(?:,? \\d{4}\\b)?|(?:el )?\\d{1,2} de " + MES + "\\b(?: del? \\d{4}\\b)?|" + N + "月" + N + "[日号]?)");
const real = (y: number, m: number, d: number): string | undefined => { const t = new Date(y, m - 1, d, 12); return t.getMonth() === m - 1 && t.getDate() === d ? dayKey(t.getTime()) : undefined; };
/** Without a year: the one closest to today. */
const closest = (m: number, d: number, now: number): string | undefined => { const y = new Date(now).getFullYear(); return [y, y + 1, y - 1].flatMap((x) => real(x, m, d) ?? []).sort((a, b) => Math.abs(atClock(a) - now) - Math.abs(atClock(b) - now))[0]; };
/** The day at the beginning of the text, and what comes after it. */
function day(s: string, now: number): { day: string; rest: string } | undefined {
  const today = atClock(dayKey(now)), got = (m: RegExpExecArray, d: string | undefined) => (d === undefined ? undefined : { day: d, rest: s.slice(m[0].length) });
  let m = /^(\d{4})(?:[-/.]|年)(\d{1,2})(?:[-/.]|月)(\d{1,2})(?!\d)[日号]?/.exec(s);
  if (m) return got(m, real(+m[1]!, +m[2]!, +m[3]!));
  if ((m = /^(\d{1,2})([-/.])(\d{1,2})(?!\d)[日号]?/.exec(s))) {
    const a = +m[1]!, b = +m[3]!;
    if (m[2] === "/" && a <= 12 && b <= 12 && a !== b && !/[\p{Script=Han}\p{Script=Hiragana}]/u.test(s)) return undefined; // the month first, or the day?
    return got(m, a > 12 ? closest(b, a, now) : closest(a, b, now));
  }
  if ((m = new RegExp("^" + N + "月" + N + "[日号]?").exec(s))) return got(m, closest(num(m[1]!), num(m[2]!), now));
  if ((m = new RegExp("^" + N + "[号日](?!間)").exec(s))) { const t = new Date(now), d = num(m[1]!), at = [0, 1].flatMap((i) => { const x = new Date(t.getFullYear(), t.getMonth() + i, 1); return real(x.getFullYear(), x.getMonth() + 1, d) ?? []; }).find((x) => atClock(x) >= today - 7 * 86_400_000); return got(m, at); }
  if ((m = /^(?:昨天|昨日|yesterday\b|ayer\b)/.exec(s))) return got(m, plus(dayKey(now), -1));
  if (!(m = NAMED.exec(s))) return undefined;
  // A date a few weeks back is not the one of next year.
  for (const from of [today, today - 60 * 86_400_000]) try { return got(m, dayKey(when(m[0].replace(/^on /, "") + " 23:59", from).at)); } catch { /* the other */ }
  return undefined;
}
/** One day, and nothing else. */
export const dayOf = (text: string, now = Date.now()): string | undefined => { const d = day(plain(text), now); return d && d.rest.trim() === "" ? d.day : undefined; };

const COUNT: Record<string, number> = { a: 1, an: 1, un: 1, una: 1, one: 1, two: 2, three: 3, four: 4, dos: 2, tres: 3, cuatro: 4 }, C = "(\\d{1,3}|a|an|one|two|three|four|una?|dos|tres|cuatro)";
const count = (s: string) => COUNT[s] ?? num(s);
/** What says that it is a leave. The second kind is said of an hour, too: only with days. */
const LEAVE = /^(?:(?:请|休|放|歇)(?:了|上|个)?(?=\d|[零一二两三四五六七八九十半])|(?:请|休|放)?(?:年|病|事|产|陪产|婚|丧|探亲|育儿|长)?假期?|调休|休息|休(?=到|至)|(?:(?:on|taking|takes|out on|away on) )?(?:(?:a|annual|sick|parental|maternity|paternity) )?(?:leave|vacation|holidays?|pto|time off)\b|お?休み|休暇|有給(?:休暇)?|有休|育休|産休|(?:de )?(?:vacaciones|permiso|baja)\b)/u;
const SOFT = /^(?:不在(?:公司)?|不上班|away\b|off(?: work)?\b|out(?: of (?:the )?office)?\b|不在|libre\b)/u;
const FILL = /^(?:[\s,，、。.!！]+|从|自|开始|起|了|要|会|将|在|的|都|さん|くん|は|が|を|に|の|です|だ|します|する|取ります|取る|中|(?:is|are|will be|goes|for|from|starting|the|on|esta|estara|se va|de|del|desde|por|el|la)(?![a-z]))/u;
/** "12-29 到 1-5 休假", "on leave for a week". open: it does not say until when. `sure`: that it is a leave is known already. */
export function spanOf(text: string, now = Date.now(), sure = false): { from: string; to: string } | "open" | undefined {
  let s = plain(text), leave = sure, soft = false, from: string | undefined, to: string | undefined, days = 0, months = 0, open = false, until = false;
  const eat = (re: RegExp) => { const m = re.exec(s); if (m) s = s.slice(m[0].length); return m; };
  const week = (add: number): boolean => { if (from ?? to) return false; const d = new Date(now), monday = plus(dayKey(now), -((d.getDay() + 6) % 7) + 7 * add); from = add === 0 ? dayKey(now) : monday; to = plus(monday, 6); return true; };
  while (s !== "") {
    let m: RegExpExecArray | null;
    if ((m = eat(new RegExp("^(?:(下)个?|这个?|本)(?:周|星期|礼拜)(?!" + WD + ")|^(next|this) week\\b|^(来|今)週(?!の?" + JD + ")|^(?:la )?(?:(semana que viene|proxima semana)|esta semana)\\b")))) { if (!week(m[1] || m[2] === "next" || m[3] === "来" || m[4] ? 1 : 0)) return undefined; continue; }
    if ((m = eat(new RegExp("^" + N + "(?:天(?!后)|日間)")) ?? eat(new RegExp("^" + C + " (?:days?|dias?)\\b")))) { days += count(m[1]!); continue; }
    if ((m = eat(new RegExp("^" + N + "(?:個|个)?(?:周|星期|礼拜|週)(?!" + WD + ")間?")) ?? eat(new RegExp("^" + C + " (?:weeks?|semanas?)\\b")))) { days += 7 * count(m[1]!); continue; }
    if (eat(/^半个月/)) { days += 15; continue; }
    if ((m = eat(new RegExp("^" + N + "(?:个|か|ヶ|ヵ)月間?")) ?? eat(new RegExp("^" + C + " (?:months?|mes(?:es)?)\\b")))) { months += count(m[1]!); continue; }
    if (eat(/^(?:一直)?(?:到|至|[~～–—-]+)|^(?:until|till|through|to|hasta|al)\b/)) { until = true; continue; }
    const d = day(s, now);
    if (d) {
      s = d.rest;
      if (until || eat(/^まで/)) { if (to !== undefined) return undefined; to = d.day; until = false; } else { if (from !== undefined) return undefined; from = d.day; if (eat(/^\s*(?:开始|起|から)/)) open = true; }
      continue;
    }
    if (eat(LEAVE)) { leave = true; continue; }
    if (eat(SOFT)) { soft = true; continue; }
    if ((m = eat(FILL))) { if (/^(?:开始|from|starting|desde)/.test(m[0])) open = true; continue; }
    return undefined;
  }
  if (until || !(leave || soft)) return undefined;
  const long = days + months > 0;
  if (long && to !== undefined) return undefined;
  if (!long && to === undefined && (from === undefined || open)) return leave ? "open" : undefined;
  const first = from ?? dayKey(now);
  let last = to ?? first;
  if (long) { const t = new Date(atClock(first, 12)); t.setMonth(t.getMonth() + months); t.setDate(t.getDate() + days - 1); last = dayKey(t.getTime()); }
  return last < first || last < dayKey(now) ? undefined : { from: first, to: last };
}
const BACK = /^\s*(?:さんは?|は)?\s*(?:已经|今天|提前|终于)*(?:休假|休完假|放完假)?(?:回来(?:上班)?了|回来了|销假了|复工了|(?:is|['’]s) back(?: from (?:leave|vacation|holidays?))?(?: at work)?|(?:が|は)?戻りました|(?:ya )?ha vuelto|ya (?:volvio|esta de vuelta))\s*$/u;
/** A sentence about somebody's leave, after their name. */
export const leaveSaid = (rest: string, now = Date.now()): { from: string; to: string } | "open" | "back" | undefined => (BACK.test(plain(rest)) ? "back" : spanOf(rest, now));

// ---- the command ----

const usage = "away | away <name> <first day> <last day> ['<why>'] | away <name> '<12-29 to 1-5, a week, …>' ['<why>'] | away <name> off | away <name> later '<what to take up with them when they are back>'";
/** `oncall away …`, for sessions. */
export async function away(desk: Desk, args: string[], running: () => boolean, session?: (explicit?: string) => string, now = Date.now()): Promise<void> {
  if (desk.app !== "lark" || !desk.plan()) throw Error("Leaves are noted for colleagues in Lark, once on-call is set up");
  if (args.length === 0) return console.log(JSON.stringify(leaves(desk.db, now).map((l) => ({ name: l.name, from: l.from, to: l.to, back: backOn(l), ...(l.why ? { why: l.why } : {}), waits: l.items.map((x) => x.text) }))));
  const [name = "", ...rest] = args;
  if (!name.trim() || rest.length === 0 || rest.length > 3) throw Error(usage);
  const [who, shown] = await person(desk, name);
  if (who === ME) throw Error("The user's own leave is not noted here: cover their chats instead");
  if (rest[0] === "off" && rest.length === 1) {
    const l = endLeave(desk, who);
    if (!l) throw Error("No leave is noted for " + shown);
    return console.log(shown + " is not on leave any more. Follow-ups that waited go back to their own time if that is still ahead." + (l.items.length ? " The user is told what was kept for them." : ""));
  }
  if (rest[0] === "later") {
    if (rest.length !== 2) throw Error(usage);
    let owner: string | undefined;
    try { owner = session?.(); } catch { /* the user, in a terminal */ }
    const l = keepFor(desk, who, rest[1]!, owner, now);
    return console.log("Kept for " + shown + " (" + l.items.length + "). The user is reminded on " + backOn(l) + ". Go on without them.");
  }
  const one = rest.length > 1 ? dayOf(rest[0]!, now) : undefined, two = one ? dayOf(rest[1]!, now) : undefined, span = one && two ? { from: one, to: two } : rest.length < 3 ? spanOf(rest[0]!, now, true) : undefined;
  if (span === undefined || span === "open") throw Error((span === "open" ? "Until when? " : "Days not understood. ") + "Do not guess: ask the user. Write days as 2026-12-29. " + usage);
  const l = setLeave(desk, who, shown, span, one && two ? rest[2] : rest[1], now);
  console.log("Noted: " + shown + " is on leave from " + l.from + " to " + l.to + ", back on " + backOn(l) + ". Tell the user these days. Sessions leave them alone until then, follow-ups in between move to " + backOn(l) + "." + (running() ? "" : " On-call is not running: nothing moves and nobody is reminded until it is."));
}
