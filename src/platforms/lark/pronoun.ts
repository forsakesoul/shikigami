// Whether the user's messages say "he" or "she" when they mention somebody. What the user chose counts most; else what they
// typed themselves about that person, once it is clear. No name, picture or manner of writing says anything about it, and
// where the lines disagree nothing holds. The same for every chat app. Kept on this Mac.
import type { Database } from "bun:sqlite";
import type { Locale } from "../../i18n.ts";
import { clean, key } from "./duty.ts";
import { outside } from "./know.ts";
import { finds, PLAIN } from "./names.ts";
import { appOf, personOf, persons, type AppName, type Person } from "./people.ts";

/** they: the user wants neither. */
export const PRONOUNS = ["he", "she", "they"] as const;
export type Pronoun = (typeof PRONOUNS)[number];
type Sort = "he" | "she";
/** said: the user's word; "" for that nothing is to be noted. seen: the messages of theirs that show it. */
export interface Pron { key: string; name: string; at: number; said?: Pronoun | ""; seen?: Partial<Record<Sort, string[]>> }
type Store = { db: Database; set(key: string, value: unknown): void; get<T>(key: string): T | undefined };
/** "他" is also written where it is not known, so it takes one more. */
const ENOUGH: Record<Sort, number> = { he: 3, she: 2 }, KEPT = 6, NEAR = 24;
const isPronoun = (s: string): s is Pronoun => (PRONOUNS as readonly string[]).includes(s);

export const pronouns = (db: Database): Pron[] => (db.query("select v from local where k like 'pron:%' and v!='null'").all() as { v: string }[]).map((r) => JSON.parse(r.v) as Pron);
/** The user's word, for one account; it holds for the other accounts of that person too. Empty: nothing is noted, and no message brings it back. */
export function setPronoun(desk: Store, k: string, name: string, value: string, now = Date.now()): void {
  if (k === "me") throw Error("This is for other people");
  if (value !== "" && !isPronoun(value)) throw Error("he, she or they");
  const old = desk.get<Pron | null>("pron:" + k);
  // Later than what was said about another account of theirs, also within one moment.
  const at = Math.max(now, ...pronouns(desk.db).map((p) => p.at + 1));
  desk.set("pron:" + k, { ...(old ?? {}), key: k, name, said: value, at } satisfies Pron);
}
export interface Holds { text: Pronoun; by: "said" | "read" }
/** What holds for an account. What was read in one app stays there; the user's word goes for the whole person. */
export function pronounOf(all: readonly Pron[], people: readonly Person[], k: string): Holds | undefined {
  const keys = personOf(people, k)?.accounts.map((a) => a.key) ?? [k];
  const said = all.filter((p) => p.said !== undefined && keys.includes(p.key)).sort((a, b) => b.at - a.at)[0]?.said;
  if (said !== undefined) return said === "" ? undefined : { text: said, by: "said" };
  const seen = all.find((p) => p.key === k)?.seen, n = (s: Sort) => seen?.[s]?.length ?? 0;
  for (const [a, b] of [["he", "she"], ["she", "he"]] as const) if (n(a) >= ENOUGH[a] && n(b) === 0) return { text: a, by: "read" };
  return undefined;
}

/** Everybody who is known, by name and by the nicknames that are sure. */
export function book(db: Database): Map<string, { name: string; keys: Set<string> }> {
  const out = new Map<string, { name: string; keys: Set<string> }>(), add = (name: unknown, k: unknown) => {
    if (typeof name !== "string" || typeof k !== "string" || k === "me" || k === "") return;
    const n = clean(name), id = key(n);
    if (id.length < (/[^\x00-\u{24f}]/u.test(id) ? 2 : 3)) return;
    const x = out.get(id) ?? { name: n, keys: new Set<string>() };
    x.keys.add(k);
    out.set(id, x);
  };
  for (const { k, v } of db.query("select k,v from local where v!='null' and (k like 'trait:%' or k like 'fact:%' or k like 'met:%' or k like 'apart:%' or k like 'person:%' or k like 'pron:%' or k='friends')").all() as { k: string; v: string }[]) {
    const x = JSON.parse(v);
    if (k === "friends") for (const f of x.list ?? []) add(f.name, f.key);
    else if (k.startsWith("person:")) for (const a of x.accounts ?? []) add(a.name, a.key);
    else {
      add(x.name, x.who ?? x.key);
      if (k.startsWith("trait:") && ["call", "mention", "aka"].includes(x.what) && x.state !== "no" && x.text !== PLAIN && (x.by === "said" || x.seen >= 2)) add(x.text, x.who);
      if (k.startsWith("apart:") && ["call", "mention"].includes(x.what) && x.by !== "read" && x.text !== PLAIN) add(x.text, x.key);
    }
  }
  return out;
}
interface Named { name: string; /** Undefined: it could be one of several. */ key?: string; from: number; to: number }
/** Who is named in a text. With several of one name, the one in this app is meant. */
function namedIn(text: string, names: ReturnType<typeof book>, people: readonly Person[], app: AppName): Named[] {
  const out: Named[] = [], same = (a: string, b: string) => a === b || personOf(people, a)?.accounts.some((x) => x.key === b) === true;
  for (const x of [...names.values()].sort((a, b) => b.name.length - a.name.length)) {
    if (!text.toLowerCase().includes(x.name.toLowerCase())) continue;
    for (const m of text.matchAll(finds(x.name, "g"))) {
      const from = m.index, to = from + m[0].length;
      if (out.some((o) => from < o.to && to > o.from)) continue; // part of a longer name
      const here = [...x.keys].filter((k) => appOf(k) === app), list = here.length > 0 ? here : [...x.keys], one = list.every((k) => same(list[0]!, k));
      out.push({ name: x.name, from, to, ...(one ? { key: list[0]! } : {}) });
    }
  }
  return out.sort((a, b) => a.from - b.from);
}
/** The key of the one person of exactly this name, if there is one. */
export function onlyOne(db: Database, name: string): string | undefined {
  const keys = [...(book(db).get(key(name))?.keys ?? [])], people = persons(db);
  return keys.length > 0 && keys.every((k) => k === keys[0] || personOf(people, keys[0]!)?.accounts.some((a) => a.key === k)) ? keys[0] : undefined;
}

const HE = /(?<![其吉排利维])他(?![们俩人乡国日处妈娘])|(?<!\p{L})(?:he|him|his|él)(?!\p{L})|彼(?![此らい女氏方岸])/iu, SHE = /她(?![们俩])|(?<!\p{L})(?:she|her|hers|ella)(?!\p{L})|(?<!の)彼女(?=[はがをにのも、])/iu;
const MANY = /[他她]们|[他她]俩|彼ら|彼女ら|彼女たち|(?<!\p{L})(?:they|them|their|ellos|ellas)(?!\p{L})/iu;
/** Between a name and the pronoun: somebody else may be meant, or the one named is being spoken to. */
const OTHER = /[和跟与同帮给替让叫请把你您们妈爸哥姐弟妹]|麻烦|老婆|老公|对象|孩子|儿子|女儿|朋友|客户|老板|领导|组长|经理|主管|负责人|助理|老师|[有是]个|[とにの]|(?<!\p{L})(?:and|or|with|you|your|please|tell|ask|give|send|help|to|for|y|con|tú|usted|dile|a)(?!\p{L})|['’]s(?!\p{L})/iu;
/** Whom one message of the user's calls he or she: only where it names exactly one person, and right before that. */
function pointed(raw: string, names: ReturnType<typeof book>, people: readonly Person[], app: AppName, you?: string): { key: string; name: string; sort: Sort } | undefined {
  const text = raw.replace(/```[\s\S]*?```|`[^`]*`|https?:\/\/\S+|「[^」]*」|『[^』]*』|“[^”]*”|"[^"]*"/gu, (m) => " ".repeat(m.length));
  const he = HE.exec(text), she = SHE.exec(text), at = he ?? she;
  if (!at || (he && she) || MANY.test(text)) return undefined;
  const found = namedIn(text, names, people, app), one = found[0];
  if (!one?.key || found.some((f) => f.key !== one.key) || one.key === you || appOf(one.key) !== app) return undefined;
  const last = found.filter((f) => f.to <= at.index).at(-1);
  if (!last) return undefined;
  // "@Gu, help him": whoever is called is spoken to, not about. And somebody unknown may be called as well.
  const before = text.slice(0, last.from), gap = text.slice(last.to, at.index);
  if (/^[\s@]*$/.test(before) && (before.includes("@") || /^\s*[,，、:：!！~～]/u.test(gap))) return undefined;
  if ((text.match(/@/g) ?? []).length > found.filter((f) => text[f.from - 1] === "@").length) return undefined;
  return gap.length > NEAR || OTHER.test(gap) || /[?？!！\n]/.test(gap) ? undefined : { key: one.key, name: one.name, sort: he ? "he" : "she" };
}
/** Takes in messages that the user typed, each once. you: whom they are said to, in a direct chat. */
export function heardPronouns(desk: Store, app: AppName, lines: readonly { id: string; text: string }[], you?: string): void {
  const some = lines.filter((l) => HE.test(l.text) || SHE.test(l.text));
  if (some.length === 0) return;
  const names = book(desk.db), people = persons(desk.db);
  for (const l of some) {
    const p = pointed(l.text, names, people, app, you);
    if (!p) continue;
    const old = desk.get<Pron | null>("pron:" + p.key), had = old?.seen?.[p.sort] ?? [];
    if (had.length >= KEPT || had.includes(l.id)) continue;
    desk.set("pron:" + p.key, { key: p.key, name: p.name, at: 0, ...(old ?? {}), seen: { ...old?.seen, [p.sort]: [...had, l.id] } } satisfies Pron);
  }
}

/** Everybody who comes up and what holds for them; undefined where nothing does. */
function comeUp(db: Database, app: AppName, text: string, writers: Iterable<string>): { key: string; name: string; is?: Pronoun }[] {
  const all = pronouns(db);
  if (all.length === 0) return [];
  const people = persons(db), out = new Map<string, { key: string; name: string; is?: Pronoun }>();
  const add = (k: string, name: string) => { if (!out.has(k)) { const got = pronounOf(all, people, k), is = got?.by === "read" && appOf(k) !== app ? undefined : got; out.set(k, { key: k, name: clean(name).slice(0, 20), ...(is ? { is: is.text } : {}) }); } };
  for (const n of namedIn(text, book(db), people, app)) if (n.key) add(n.key, n.name);
  for (const w of writers) { const k = app === "lark" || w.startsWith(app + ":") ? w : app + ":" + w, name = all.find((p) => p.key === k)?.name; if (name) add(k, name); }
  return [...out.values()];
}
/** For a draft: how to speak of those who come up in it. */
export function pronounPrompt(db: Database, app: AppName, text: string, writers: Iterable<string> = []): string {
  const list = comeUp(db, app, text, writers).filter((x) => x.is).slice(0, 12);
  return list.length === 0 ? "" : "When the reply mentions these people, not when it speaks to them: " + JSON.stringify(Object.fromEntries(list.map((x) => [x.name, x.is]))) + '. Use that pronoun as the language of the reply has it; "they" means neither he nor she: in other languages than English write the name. Never explain it. ';
}
const wake: Record<Locale, { line: (s: string) => string; is: Record<Pronoun, string>; sep: string }> = {
  zh: { line: (s) => "提到时：" + s + "。", is: { he: "用他", she: "用她", they: "只写名字" }, sep: "，" },
  en: { line: (s) => "When you mention them: " + s + ".", is: { he: ": he", she: ": she", they: ": they" }, sep: ", " },
  ja: { line: (s) => "話に出すとき：" + s + "。", is: { he: "は彼", she: "は彼女", they: "は名前だけ" }, sep: "、" },
  es: { line: (s) => "Al mencionarlos: " + s + ".", is: { he: ": él", she: ": ella", they: ": solo el nombre" }, sep: ", " },
};
/** For a wake: one line about those who come up, unless the session was told, and what to note as told. */
export function pronounLine(env: NodeJS.ProcessEnv, app: AppName, text: string, writers: readonly string[], told: readonly string[], lang: Locale): { lines: string[]; tells: string[] } {
  return outside(env, (_facts, _traits, db) => {
    const W = wake[lang], list = comeUp(db, app, text, writers).flatMap((x) => {
      const slot = "pron:" + x.key + ":", before = told.filter((t) => t.startsWith(slot)).at(-1);
      // Taken away since: no pronoun is the safe one.
      return (x.is ? before === slot + x.is : before === undefined || before === slot + "none") ? [] : [{ say: x.name + W.is[x.is ?? "they"], tell: slot + (x.is ?? "none") }];
    }).slice(0, 3);
    return list.length === 0 ? { lines: [], tells: [] } : { lines: [W.line(list.map((x) => x.say).join(W.sep))], tells: list.map((x) => x.tell) };
  }) ?? { lines: [], tells: [] };
}

export const pronounWord = (lang: Locale, p: Pronoun): string => ({ zh: { he: "他", she: "她", they: "不指定" }, en: { he: "he", she: "she", they: "they" }, ja: { he: "彼", she: "彼女", they: "指定しない" }, es: { he: "él", she: "ella", they: "sin especificar" } })[lang][p];
const SAID: Record<string, Pronoun> = { 他: "he", 她: "she", 名字: "they", 男生: "he", 男的: "he", 男士: "he", 女生: "she", 女的: "she", 女士: "she", he: "he", she: "she", they: "they", man: "he", woman: "she", 彼: "he", 彼女: "she", 名前: "they", él: "he", ella: "she", hombre: "he", mujer: "she" };
/** "林秋用她", "Nora uses she", "use they for Kim": the words that name the people, and what to use. */
export function pronounSaid(s: string): { who: string; is: Pronoun } | undefined {
  const t = s.trim().replace(/[。.!！]+$/u, "");
  const m = /^(?:提到|说到|说起|写到)?\s*(.+?)\s*(?:的时候|时)?[，,]?\s*(?:要|就|都|应该|得|只)?(?:用|写)\s*[「“"]?(他|她|名字)[」”"]?(?:[，,]?\s*(?:不是|不用|别用)\s*[「“"]?[他她][」”"]?)?(?:就行|就好)?$/u.exec(t)
    ?? /^(.+?)\s*是\s*(?:个|一位)?(男生|男的|男士|女生|女的|女士)$/u.exec(t)
    ?? /^(.+?)\s+(?:uses|goes by)\s+(he|she|they)(?:\/\w+){0,2}$/iu.exec(t) ?? /^(.+?)\s+is\s+(he|she|they)(?:\/\w+){1,2}$/iu.exec(t) ?? /^(.+?)\s+is\s+a\s+(man|woman)$/iu.exec(t)
    ?? /^(.+?)(?:さん)?\s*(?:は|には)\s*「?(彼女|彼|名前)」?(?:だけ)?\s*(?:を使う|を使って|を使います|と書く|と書いて)(?:ください)?$/u.exec(t)
    ?? /^(.+?)\s+es\s+(?:un|una)\s+(hombre|mujer)$/iu.exec(t);
  if (m) return { who: m[1]!, is: SAID[m[2]!.toLowerCase()]! };
  const back = /^(?:use|write)\s+(he|she|they)\s+for\s+(.+)$/iu.exec(t) ?? /^(?:usa|escribe|pon)\s+(él|ella)\s+para\s+(.+)$/iu.exec(t);
  return back ? { who: back[2]!, is: SAID[back[1]!.toLowerCase()]! } : undefined;
}
/** Several names in one sentence. */
export const namesIn = (who: string): string[] => who.split(/\s*[、，,&]\s*|\s*[和跟与]\s*|\s+(?:and|y)\s+/iu).map((x) => x.trim()).filter(Boolean);
