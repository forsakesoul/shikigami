// A question for somebody who decides for the user, so that one letter is enough of an answer: what it is about, the options,
// the one advised, and what happens without an answer. Several go out as one message. Says nothing about how it is sent.
import type { Locale } from "./i18n.ts";

export type Choice = { background: string; options: string[]; /** Which one is advised, from 0. */ best: number; otherwise: string };
export const LETTERS = "ABCD", MAX_WHOLE = 600;
/** What is wrong with it, by the name of the flag. */
export function lacks(c: { background?: string; options: string[]; recommend?: string; otherwise?: string }): string[] {
  const n = c.options.length, at = LETTERS.indexOf((c.recommend ?? "").trim().toUpperCase());
  return [...(c.background?.trim() ? [] : ["--background"]), ...(n >= 2 && n <= LETTERS.length && c.options.every((x) => x.trim()) ? [] : ["--option"]),
    ...((c.recommend ?? "").trim().length === 1 && at >= 0 && at < n ? [] : ["--recommend"]), ...(c.otherwise?.trim() ? [] : ["--otherwise"])];
}
export const choiceFrom = (c: { background?: string; options: string[]; recommend?: string; otherwise?: string }): Choice => ({ background: line(c.background!), options: c.options.map(line), best: LETTERS.indexOf(c.recommend!.trim().toUpperCase()), otherwise: line(c.otherwise!) });
/** On one line, so that the other side can tell the parts apart. */
const line = (x: string): string => x.trim().replace(/\s*\n\s*/g, " ");

const words: Record<Locale, { best: string; otherwise: string; many: (n: number) => string; one: string; all: string; which: (ex: string) => string; noted: string; sep: string }> = {
  zh: { best: "（建议）", otherwise: "不答的话：", many: (n) => "有 " + n + " 件事要你定：", one: "回「A」这样就行，直接写一句也行。点 👍 是按建议来，点 👎 是先别做。", all: "回「1A 2B」这样就行，直接写一句也行。点 👍 是都按建议来，点 👎 是都先别做。", which: (x) => "这句说的是哪一件？回「" + x + "」这样就行", noted: "记下了：", sep: "，" },
  en: { best: " (advised)", otherwise: "Without an answer: ", many: (n) => n + " things for you to decide:", one: "Just reply “A”, or write a sentence. 👍 means as advised, 👎 means not for now.", all: "Just reply “1A 2B”, or write a sentence. 👍 means all as advised, 👎 means none of them for now.", which: (x) => "Which one do you mean? Something like “" + x + "” is enough", noted: "Noted: ", sep: "; " },
  ja: { best: "（おすすめ）", otherwise: "返事がない場合: ", many: (n) => "決めていただきたいことが " + n + " 件あります:", one: "「A」のように返信してください。文章でもかまいません。👍 はおすすめどおり、👎 は保留です。", all: "「1A 2B」のように返信してください。文章でもかまいません。👍 はすべておすすめどおり、👎 はすべて保留です。", which: (x) => "どの件でしょうか？「" + x + "」のように返信してください", noted: "承知しました: ", sep: "、" },
  es: { best: " (recomendado)", otherwise: "Sin respuesta: ", many: (n) => "Hay " + n + " cosas que decidir:", one: "Basta con responder «A», o escribe una frase. 👍 es lo recomendado, 👎 es que por ahora no.", all: "Basta con responder «1A 2B», o escribe una frase. 👍 es todo lo recomendado, 👎 es que por ahora ninguna.", which: (x) => "¿A cuál te refieres? Basta con algo como «" + x + "»", noted: "Anotado: ", sep: "; " },
};
export const choiceWords = words;
export const option = (c: Choice, i: number): string => LETTERS[i] + ". " + c.options[i];
/** The whole question, as everybody sees it who may answer. */
export const whole = (question: string, c: Choice, l: Locale): string => [line(question), c.background, ...c.options.map((_, i) => option(c, i) + (i === c.best ? words[l].best : "")), words[l].otherwise + c.otherwise].join("\n");
/** The message: one question, or several with their numbers. */
export const message = (list: { n: number; text: string }[], l: Locale): string => (list.length === 1 && list[0]!.n === 1 ? list[0]!.text + "\n\n" + words[l].one : [words[l].many(list.length), ...list.map((x) => x.n + ". " + x.text), words[l].all].join("\n\n"));

export type Read = { kind: "yes" | "no" } | { kind: "pick"; at: number; text: string } | { kind: "words"; text: string };
/** Agreement to all of it, said in a few words. */
const ALL = /^(?:(?:那)?(?:就)?(?:都|全部?)?(?:就)?(?:(?:按|照)(?:你的?|着)?(?:建议|推荐)(?:的)?(?:来|办|做)?|好的?|可以的?|行|同意|没问题|没意见|ok)(?:吧|了|啊|哦)?|(?:all |both )?(?:as (?:advised|suggested|recommended)|good|fine|ok(?:ay)?|yes)|yes to (?:all|both)|(?:すべて|全部)?(?:おすすめ(?:どおり|通り)(?:で)?|いいです|大丈夫です)(?:お願いします)?|(?:todo )?(?:lo recomendado|de acuerdo|vale|sí|bien))$/iu;
const NONE = /^(?:(?:那)?(?:就)?(?:都|全部?)?(?:先)?(?:别做|不做|别动|不行|不同意|不要)(?:吧|了)?|(?:no|none|neither)(?: of them)?(?: for now)?|(?:すべて|全部)?(?:保留|だめです|却下)|(?:no|ninguna)(?: por ahora)?)$/iu;
const bare = (x: string) => x.replace(/^[\s,，;；。.、!！~～:：)）]+|[\s,，;；。.、!！~～]+$/gu, "");
/** One letter and nothing after it that would make it a word: "A minute, please" is not the first option. */
const LETTER = /^(?:我?(?:选|就|用|要)\s*|option\s+|opción\s+)?([A-D])(?=$|\s*[。.,，、!！~～()（）:：;；\n]|\s*\p{Script=Han}|\s*[でにを])/iu;
function one(text: string, c: Choice): Read {
  const t = bare(text), m = LETTER.exec(t), at = m ? LETTERS.indexOf(m[1]!.toUpperCase()) : -1;
  if (at >= 0 && at < c.options.length) { const after = bare(t.slice(m![0].length)).replace(/^(?:吧|呀|哦|で|です|でお願いします)$/u, ""), more = after.replace(/^[(（]|[)）]$/g, "") === c.options[at] ? "" : after; return { kind: "pick", at, text: option(c, at) + (more ? "\n" + more : "") }; }
  return ALL.test(t) ? { kind: "yes" } : NONE.test(t) ? { kind: "no" } : { kind: "words", text: text.trim() };
}
/** What stands behind each number. Not a number that counts something: "2 days", "50 rows". */
function parts(text: string, most: number): Map<number, string> {
  const found = [...text.matchAll(/(?:(?<![\p{L}\p{N}.])|(?<=[1-9][A-D]))第?([1-9])(?!\s*(?:\d|[.．]\d|%|点|天|小时|周|个月|月|日|号|分|秒|次|人|倍|years?|months?|weeks?|days?|hours?|h\b|min|pm\b|am\b|días?|horas?|時|分|日間))\s*(?:[件条个]|つ目)?/giu)].filter((m) => Number(m[1]) <= most);
  const by = new Map<number, string>();
  for (const [i, m] of found.entries()) {
    const n = Number(m[1]), said = bare(text.slice(m.index + m[0].length, found[i + 1]?.index));
    if (said) by.set(n, by.has(n) ? by.get(n) + "\n" + said : said);
  }
  return by;
}
/** What an answer says about question `n` of the `of` in that message. undefined: nothing about it. "unclear": which one is meant cannot be told. */
export function read(text: string, c: Choice, n: number, of: number): Read | "unclear" | undefined {
  const by = parts(text, of), mine = by.get(n);
  if (of === 1) return one(mine !== undefined && LETTER.test(mine) ? mine : text, c);
  if (mine !== undefined) return one(mine, c);
  if (by.size > 0) return undefined;
  const all = one(text, c);
  return all.kind === "yes" || all.kind === "no" ? all : "unclear";
}

export type Question = Choice & { n: number; of: number; question: string };
const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), ends = (of: (w: (typeof words)[Locale]) => string) => Object.values(words).map((w) => esc(of(w).trim())).join("|");
const BLOCK = new RegExp("^(?:([1-9])\\. )?(.+)\\n(.+)\\n((?:[A-D]\\. .+\\n){2,4})(?:" + ends((w) => w.otherwise) + ")\\s*(.+)$", "u"), BEST = new RegExp("\\s*(?:" + ends((w) => w.best) + ")$", "u"), TAIL = new RegExp("^(?:" + ends((w) => w.one) + "|" + ends((w) => w.all) + ")$", "u");
/** The questions in a message that message() wrote. Empty: it is something else. */
export function questions(text: string): Question[] {
  const blocks = text.replace(/\r/g, "").trim().split(/\n{2,}/);
  if (!TAIL.test(blocks.at(-1) ?? "")) return [];
  const found = blocks.slice(0, -1).flatMap((b) => {
    const m = BLOCK.exec(b.trim());
    if (!m) return [];
    const list = m[4]!.trim().split("\n").map((x) => x.slice(3)), best = list.findIndex((x) => BEST.test(x));
    return best < 0 ? [] : [{ n: Number(m[1] ?? 1), question: m[2]!, background: m[3]!, options: list.map((x) => x.replace(BEST, "")), best, otherwise: m[5]! }];
  });
  const of = Math.max(0, ...found.map((x) => x.n));
  return found.map((x) => ({ ...x, of }));
}
