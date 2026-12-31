// What somebody said about themselves in a chat: their birthday, where they work, and how they want to be written to. It comes
// out of the question that is asked about the chat anyway (impression.ts), or from the user. Birthday and company are for the
// user's eyes on this computer. How to write to somebody is told to sessions like the tone, so an AI can only choose it from a
// list: no sentence out of a chat gets into a session that way.
import type { Database } from "bun:sqlite";
import type { Locale } from "../../i18n.ts";
import { redact } from "../../report.ts";
import { secretive } from "../../secretive.ts";
import { clean, key as plain } from "./duty.ts";
import type { Quoted, Shown } from "./impression.ts";
import { appOf, delicate, hiddenApp, type AppName, type Met } from "./people.ts";

export const OWN = ["birthday", "company", "habit"] as const;
export type OwnWhat = (typeof OWN)[number];
/** text: of a birthday MM-DD, or the words for a day of the lunar calendar; of a habit one of HABITS, or the user's words. */
interface Own { key: string; name: string; what: OwnWhat; text: string; at: number; by: "read" | "said"; sure: boolean; where?: string; group?: true; quote?: Quoted[]; /** Not so, or not wanted: the text is gone, and it is not noted again. */ no?: true }
type Store = { db: Database; set(key: string, value: unknown): void; get<T>(key: string): T | undefined };

const HABITS = ["text", "call", "nocall", "once", "short", "late", "rest", "mail"] as const;
type Habit = (typeof HABITS)[number];
const habits: Record<Locale, Record<Habit, string>> = {
  zh: { text: "打字，别发语音", call: "急事打电话", nocall: "先发消息，别直接打电话", once: "有事直接说，一次说完", short: "消息写短一点", late: "晚上不看消息", rest: "休息日别找", mail: "正式的事发邮件" },
  en: { text: "Write, no voice messages", call: "Call when it is urgent", nocall: "Write first, do not just call", once: "Say it at once, all in one message", short: "Keep messages short", late: "Reads no messages at night", rest: "Not on days off", mail: "Formal matters by mail" },
  ja: { text: "文字で。ボイスメッセージは避ける", call: "急ぎは電話で", nocall: "いきなり電話せず、先にメッセージで", once: "用件は最初から一度にまとめて", short: "メッセージは短めに", late: "夜はメッセージを見ない", rest: "休みの日は連絡しない", mail: "正式な件はメールで" },
  es: { text: "Por escrito, sin audios", call: "Si es urgente, llamar", nocall: "Escribir antes de llamar", once: "Decirlo de una vez, en un solo mensaje", short: "Mensajes cortos", late: "Por la noche no lee mensajes", rest: "No en días libres", mail: "Lo formal, por correo" },
};
const isHabit = (x: string): x is Habit => (HABITS as readonly string[]).includes(x);
const spoken = (text: string, lang: Locale): string => (isHabit(text) ? habits[lang][text] : text);

const LONG: Record<OwnWhat, number> = { birthday: 12, company: 24, habit: 40 }, OLD = 3;
const slot = (k: string, what: OwnWhat, text: string) => "own:" + k + "|" + what + "|" + Bun.hash(plain(text)).toString(36);
const all = (db: Database): { id: string; o: Own }[] => (db.query("select k,v from local where k glob 'own:*' and v!='null'").all() as { k: string; v: string }[]).map((r) => ({ id: r.k, o: JSON.parse(r.v) as Own }));
const of = (db: Database, k: string, what: OwnWhat) => all(db).filter(({ o }) => o.key === k && o.what === what);
/** The user's word, then what is sure, then the newest. */
const best = (a: { o: Own }, b: { o: Own }) => Number(b.o.by === "said") - Number(a.o.by === "said") || Number(b.o.sure) - Number(a.o.sure) || b.o.at - a.o.at;

export const OWN_FORM = (who: boolean): string => '"own":[{' + (who ? '"who":string,' : "") + '"what":"birthday"|"company"|"habit","value":string,"proof":[number],"sure":boolean}]';
export const OWN_PART = 'own: what that person says about themselves in lines of their own, never what others say of them, nothing guessed. ' +
  'birthday: their own, never that of family or friends, if they give the date or say which day it is, as "MM-DD" without the year; a day of the lunar calendar as the words of the line. If "me" wishes them a happy birthday and they thank for it: that day, with sure false. ' +
  'company: only the name of where they work now, copied from the line in which they say so; not a client, a former one, or one that is only talked about. ' +
  'habit: how they want to be written to or reached, only as a lasting wish that they state themselves, not for one occasion, and only one of "text" (write, no voice messages), "call" (call when it is urgent), "nocall" (write before calling), "once" (say it at once, all in one message), "short" (short messages), "late" (reads nothing at night), "rest" (not on days off), "mail" (formal matters by mail). proof: the lines that say it. ';

const BIRTH = /生日|誕生日|\bbirthday\b|cumplea/iu, WISH = /生日快乐|生日快樂|誕生日おめでとう|happy birthday|feliz cumplea/iu;
const SOMEBODY = /[他她]|妈|媽|爸|母|父|老公|老婆|丈夫|妻|儿子|兒子|女儿|女兒|孩子|娃|宝宝|哥|姐|弟|妹|爷|奶|外公|外婆|姥|叔|阿姨|同事|朋友|同学|同學|老师|老板|男友|女友|对象|息子|娘|彼|\b(?:his|her|their|mom|mum|dad|mother|father|wife|husband|son|daughter|kid|brother|sister|friend|boss|colleague)\b|\b(?:su|madre|padre|hij[oa]|herman[oa]|amig[oa]|espos[oa]|novi[oa])\b/iu;
const FORMER = /以前|之前|前公司|离职|離職|辞职|辭職|跳槽|前職|元の会社|\b(?:used to|former|formerly|left|quit)\b|\b(?:antes|trabajaba|dejé)\b/iu;
const GENERAL = /^(?:我们|咱们|这|那|本|一家|新|现在的|a|the|my|our|una|la|mi)?\s*(?:公司|单位|厂|店|学校|会社|company|office|work|empresa|trabajo)$/iu;
const LUNAR = /^(?:农历|農曆|阴历|陰曆|旧历|旧暦)?((?:正|[一二三四五六七八九十]|十[一二]|冬|腊|臘)月(?:初[一二三四五六七八九十]|十[一二三四五六七八九]?|廿[一二三四五六七八九]?|二十[一二三四五六七八九]?|三十))$/u;
const day = (ms: number): string => { const d = new Date(ms); return String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const real = (m: number, d: number): string | undefined => (m >= 1 && m <= 12 && d >= 1 && d <= [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]! ? String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0") : undefined);
const HAN = "零一二三四五六七八九";
/** "二十八" as 28. */
const digits = (t: string): string => t.replace(/([二三]?)十([一二三四五六七八九]?)|[一二三四五六七八九]/gu, (all, tens: string | undefined, ones: string | undefined) => (all.includes("十") ? String((tens ? HAN.indexOf(tens) : 1) * 10 + (ones ? HAN.indexOf(ones) : 0)) : String(HAN.indexOf(all))));
const MONTHS = ["jan|ene", "feb", "mar", "apr|abr", "may", "jun", "jul", "aug|ago", "sep", "oct", "nov", "dec|dic"].map((m) => RegExp("^(?:" + m + ")", "i"));
/** The day in a text, the year left out. Three numbers in a row are read with the year first. */
function dayIn(text: string): string | undefined {
  const t = digits(text), cn = /(\d{1,2})\s*月\s*(\d{1,2})/.exec(t), iso = /(?<!\d)(?:(?:19|20)\d\d\s*[-/.年]\s*)?(\d{1,2})\s*[-/.]\s*(\d{1,2})(?![\d.])/.exec(t);
  if (cn) return real(+cn[1]!, +cn[2]!);
  if (iso) return real(+iso[1]!, +iso[2]!);
  const w = /\b(\p{L}{3,10})\.?\s+(\d{1,2})(?!\d)/u.exec(t), v = /(?<!\d)(\d{1,2})(?:st|nd|rd|th|\.)?\s+(?:of\s+|de\s+)?(\p{L}{3,10})/u.exec(t);
  for (const [name, n] of [[w?.[1], w?.[2]], [v?.[2], v?.[1]]]) { const m = name === undefined ? -1 : MONTHS.findIndex((x) => x.test(name)); if (m >= 0) return real(m + 1, Number(n)); }
  return undefined;
}
const lunar = (text: string): string | undefined => { const m = LUNAR.exec(text.replace(/\s/g, "")); return m && (/^[农農阴陰旧]/u.test(text.trim()) || /^[正冬腊臘]|初|廿/u.test(m[1]!)) ? "农历" + m[1] : undefined; };
/** The clauses that speak of a birthday, and not of somebody else's. */
const theirBirth = (text: string): boolean => { const c = text.split(/[，,。.;；！!？?\n]/u).filter((x) => BIRTH.test(x)); return c.length > 0 && c.every((x) => !SOMEBODY.test(x) && !WISH.test(x)); };
const AHEAD: [RegExp, number][] = [[/后天|後天|明後日|day after tomorrow|pasado mañana/iu, 2], [/明天|明儿|明日|\btomorrow\b|\bmañana\b/iu, 1], [/今天|今儿|今日|\btoday\b|\bhoy\b/iu, 0]];

/** Whether the lines bear out the birthday the AI names, and how plainly. Undefined: they do not. */
function born(value: string, proof: readonly Shown[]): { text: string; sure: boolean } | undefined {
  const own = proof.filter((l) => !l.mine), told = own.filter((l) => theirBirth(l.text)), moon = lunar(value);
  if (moon) return own.some((l) => l.text.replace(/\s/g, "").includes(moon.slice(2))) && proof.some((l) => BIRTH.test(l.text) && !SOMEBODY.test(l.text)) ? { text: moon, sure: told.length > 0 } : undefined;
  const text = /^\d{2}-\d{2}$/.test(value) ? real(+value.slice(0, 2), +value.slice(3)) : undefined;
  if (text === undefined) return undefined;
  if (told.some((l) => dayIn(l.text) === text || says(l, text))) return { text, sure: true };
  // Asked for it, or wished well: the answer alone does not say "birthday".
  const asked = proof.some((l) => l.mine && BIRTH.test(l.text) && !WISH.test(l.text) && !SOMEBODY.test(l.text));
  if (asked && own.some((l) => dayIn(l.text) === text && !SOMEBODY.test(l.text))) return { text, sure: true };
  return own.length > 0 && proof.some((l) => l.mine && WISH.test(l.text) && day(l.at) === text) ? { text, sure: false } : undefined;
}
/** "Tomorrow is my birthday", by the day it was written. */
const says = (l: Shown, text: string): boolean => { const n = AHEAD.find(([re]) => re.test(l.text))?.[1], d = new Date(l.at); return n !== undefined && day(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12).getTime()) === text; };

/** What the answer has about one person. lines: as they were shown, the first is 1. */
export function takeOwn(desk: Store, p: { key: string; name: string }, found: unknown, lines: readonly Shown[], chat: { name: string; group?: true }): number {
  if (hiddenApp(desk, appOf(p.key)) || desk.get<Met | null>("met:" + p.key)?.no) return 0;
  let n = 0;
  for (const x of (Array.isArray(found) ? found : []).slice(0, 8) as { what?: unknown; value?: unknown; proof?: unknown; sure?: unknown }[]) {
    const what = OWN.find((w) => w === x?.what), value = typeof x?.value === "string" ? clean(x.value) : "";
    const proof = [...new Set(Array.isArray(x?.proof) ? x.proof : [])].flatMap((i) => { const l = typeof i === "number" ? lines[i - 1] : undefined; return l && !l.agent && (l.mine || l.by === p.key) ? [l] : []; }).sort((a, b) => a.at - b.at).slice(0, 6), own = proof.filter((l) => !l.mine);
    if (what === undefined || value === "" || own.length === 0) continue;
    let text: string, sure = x.sure !== false;
    if (what === "birthday") {
      const b = born(value, proof);
      if (!b) continue;
      text = b.text; sure &&= b.sure;
    } else if (what === "company") {
      // Who is in Lark is a colleague, or has a card there.
      if (appOf(p.key) === "lark" || [...value].length > LONG.company || GENERAL.test(value) || delicate(value) || secretive(value) || redact(value).text !== value || !own.some((l) => plain(l.text).includes(plain(value)) && !FORMER.test(l.text))) continue;
      text = value;
    } else {
      // A session acts on it: not on a guess.
      if (!isHabit(value) || !sure) continue;
      text = value;
    }
    const at = Math.max(...own.map((l) => l.at)), id = slot(p.key, what, text), old = desk.get<Own | null>(id), others = of(desk.db, p.key, what).filter((y) => y.id !== id && !y.o.no);
    // What the user wrote stays, and what they took away too.
    if (old?.no || old?.by === "said" || (what !== "habit" && others.some((y) => y.o.by === "said"))) continue;
    if (what === "birthday" && others.some((y) => y.o.sure && (!sure || y.o.at > at))) continue;
    if (old && old.at >= at && (old.sure || !sure)) continue;
    const quote = proof.flatMap((l) => { const t = l.text.replace(/(?:19|20)\d\d\s*[-/.年]\s*/gu, "").replace(/\s+/g, " ").trim(), s = [...t].length > 60 ? [...t].slice(0, 59).join("") + "…" : t; return s === "" || delicate(t) || secretive(t) ? [] : [{ mine: l.mine, text: s }]; }).slice(0, 3);
    desk.set(id, { key: p.key, name: p.name, what, text, at, by: "read", sure: sure || old?.sure === true, where: chat.name, ...(chat.group ? { group: true as const } : {}), quote } satisfies Own);
    // One birthday; earlier companies stay with their dates.
    for (const y of what === "birthday" ? others : what === "company" ? others.sort(best).slice(OLD) : []) desk.db.run("delete from local where k=?", [y.id]);
    n++;
  }
  return n;
}

function fits(what: OwnWhat, value: string): string {
  const text = clean(value);
  if (what === "birthday") { const t = lunar(text) ?? dayIn(text); if (t === undefined) throw Error("Which day? Such as 3-2"); return t; }
  if (text === "" || [...text].length > LONG[what]) throw Error("At most " + LONG[what] + " characters");
  if (delicate(text) || secretive(text) || redact(text).text !== text) throw Error("Health, money, papers and addresses are not noted");
  return what === "habit" ? HABITS.find((h) => Object.values(habits).some((w) => plain(w[h]) === plain(text))) ?? text : text;
}
/** The user's own words. */
export function addOwn(desk: Store, k: string, name: string, what: OwnWhat, value: string, now = Date.now()): void {
  const text = fits(what, value), id = slot(k, what, text);
  if (what === "birthday") for (const y of of(desk.db, k, what)) if (!y.o.no) desk.db.run("delete from local where k=?", [y.id]);
  desk.set(id, { key: k, name, what, text, at: now, by: "said", sure: true } satisfies Own);
}
/** As it stands it is right, without text it goes and stays away, and anything else takes its place. */
export function setOwn(desk: Store, id: string, value: string, now = Date.now()): void {
  const old = id.startsWith("own:") ? desk.get<Own | null>(id) : undefined;
  if (!old || old.no) throw Error("No such note");
  const text = value.trim() === "" ? "" : fits(old.what, value);
  if (text !== "" && plain(text) === plain(old.text)) return desk.set(id, { ...old, by: "said", sure: true } satisfies Own);
  desk.set(id, { key: old.key, name: old.name, what: old.what, text: "", at: now, by: old.by, sure: false, no: true } satisfies Own);
  if (text !== "") addOwn(desk, old.key, old.name, old.what, text, now);
}

export interface OwnShown { id: string; what: OwnWhat; text: string; sure: boolean; by: "read" | "said"; app: AppName; at: string; where?: string; group?: true; quote?: Quoted[]; /** An earlier company. */ old?: true }
/** For the page, by the accounts of one person. Where a colleague works needs no saying. */
export function ownOf(db: Database, lang: Locale): (keys: readonly string[]) => OwnShown[] {
  const by = Map.groupBy(all(db).filter(({ o }) => !o.no), ({ o }) => o.key);
  return (keys) => OWN.flatMap((what) => {
    const seen = new Set<string>(), list = keys.flatMap((k) => by.get(k) ?? []).filter(({ o }) => o.what === what).sort(best).filter(({ o }) => !seen.has(plain(o.text)) && seen.add(plain(o.text)));
    const shown = what === "birthday" ? list.slice(0, 1) : what === "company" && keys.some((k) => appOf(k) === "lark") ? list.filter(({ o }) => o.by === "said") : list;
    return shown.map(({ id, o }, i) => ({ id, what, text: what === "habit" ? spoken(o.text, lang) : o.text, sure: o.sure, by: o.by, app: appOf(o.key), at: new Date(o.at).toISOString(), ...(o.where ? { where: o.where } : {}), ...(o.group ? { group: true as const } : {}), ...(o.quote?.length ? { quote: o.quote } : {}), ...(what === "company" && i > 0 ? { old: true as const } : {}) }));
  });
}

const wishes = (db: Database, k: string): Own[] => of(db, k, "habit").filter(({ o }) => !o.no).sort(best).slice(0, 5).map(({ o }) => o);
const words: Record<Locale, { said: (n: string, t: string) => string; noted: (n: string, t: string) => string; none: (n: string) => string; and: string }> = {
  zh: { said: (n, t) => n + " 说过希望怎么联系：" + t, noted: (n, t) => "用户记的，怎么联系 " + n + "：" + t, none: (n) => "之前说的 " + n + " 希望怎么联系，已经不算了", and: "；" },
  en: { said: (n, t) => n + " said how to reach them: " + t, noted: (n, t) => "Noted by the user, how to reach " + n + ": " + t, none: (n) => "What was said on how to reach " + n + " no longer holds", and: "; " },
  ja: { said: (n, t) => n + "さんが伝えた連絡の希望：" + t, noted: (n, t) => "ユーザーの記録、" + n + "さんへの連絡方法：" + t, none: (n) => "以前伝えた " + n + "さんへの連絡方法は無効になりました", and: "、" },
  es: { said: (n, t) => n + " dijo cómo prefiere que le escriban: " + t, noted: (n, t) => "Anotado por el usuario, cómo contactar con " + n + ": " + t, none: (n) => "Lo dicho sobre cómo contactar con " + n + " ya no vale", and: "; " },
};
/** For a session, as the tone is: only what it was not told yet, with the day it was said. */
export function wishLines(db: Database, k: string, told: readonly string[], lang: Locale): { lines: string[]; tells: string[] } {
  const list = wishes(db, k), w = words[lang], start = "wish:" + k + ":", tell = start + Bun.hash(list.map((o) => o.text).sort().join("|")).toString(36), last = told.filter((x) => x.startsWith(start)).at(-1), called = clean(of(db, k, "habit").at(-1)?.o.name ?? "").slice(0, 30) || k;
  if (last === tell || (last === undefined && list.length === 0)) return { lines: [], tells: [] };
  const read = list.filter((o) => o.quote !== undefined || o.by === "read").map((o) => spoken(o.text, lang) + " (" + new Date(o.at).toISOString().slice(0, 10) + ")"), own = list.filter((o) => o.quote === undefined && o.by === "said").map((o) => spoken(o.text, lang));
  return { lines: list.length === 0 ? [w.none(called)] : [...(read.length ? [w.said(called, read.join(w.and))] : []), ...(own.length ? [w.noted(called, own.join(w.and))] : [])], tells: [tell] };
}
/** For a draft to them. */
export function wishPrompt(db: Database, keys: readonly string[]): string {
  const list = [...new Set(keys.flatMap((k) => wishes(db, k)).map((o) => spoken(o.text, "en")))];
  return list.length === 0 ? "" : "How they want to be written to: " + JSON.stringify(list) + ". Follow it where it bears on this reply, and do not mention it. ";
}
