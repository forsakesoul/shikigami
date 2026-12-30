// People the user only hears about: a colleague passes on what somebody says who is in none of the user's chats (docs/heard.md).
// A model only points at lines; what counts is decided here: the name, the numbers and the dates have to stand in the line, and
// whoever wrote that line is the one who passes it on. Nobody is made of one remark. Kept on this computer, beside the people.
// One set of rules for every chat app and for mail.
import { createHash, randomUUID } from "node:crypto";
import type { Database } from "bun:sqlite";
import { clean as tidy, grounded, numbers } from "../daily.ts";
import { dayOf, timeOf, type Said } from "../dates.ts";
import type { Locale } from "../i18n.ts";
import { secretive } from "../secretive.ts";
import { friends } from "./lark/friends.ts";
import { says } from "./lark/names.ts";
import type { Desk } from "./lark/oncall.ts";
import { appNamed, circleOf, HOME, keyOf, personOf, persons, type AppName, type Circle } from "./lark/people.ts";
import { book } from "./lark/pronoun.ts";

const MINUTE = 60_000, DAY = 86_400_000;
/** One remark waits so long for a second; without news somebody is put away after so long. Two messages within APART are one remark. */
const WAIT = 30 * DAY, QUIET = 90 * DAY, APART = 10 * MINUTE;
const WORDS = 20, MOST = 300, AT_ONCE = 6, TEXT = 60, SIDE = 30, NAME = 40;
export const KINDS = ["said", "did", "promised", "wanted"] as const;
export type Kind = (typeof KINDS)[number];
/** Something that was passed on. by: the key of who did. due: the day it is promised for. */
export interface Word { id: string; by: string; at: number; app: AppName; chat: string; where: string; message: string; kind: Kind; text: string; due?: string; /** Kept, or no longer wanted: since when. */ over?: number; /** The user was reminded. */ told?: true }
export interface Via { key: string; name: string }
type Own = "name" | "side" | "does" | "via";
export interface Heard {
  id: string; name: string; circle: Circle; side?: string; does?: string; via: Via[]; first: number; last: number; words: Word[];
  /** Heard of once: shown to nobody. */
  wait?: true;
  /** What the user said themselves, which nothing that is read changes. */
  own?: Own[];
  /** The account it turned out to be. */
  is?: string;
  /** Those that the user put into this one, as they were. */
  parts?: Heard[];
}
type Store = Pick<Desk, "db" | "set" | "get">;
/** A message that may pass something on. */
export interface Line { id: string; at: number; by?: string; byName: string; mine: boolean; aside?: boolean; text: string; app: AppName; chat: string; where: string }

const all = (db: Database): Heard[] => (db.query("select v from local where k glob 'heard:*' and v!='null' order by rowid").all() as { v: string }[]).map((r) => JSON.parse(r.v) as Heard);
const keep = (desk: Store, h: Heard) => desk.set("heard:" + h.id, h);
const drop = (desk: Store, id: string) => desk.db.run("delete from local where k=?", ["heard:" + id]);
const flat = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[\s·.・]+/gu, "");
const hash = (name: string, by: string) => createHash("sha256").update(flat(name) + "\n" + by).digest("hex").slice(0, 24);
/** Those to show, the last mentioned first. */
export const heard = (db: Database, now = Date.now()): Heard[] => all(db).filter((h) => !h.wait && (h.own?.length || now - h.last <= QUIET)).sort((a, b) => b.last - a.last);
export const heardOne = (db: Database, id: string): Heard | undefined => all(db).find((h) => h.id === id && !h.wait);

// ---- where it is looked for

/** Apps in which nobody is to be recognised this way. */
export const quietApps = (desk: Pick<Store, "get">): AppName[] => desk.get<AppName[] | null>("heard-off") ?? [];
export function setQuiet(desk: Store, app: AppName, quiet: boolean): void { desk.set("heard-off", [...quietApps(desk).filter((a) => a !== app), ...(quiet ? [app] : [])]); }
/** Of WeChat only what people pass on whom the user named for learning. */
export function mayPass(desk: Desk, l: Pick<Line, "app" | "by" | "mine" | "aside">): boolean {
  return !l.mine && !l.aside && l.by !== undefined && !quietApps(desk).includes(l.app) && (l.app !== "wechat" || friends(desk).some((f) => f.key === l.by));
}
const PASSED = /说|讲|让|叫|答应|回复|反馈|表示|确认|承诺|告诉|转告|那边|問|找|と(?:の)?こと|って(?:言|い)|だって|言ってい?[またる]|そうです|伝え|頼|依頼|\b(?:said|says|told|tells|asked|asks|promised|confirmed|mentioned|wants?|needs?|will|according to|heard from|dice|dijo|me ha dicho|comenta|pide|pidió|promet\w+|confirm\w+|quiere|según)\b/iu;
/** Does it read as if it passed something on? Only to choose which messages without a date are read along. */
export const passesOn = (text: string): boolean => text.length <= 1200 && PASSED.test(text);

// ---- the question

const RULES = 'heard, at most ' + AT_ONCE + ': somebody who does not write here and whose words or acts a line passes on, or whom the writer goes to for something. Not a product, company, team, bot or public figure, not somebody only named in passing, and not the writer\'s own words. One entry per person and matter. name: copied from the line, without a title. ' +
  'known: "yes" if they plainly are one of the people named here, "unsure" if they could be, or could be two, otherwise "no". side: the company or team they belong to, copied from the lines, or null. does: what they look after there, at most 30 characters, or null. ' +
  'kind: "said", "did", "promised" (they are to deliver something) or "wanted" (somebody wants something of them). text: the matter itself in at most 60 characters, without the name, with numbers and dates exactly as in the line, and never a reason that is private, such as health: only that they are not there. due: the words for the day it is promised for, copied, or null. ' +
  "over: the id under Heard before whose promise the line shows to be kept or dropped, or null. same: the id under Heard before if it is the same person, on the same side or in the same matter, or null; a like name alone is not enough. proof: n of the lines. An empty list is a good answer. ";
export const HEARD_FORM = '"heard":[{"name":string,"known":"yes"|"no"|"unsure","side":string|null,"does":string|null,"kind":"said"|"did"|"promised"|"wanted","text":string,"due":string|null,"over":string|null,"same":string|null,"proof":[number]}]';
export const HEARD_SCHEMA = { type: "array", items: {
  type: "object", additionalProperties: false, required: ["name", "known", "side", "does", "kind", "text", "due", "over", "same", "proof"], properties: {
    name: { type: "string" }, known: { type: "string", enum: ["yes", "no", "unsure"] }, side: { type: ["string", "null"] }, does: { type: ["string", "null"] }, kind: { type: "string", enum: KINDS }, text: { type: "string" }, due: { type: ["string", "null"] }, over: { type: ["string", "null"] }, same: { type: ["string", "null"] }, proof: { type: "array", items: { type: "integer" } },
  } } };
/** The rules, and who of those heard of comes up in these lines, or is spoken of by whoever writes them. */
export function heardPart(desk: Desk, lines: readonly Line[], speak: string, now = Date.now()): string {
  const talk = lines.map((l) => l.text).join("\n"), here = new Set(lines.flatMap((l) => (l.by ? [circleOf(desk, l.by)] : [])));
  const list = all(desk.db).filter((h) => here.has(h.circle) && now - h.last <= QUIET && says(talk, h.name)).sort((a, b) => b.last - a.last).slice(0, 10);
  return RULES + "text and does in " + speak + ".\nHeard before: " + JSON.stringify(list.map((h) => ({ id: h.id, name: h.name, ...(h.side ? { side: h.side } : {}), by: h.via.map((v) => v.name), matters: h.words.slice(-3).map((w) => w.text), promised: h.words.filter((w) => w.kind === "promised" && !w.over).slice(-5).map((w) => ({ id: w.id, text: w.text, ...(w.due ? { due: w.due } : {}) })) }))) + "\n";
}

// ---- taking it in

const NOBODY = /^(?:客户|客戶|甲方|乙方|老板|老闆|领导|上级|对方|对面|他们?|她们?|它们?|咱们?|我们?|你们?|您|大家|有人|别人|某人|同事|朋友|家人|经理|总监|人事|行政|财务|法务|产品|设计|开发|测试|运营|运维|前端|后端|客服|供应商|合作方|用户|老师|医生|司机|房东|.*(?:公司|集团|团队|部门|小组|平台|银行|那边|他们|客户|老板|系统|机器人)|お?客(?:様|さん)?|先方|上司|社長|部長|課長|担当(?:者)?|彼女?|みんな|皆(?:さん)?|the .*|.* team|clients?|customers?|boss|manager|support|sales|legal|finance|he|she|they|we|you|someone|somebody|everyone|people|el .*|la .*|los .*|las .*|clientes?|jef[ea]|ellos|ellas|él|ella|alguien|todos)$/iu;
const MACHINE = /^(?:claude|chat ?gpt|gpt.*|gemini|codex|copilot|cursor|siri|alexa|deepseek|豆包|元宝|kimi|文心.*|通义.*|小爱.*|式神|shikigami|jenkins|github|gitlab|.*(?:bot|机器人|ボット))$/iu;
/** Politeness and titles are not part of a name. */
const plain = (s: string) => s.normalize("NFC").replace(/[\p{Cc}\p{Cf}<>`*_#@"“”「」]+/gu, " ").replace(/\s+/g, " ").trim().replace(/(?:さん|様|さま|くん|ちゃん|先生|女士)$/u, "").trim();
export function nameOk(name: string): boolean {
  const n = [...name].length;
  return n >= 2 && n <= NAME && !/[\d@/:]/.test(name) && !NOBODY.test(name) && !MACHINE.test(name) && !secretive(name) && name.split(" ").length <= 4;
}
const str = (x: unknown): string => (typeof x === "string" && !/^(?:null|none|unknown|n\/a)$/i.test(x.trim()) ? x : "");
/** Who among the people of this circle goes by the name: the keys, one for each person. */
function called(desk: Desk, name: string, circle: Circle, lines: readonly Line[]): string[] {
  const folk = persons(desk.db), n = flat(name), keys = new Set<string>();
  const add = (k: string) => { if (circleOf(desk, k) === circle) keys.add(personOf(folk, k)?.id ?? k); };
  for (const { name: x, keys: ks } of book(desk.db).values()) if (flat(x) === n) for (const k of ks) add(k);
  for (const l of lines) if (l.by && flat(l.byName) === n) add(l.by);
  return [...keys].map((k) => folk.find((p) => p.id === k)?.accounts[0]?.key ?? k);
}
/** Passed on twice by one person, in messages that are not of one moment. */
const enough = (h: Heard) => h.via.some((v) => { const at = h.words.filter((w) => w.by === v.key).map((w) => w.at); return Math.max(...at) - Math.min(...at) >= APART; });
/** Takes in what a model found. at(n): the line it calls n, if its writer may be gone by. */
export function takeHeard(desk: Desk, found: unknown, at: (n: number) => Line | undefined, lines: readonly Line[], now = Date.now()): void {
  if (!Array.isArray(found)) return;
  desk.db.transaction(() => {
    for (const x of found.slice(0, AT_ONCE) as Record<string, unknown>[]) {
      if (typeof x !== "object" || x === null || x.known === "unsure") continue;
      const proof = [...new Set(Array.isArray(x.proof) ? x.proof as unknown[] : [])].flatMap((n) => { const l = typeof n === "number" ? at(n) : undefined; return l && mayPass(desk, l) ? [l] : []; });
      const over = str(x.over);
      if (over !== "") for (const h of all(desk.db)) {
        const l = proof.filter((p) => circleOf(desk, p.by!) === h.circle).at(-1), w = h.words.find((y) => y.id === over);
        if (l && w && !w.over && l.at > w.at) keep(desk, { ...h, words: h.words.map((y) => (y === w ? { ...y, over: l.at } : y)) });
      }
      const name = plain(str(x.name)), kind = KINDS.find((k) => k === x.kind);
      if (!kind || !nameOk(name)) continue;
      for (const l of proof) one(desk, x, l, name, kind, lines, now);
    }
    // Room for what is new: first what waits, then what was not spoken of for the longest time.
    const list = all(desk.db);
    for (const h of list) if (h.wait && now - h.last > WAIT) drop(desk, h.id);
    const left = all(desk.db);
    for (const h of left.filter((h) => !h.own?.length).sort((a, b) => Number(b.wait ?? false) - Number(a.wait ?? false) || a.last - b.last).slice(0, Math.max(0, left.length - MOST))) drop(desk, h.id);
  })();
}
function one(desk: Desk, x: Record<string, unknown>, l: Line, name: string, kind: Kind, lines: readonly Line[], now: number): void {
  const by = l.by!, circle = circleOf(desk, by), said = (s: string) => says(l.text, s), said2 = new Set(numbers(l.text));
  // Copied from this very line, and about somebody else than its writer.
  if (!said(name) || flat(name) === flat(l.byName) || (desk.get<string[] | null>("heard-no") ?? []).includes(hash(name, by))) return;
  const text = tidy(str(x.text), TEXT), side = tidy(str(x.side), SIDE), does = tidy(str(x.does), SIDE);
  if (text === "" || !grounded(text, said2)) return;
  const who = called(desk, name, circle, lines);
  if (who.length > 1 || who.includes(by) || (who.length === 0 && x.known === "yes")) return; // which one is not guessed
  const theirs = side !== "" && lines.some((y) => y.chat === l.chat && y.text.includes(side)) ? side : "", list = all(desk.db);
  const like = list.filter((h) => h.circle === circle && [h, ...(h.parts ?? [])].some((p) => flat(p.name) === flat(name)));
  const clash = (h: Heard) => theirs !== "" && h.side !== undefined && flat(h.side) !== flat(theirs);
  const old = who[0] !== undefined ? list.find((h) => h.is === who[0])
    : like.find((h) => !clash(h) && h.words.some((w) => w.by === by)) ?? like.find((h) => theirs !== "" && h.side !== undefined && !clash(h)) ?? like.find((h) => h.id === x.same && !clash(h));
  if (old?.words.some((w) => w.message === l.id && w.app === l.app && (w.kind === kind || w.text === text))) return;
  const due = str(x.due).trim(), day = kind === "promised" && due !== "" && l.text.includes(due) ? timeOf([due], l.at) : undefined;
  const word: Word = { id: randomUUID().slice(0, 8), by, at: l.at, app: l.app, chat: l.chat, where: l.where.slice(0, NAME), message: l.id, kind, text, ...(typeof day === "object" ? { due: "day" in day ? day.day : dayOf(day.at) } : {}) };
  const base: Heard = old ?? { id: randomUUID().slice(0, 8), name, circle, via: [], first: l.at, last: l.at, words: [], wait: true, ...(who[0] !== undefined ? { is: who[0] } : {}) };
  const mine = (o: Own) => base.own?.includes(o) === true;
  const next: Heard = {
    ...base, ...(theirs !== "" && !mine("side") ? { side: theirs } : {}), ...(does !== "" && !mine("does") && grounded(does, said2) ? { does } : {}),
    via: mine("via") || base.via.some((v) => v.key === by) ? base.via : [...base.via, { key: by, name: l.byName }],
    first: Math.min(base.first, l.at), last: Math.max(base.last, l.at), words: [...base.words, word].sort((a, b) => a.at - b.at).slice(-WORDS),
  };
  if (next.wait && (next.is !== undefined || enough(next))) delete next.wait;
  keep(desk, next);
}
/** The same, from the round that looks for dates. */
export const lineOf = (m: Said): Line => ({ id: m.id, at: m.at, ...(m.from ? { by: m.from } : {}), byName: m.who, mine: m.mine, ...(m.aside ? { aside: true } : {}), text: m.text, app: m.source as AppName, chat: m.chat, where: m.where });

// ---- the user's word

export function amendHeard(desk: Desk, id: string, to: { name?: string; side?: string; does?: string; via?: Via }): Heard | undefined {
  const h = all(desk.db).find((x) => x.id === id);
  if (!h) return undefined;
  const next = { ...h }, own = new Set(h.own);
  if (to.name !== undefined) { const n = plain(to.name); if (n === "" || [...n].length > NAME) return undefined; next.name = n; own.add("name"); if (flat(n) !== flat(h.name)) next.parts = [...(h.parts ?? []), { ...h, words: [], parts: undefined }]; }
  for (const k of ["side", "does"] as const) if (to[k] !== undefined) { const t = plain(to[k]!).slice(0, SIDE); if (t === "") delete next[k]; else next[k] = t; own.add(k); }
  if (to.via) { next.via = [to.via]; own.add("via"); }
  next.own = [...own];
  delete next.wait;
  keep(desk, next);
  return next;
}
/** Two of them are one. */
export function joinHeard(desk: Desk, id: string, other: string): Heard | undefined {
  const list = all(desk.db), a = list.find((x) => x.id === id), b = list.find((x) => x.id === other);
  if (!a || !b || a === b || a.circle !== b.circle) return undefined;
  const next: Heard = { ...a, side: a.side ?? b.side, does: a.does ?? b.does, is: a.is ?? b.is, via: [...a.via, ...b.via.filter((v) => !a.via.some((x) => x.key === v.key))], first: Math.min(a.first, b.first), last: Math.max(a.last, b.last), words: [...a.words, ...b.words].sort((x, y) => x.at - y.at).slice(-WORDS), parts: [...(a.parts ?? []), { ...a, parts: undefined }, b] };
  delete next.wait;
  desk.db.transaction(() => { drop(desk, b.id); keep(desk, next); })();
  return next;
}
/** Takes the last joining back. What was heard since stays with the first. */
export function partHeard(desk: Desk, id: string): boolean {
  const h = all(desk.db).find((x) => x.id === id), b = h?.parts?.at(-1), a = h?.parts?.at(-2);
  if (!h || !a || !b || a.id !== id || b.id === id) return false;
  const theirs = new Set(b.words.map((w) => w.id));
  desk.db.transaction(() => { keep(desk, b); keep(desk, { ...a, last: Math.max(a.last, h.last), words: h.words.filter((w) => !theirs.has(w.id)), parts: h.parts!.slice(0, -2) }); })();
  return true;
}
/** They turned out to be somebody with an account, or not after all. */
export function heardIs(desk: Desk, id: string, k: string | null): boolean {
  const h = all(desk.db).find((x) => x.id === id);
  if (!h || (k !== null && circleOf(desk, k) !== h.circle)) return false;
  const { is: _was, ...rest } = h;
  keep(desk, k === null ? rest : { ...rest, is: k });
  return true;
}
/** Not wanted: gone, and not made again. Only a hash of the name and of who spoke of them is left. */
export function forgetHeard(desk: Desk, id: string): boolean {
  const h = all(desk.db).find((x) => x.id === id);
  if (!h) return false;
  desk.db.transaction(() => {
    const names = [h, ...(h.parts ?? [])], no = names.flatMap((p) => [...p.via, ...h.via].map((v) => hash(p.name, v.key)));
    desk.set("heard-no", [...new Set([...(desk.get<string[] | null>("heard-no") ?? []), ...no])].slice(-500));
    drop(desk, id);
  })();
  return true;
}
/** What was promised is done, or is not after all. */
export function settleHeard(desk: Desk, id: string, word: string, done: boolean, now = Date.now()): boolean {
  const h = all(desk.db).find((x) => x.id === id);
  if (!h?.words.some((w) => w.id === word)) return false;
  keep(desk, { ...h, words: h.words.map((w) => { if (w.id !== word) return w; const { over: _o, ...rest } = w; return done ? { ...rest, over: now } : rest; }) });
  return true;
}

// ---- where it is used

const DAYS: Record<Locale, string> = { zh: "zh-CN", en: "en-US", ja: "ja-JP", es: "es-ES" };
const onDay = (at: number, l: Locale) => new Date(at).toLocaleDateString(DAYS[l], { month: l === "zh" || l === "ja" ? "long" : "short", day: "numeric" });
const viaName = (h: Heard, k: string) => h.via.find((v) => v.key === k)?.name ?? h.via[0]?.name ?? "?";
const known = (db: Database, text: string, now: number, circle?: Circle) => heard(db, now).filter((h) => (circle === undefined || h.circle === circle) && says(text, h.name));
/**
 * For a draft that goes out. What was passed on is repeated only where it was heard, and to whoever passed it on; elsewhere
 * a draft knows no more than whom to ask, and that only within the same circle.
 */
export function heardHere(desk: Store, app: AppName, t: { chat: string; peer?: string }, about: string, now = Date.now()): string {
  const k = t.peer === undefined ? undefined : keyOf(app, t.peer), folk = persons(desk.db), same = (a: string, b: string) => a === b || personOf(folk, a)?.accounts.some((x) => x.key === b) === true;
  const circle = circleOf(desk, k ?? keyOf(app, t.chat)), told: string[] = [], ask: string[] = [];
  for (const h of known(desk.db, about, now, circle).slice(0, 4)) {
    const mine = h.words.filter((w) => (w.app === app && w.chat === t.chat) || (k !== undefined && same(w.by, k))).slice(-3);
    if (mine.length > 0) told.push(h.name + (h.side ? " (" + h.side + ")" : "") + ": " + mine.map((w) => "according to " + viaName(h, w.by) + " on " + dayOf(w.at) + ", " + w.kind + ": " + w.text + (w.over ? " (settled)" : w.due ? " (for " + w.due + ")" : "")).join("; "));
    else { const others = h.via.filter((v) => k === undefined || !same(v.key, k)); if (others.length > 0) ask.push(h.name + ": " + others.slice(0, 2).map((v) => v.name).join(", ")); }
  }
  return (told.length === 0 ? "" : "People the owner knows only by hearsay: " + JSON.stringify(told) + ". It is not confirmed: when you use it, say whom it is from, such as \"according to Kai\". The owner has no contact with them: do not offer to reach them, and promise nothing for them. ") +
    (ask.length === 0 ? "" : "Known to the owner only through others: " + JSON.stringify(ask) + ". About them say no more than whom to ask. ");
}
const lineWords: Record<Locale, { via: (n: string) => string; from: (n: string, d: string) => string; due: (d: string) => string; done: string }> = {
  zh: { via: (n) => "通过" + n + "联系", from: (n, d) => "据" + n + " " + d + "说：", due: (d) => "（答应 " + d + "）", done: "（已办完）" },
  en: { via: (n) => "reached through " + n, from: (n, d) => "according to " + n + ", " + d + ": ", due: (d) => " (promised for " + d + ")", done: " (done)" },
  ja: { via: (n) => n + "さん経由", from: (n, d) => n + "さんによると（" + d + "）：", due: (d) => "（" + d + " の約束）", done: "（済み）" },
  es: { via: (n) => "a través de " + n, from: (n, d) => "según " + n + ", " + d + ": ", due: (d) => " (prometido para el " + d + ")", done: " (hecho)" },
};
/** One line about somebody, with whom each thing is from. */
export function heardText(h: Heard, lang: Locale, most = 2): string {
  const w = lineWords[lang];
  return [h.name + (h.side || h.does ? " (" + [h.side, h.does].filter(Boolean).join(", ") + ")" : ""), w.via(h.via.slice(0, 2).map((v) => v.name).join(", ")),
    ...h.words.slice(-most).reverse().map((x) => w.from(viaName(h, x.by), onDay(x.at, lang)) + x.text + (x.over ? w.done : x.due ? w.due(x.due) : ""))].join(" · ");
}
/** For the user's own sessions, which may use all of it. app: a session that answers a chat of private life or of work gets only what belongs there. */
export const heardIn = (db: Database, text: string, lang: Locale, now = Date.now(), app: AppName = "lark"): string[] =>
  known(db, text, now, HOME[app]).filter((h) => h.is === undefined).slice(0, 2).map((h) => heardText(h, lang));

// ---- in a terminal

export const heardUsage = "know heard [<name>] | know heard set <id> [--name <name>] [--side <company or team>] [--does <what they look after>] [--via <who is in touch with them>] | know heard same <id> <id> | know heard apart <id> | know heard is <id> <name of somebody known>|off | know heard done <id> <id of the promise> [off] | know heard drop <id> | know heard in <lark|slack|mail|…> on|off";
/** `oncall know heard`. find: somebody known, by name. */
export async function heardCommand(desk: Desk, args: string[], lang: Locale, find: (name: string) => Promise<[string, string]>, now = Date.now()): Promise<string> {
  const [verb = "", id = "", ...rest] = args, bad = () => Error(heardUsage), gone = () => Error("No such person: " + id);
  if (verb === "--help") return heardUsage;
  if (verb === "set") {
    const to: { name?: string; side?: string; does?: string; via?: Via } = {};
    if (rest.length === 0 || rest.length % 2 !== 0) throw bad();
    for (let i = 0; i < rest.length; i += 2) {
      const v = rest[i + 1]!;
      if (rest[i] === "--via") { const [key, name] = await find(v); to.via = { key, name }; } else if (rest[i] === "--name" || rest[i] === "--side" || rest[i] === "--does") to[rest[i]!.slice(2) as "name"] = v; else throw bad();
    }
    const h = amendHeard(desk, id, to);
    if (!h) throw gone();
    return "Noted. " + heardText(h, lang);
  }
  if (verb === "same") { const h = rest.length === 1 ? joinHeard(desk, id, rest[0]!) : undefined; if (!h) throw rest.length === 1 ? gone() : bad(); return "One person now. know heard apart " + h.id + " takes it back"; }
  if (verb === "apart") { if (!partHeard(desk, id)) throw gone(); return "Two again"; }
  if (verb === "is") {
    if (rest.length !== 1) throw bad();
    const who = rest[0] === "off" ? null : await find(rest[0]!);
    if (!heardIs(desk, id, who && who[0])) throw gone();
    return "Noted";
  }
  if (verb === "done") { if (rest.length < 1 || (rest.length > 1 && rest[1] !== "off")) throw bad(); if (!settleHeard(desk, id, rest[0]!, rest[1] !== "off", now)) throw gone(); return "Noted"; }
  if (verb === "drop") { if (rest.length > 0) throw bad(); if (!forgetHeard(desk, id)) throw gone(); return "Forgotten, and not noted again"; }
  if (verb === "in") {
    const app = appNamed(id);
    if (!app || rest.length !== 1 || !["on", "off"].includes(rest[0]!)) throw bad();
    setQuiet(desk, app, rest[0] === "off");
    return rest[0] === "off" ? "Nobody is noted from there any more. Those noted stay" : "People heard about there are noted" + (app === "wechat" ? ", from those the user picked for learning only" : "");
  }
  if (args.some((a) => a.startsWith("--"))) throw bad();
  const words = args.join(" ").toLowerCase(), list = heard(desk.db, now).filter((h) => [h.name, h.side ?? "", h.does ?? "", ...h.via.map((v) => v.name), ...(h.parts ?? []).map((p) => p.name)].join(" ").toLowerCase().includes(words));
  return JSON.stringify({ heard: list.slice(0, 40).map((h) => ({ id: h.id, name: h.name, ...(h.side ? { side: h.side } : {}), ...(h.does ? { does: h.does } : {}), via: h.via.map((v) => v.name), ...(h.is ? { is: h.is } : {}), said: h.words.slice(-8).reverse().map((w) => ({ id: w.id, by: viaName(h, w.by), day: dayOf(w.at), where: w.where, kind: w.kind, text: w.text, ...(w.due ? { due: w.due } : {}), ...(w.over ? { done: true } : {}) })) })), ...(quietApps(desk).length ? { "not noted from": quietApps(desk) } : {}) });
}

// ---- promises

export interface Due { heard: Heard; word: Word; via: Via }
/** Promised for a day that has come, and nothing was heard since. Each one once. */
export function dueNow(desk: Desk, now = Date.now()): Due[] {
  const today = dayOf(now);
  return heard(desk.db, now).flatMap((h) => h.words.filter((w) => w.due !== undefined && w.due <= today && !w.over && !w.told).map((word) => ({ heard: h, word, via: { key: word.by, name: viaName(h, word.by) } })));
}
export function toldDue(desk: Desk, d: Due): void { const h = all(desk.db).find((x) => x.id === d.heard.id); if (h) keep(desk, { ...h, words: h.words.map((w) => (w.id === d.word.id ? { ...w, told: true as const } : w)) }); }
