// One sentence that the user writes about something to come: "明天下午三点和小满过方案". No model is asked. The words for the time are found
// by reading every stretch of it with when.ts, and what is left is the title. Nothing is kept before the user has seen it and said so.
import { randomUUID } from "node:crypto";
import { change, dayOf, look, over, same, type Plan, type Time } from "./dates.ts";
import { Unclear, when } from "./when.ts";

const MINUTE = 60_000, HOUR = 60 * MINUTE, HALF = 12 * HOUR;
/** Characters of a sentence, of a title, and of the longest words for a time. */
const MOST = 200, TITLE = 60, WORDS = 32;
/** time: none that can be worked out. again: it repeats. night: so many hours from now is at night. title: nothing but a time. */
export type Doubt = "time" | "past" | "again" | "far" | "day" | "night" | "title";
export interface Draft {
  title: string; at?: string; day?: string;
  /** The same clock twelve hours away, where the user did not say which half of the day. */
  other?: string;
  doubt?: Doubt; remind?: true;
}

const REMIND = /(?:请|麻烦)?(?:到时候?|记得)?(?:提醒一?下?我|叫我)|(?:please )?\bremind me\b(?: to\b| about\b| that\b)?|(?:と|を|って)?(?:リマインド|知らせて|教えて)(?:して)?(?:ください)?|\b(?:recu[eé]rdame|av[ií]same)\b(?: que\b| de\b)?/iu;
/** Which half is meant when a bare hour can be either: nobody meets at three in the morning. */
const LATE_FROM = 1, LATE_TO = 7;
type Read = { time: Time; bare: boolean; other?: number } | { doubt: Exclude<Doubt, "title" | "time"> };

/** What these words name, or undefined where they are no words for a time. */
function read(words: string, now: number): Read | undefined {
  const at = (s: string): ReturnType<typeof when> | string => { try { return when(s, now); } catch (e) { if (e instanceof Unclear) return e.why; throw e; } };
  let got: ReturnType<typeof at> = at(words), other: number | undefined;
  if (got === "none") {
    const day = at(words + " 23:59");
    if (typeof day === "string") return day === "past" || day === "far" || day === "day" ? { doubt: day } : undefined;
    return day.repeat ? { doubt: "again" } : day.bare ? undefined : { time: { day: dayOf(day.at) }, bare: false };
  }
  if (got === "words") return undefined;
  if (typeof got !== "string" && got.repeat) return { doubt: "again" };
  if (got === "half" || (typeof got !== "string" && got.exact && !/(?<!\d)0\d/.test(words))) {
    // The words themselves say nothing of it if they can be read with either.
    const halves = ["上午 ", "下午 ", "晚上 "].map((p) => at(p + words)).flatMap((x) => (typeof x === "string" ? [] : [x]));
    if (got === "half") {
      const late = halves.find((x) => { const h = new Date(x.at).getHours() - 12; return h >= LATE_FROM && h <= LATE_TO; });
      if (!late && !halves[0]) return ["上午 ", "下午 ", "晚上 "].some((p) => at(p + words) === "past") ? { doubt: "past" } : undefined;
      got = late ?? halves[0]!;
    }
    if (typeof got !== "string") { const { at: chosen } = got; other = halves.find((x) => Math.abs(x.at - chosen) === HALF)?.at; }
  }
  if (typeof got === "string") return { doubt: got as "past" | "far" | "day" | "night" };
  return { time: { at: got.at }, bare: got.bare === true, ...(other === undefined ? {} : { other }) };
}

/** Whether a stretch may begin or end here: not within a word or a number. */
const edge = (s: string, i: number): boolean => i === 0 || i === s.length || !(/[\p{Script=Latin}\p{M}\d]/u.test(s[i - 1]!) && /[\p{Script=Latin}\p{M}\d]/u.test(s[i]!));
interface Piece { from: number; to: number; words: string; got: Read }
/** The longest stretch that names a time, the first of them. */
function longest(s: string, now: number, fits: (p: Piece) => boolean = () => true): Piece | undefined {
  let best: Piece | undefined;
  for (let from = 0; from < s.length; from++) {
    if (!edge(s, from) || /[\s,，。、]/u.test(s[from]!)) continue;
    for (let to = Math.min(s.length, from + WORDS); to > from + (best ? best.to - best.from : 0); to--) {
      if (!edge(s, to) || /[\s,，。、]/u.test(s[to - 1]!)) continue;
      const words = s.slice(from, to), got = read(words, now), piece = got && { from, to, words, got };
      if (piece && fits(piece)) { best = piece; break; }
    }
  }
  return best;
}

const LINK = "[\\s,，。.、;；:：!！]";
const tidy = (s: string): string => s.replace(/\s+/g, " ").replace(RegExp("^(?:" + LINK + ")+|(?:" + LINK + ")+$", "gu"), "").replace(/^(?:在|于|要|に|の|は|から|to\s|on\s|at\s|que\s)\s*/iu, "").replace(/\s(?:on|at|by|el|a)$/iu, "").trim();

/** `here`: the time that the user pointed at, for a sentence that names no other. */
export function draft(said: string, now: number, here?: number): Draft {
  const text = said.replace(/[\p{Cc}\p{Cf}]+/gu, " ").trim().slice(0, MOST), remind = REMIND.test(text), s = text.replace(REMIND, " ");
  const first = longest(s, now), base = first && "time" in first.got ? first.got : undefined;
  let got = first?.got, cut = first ? [first] : [];
  // The day and the hour may stand apart: "周五和小满吃饭，下午三点".
  if (first && base && ("day" in base.time || base.bare)) {
    const second = longest(s, now, (p) => (p.to <= first.from || p.from >= first.to) && "time" in p.got && ("day" in base.time ? p.got.bare : "day" in p.got.time));
    const both = second && read(("day" in base.time ? [first, second] : [second, first]).map((p) => p.words).join(" "), now);
    if (both) { got = both; cut = [first, second]; }
  }
  // Only an hour, said of a day that was pointed at.
  if (first && here !== undefined && base?.bare && cut.length === 1 && dayOf(here) !== dayOf(now)) got = read(dayOf(here) + " " + first.words, now) ?? got;
  let rest = s;
  for (const p of cut.toSorted((a, b) => b.from - a.from)) rest = rest.slice(0, p.from) + " " + rest.slice(p.to);
  // Between two Chinese or Japanese signs the gap that is left is none.
  const title = tidy(rest.replace(/(?<=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])\s+(?=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])/gu, "")).slice(0, TITLE);
  const out: Draft = { title, ...(remind ? { remind: true as const } : {}) };
  if (!got && here !== undefined) got = here <= now ? { doubt: "past" } : { time: { at: here }, bare: false };
  if (!got) return { ...out, doubt: "time" };
  if ("doubt" in got) return { ...out, doubt: got.doubt };
  const time = "day" in got.time ? { day: got.time.day } : { at: new Date(got.time.at).toISOString(), ...(got.other !== undefined ? { other: new Date(got.other).toISOString() } : {}) };
  return { ...out, ...time, ...(title === "" ? { doubt: "title" as const } : {}) };
}

/** Keeps what the user saw and agreed to. False: it is over by now, or nothing that the app would send. */
export function keep(env: NodeJS.ProcessEnv, words: string, now: number): boolean {
  let x: Record<string, unknown>;
  try { x = JSON.parse(words) as Record<string, unknown>; } catch { return false; }
  if (typeof x !== "object" || x === null) return false;
  const title = typeof x.title === "string" ? x.title.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim().slice(0, TITLE) : "", at = typeof x.at === "string" ? Date.parse(x.at) : NaN;
  const time: Time | undefined = !Number.isNaN(at) ? { at } : typeof x.day === "string" && /^\d{4}-\d\d-\d\d$/.test(x.day) && !Number.isNaN(Date.parse(x.day)) ? { day: x.day } : undefined;
  if (title === "" || !time || over(time, now)) return false;
  const remind = x.remind === true && "at" in time ? { remind: true as const } : {};
  change(env, now, (s) => {
    const had = s.plans.find((p) => p.own && p.state === "on" && p.title === title && same(p.time, time));
    if (had) Object.assign(had, remind);
    else s.plans.push({ id: randomUUID().slice(0, 8), source: "own", chat: "own:", where: "", title, time, from: { who: "", at: now, quote: "" }, state: "on", own: true, due: true, made: now, ...remind } satisfies Plan);
  });
  return true;
}

/** How late one may still be told, as after the Mac slept. */
const LATE = HOUR;
/** What the user is to be reminded of now. Each is handed out once. */
export function ringing(env: NodeJS.ProcessEnv, now: number): Plan[] {
  const due = (p: Plan): boolean => p.remind === true && p.state === "on" && p.time !== undefined && "at" in p.time && p.time.at <= now;
  if (!look(env, now).plans.some(due)) return [];
  return change(env, now, (s) => {
    const all = s.plans.filter(due);
    for (const p of all) p.remind = undefined;
    return all.filter((p) => now - (p.time as { at: number }).at < LATE);
  });
}
