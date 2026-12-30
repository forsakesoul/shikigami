// What a text is about, as far as its words can tell, in scripts with spaces and without.
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]+/gu;
const bare = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").normalize("NFC");
/** Words of scripts with spaces, and pairs of neighbouring characters of Chinese and Japanese, which have none. SQLite's own trigrams do not find a word of two characters. */
export function pieces(text: string): string[] {
  const t = text.normalize("NFKC").toLowerCase(), out: string[] = [];
  for (const [run] of t.matchAll(CJK)) { const c = [...run]; if (c.length === 1) out.push(run); for (let i = 0; i + 1 < c.length; i++) out.push(c[i]! + c[i + 1]!); }
  return [...out, ...(bare(t.replace(CJK, " ")).match(/[\p{L}\p{N}]+/gu) ?? [])];
}
/** They are in every question and tell nothing. */
const EMPTY = new Set(("the a an is was were are did do does of to for on in at and or it we i you my me our with about what who why how when which where that this happened decided " +
  "que el la los las de del en por quien con se un una y paso como cuando donde " +
  "什么 怎么 为什 多少 哪天 时候 是什 了什 后来 最后 那个 这个 我们 你们 他们 之前 上次 的事 怎样 来着 还是 是不 不是 有没 没有 可以 一下 事情 后怎 么定 么样 定的 " +
  "です ます した って どう うな なっ った の件 あの その この だっ").split(" "));
/** Pairs with such a character in them only join two words. */
const JOINS = /^(?:.*[的了吗呢吧啊谁哪么是在和跟就都也还把被让给我你他她它这那]|.*[はがをにのもへ])/u;
export const asked = (q: string) => [...new Set(pieces(q))].filter((p) => !EMPTY.has(p) && !(PAIR.test(p) && JOINS.test(p)) && (p.length > 1 || CJK_ONE.test(p) || /\d/.test(p)));
export const PAIR = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]{2}$/u;
const CJK_ONE = /^\p{Script=Han}$/u;
/** How many words of their own the pieces make: neighbouring pairs of characters are one. */
export const apart = (list: readonly string[]): number => list.filter((w) => !(PAIR.test(w) && list.some((v) => v !== w && PAIR.test(v) && [...v][1] === [...w][0]))).length;
/** How much words say: those that are in many of the texts say little. */
export function weigher(texts: readonly ReadonlySet<string>[]): (words: Iterable<string>) => number {
  const often = new Map<string, number>();
  for (const t of texts) for (const w of t) often.set(w, (often.get(w) ?? 0) + 1);
  return (words) => { let n = 0; for (const w of words) n += Math.log(1 + texts.length / (often.get(w) ?? 1)); return n; };
}
