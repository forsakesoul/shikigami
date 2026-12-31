// Words that tie matters together (docs/memory.md): what the daily reports call the things a matter is about, and where else
// those stand. No AI is asked for this one. What the user renamed or does not want is kept beside the reports.
import { clean, type Matter } from "./daily.ts";

export type WordWhy = "topic" | "given" | "project" | "titled" | "written";
/** ref: the circle and the word without case, spaces and hyphens, so that spellings are one. */
export interface WordTie { kind: "word" | "project"; ref: string; name: string; at: number; why: WordWhy }
/** to: what the user calls a word instead, and what it was called. no: words they do not want. */
export interface Choices { to: Record<string, { name: string; was: string }>; no: Record<string, string> }
export const NONE: Choices = { to: {}, no: {} };
/** One matter with its days, the oldest first. */
export interface Told { id: string; life: boolean; title: string; days: (Pick<Matter, "topic" | "project" | "words" | "to" | "title" | "outcome">)[] }

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
export const plain = (s: string): string => s.normalize("NFKC").toLowerCase().replace(/[\s\p{Pd}_·・]+/gu, "");
export const refOf = (life: boolean, name: string): string => (life ? "life:" : "work:") + plain(name);
/** Sums of money, and numbers that may be a phone, an account or a day. */
const AMOUNT = /[¥￥$€£]|\d\s*(?:万|亿|元|块|円|美元|usd|cny|rmb|eur|jpy)|\d{5,}|^[\d\s.,:%/年月日号-]+$/iu;
/** A word that may stand for something, or "": nobody's name, no sum, no number, nothing secret or private. */
export function wordOf(x: unknown, people: ReadonlySet<string> = new Set()): string {
  const w = clean(x, 24), p = plain(w);
  if (w.endsWith("…") || AMOUNT.test(w) || p.length < 2 || people.has(p)) return "";
  // A short name may be part of another word, a long one is hardly.
  for (const name of people) if (name.length >= (CJK.test(name) ? 3 : 5) && p.includes(name)) return "";
  return w;
}
/** Where the user's choices lead from here, or undefined where they do not want it. */
export function chosen(c: Choices, ref: string, name: string): { ref: string; name: string } | undefined {
  const circle = ref.slice(0, 5), seen = new Set<string>();
  while (!seen.has(ref)) {
    if (c.no[ref] !== undefined) return undefined;
    seen.add(ref);
    const to = c.to[ref];
    if (to) { name = to.name; ref = circle + plain(name); }
  }
  return { ref, name };
}
/** The choices with one more: another name (null takes both kinds of choice back), or not wanted at all. */
export function choose(c: Choices, ref: string, was: string, name: string | null | undefined): Choices {
  const to = { ...c.to }, no = { ...c.no };
  if (name === null) { delete to[ref]; delete no[ref]; }
  else if (name === undefined) no[ref] = was;
  // The other one was called like this before: now it is the other way round.
  else { const next = ref.slice(0, 5) + plain(name); if (next !== ref) delete to[next]; to[ref] = { name, was }; delete no[next]; }
  return { to, no };
}
interface Text { whole: string; plain: string }
const textOf = (s: string): Text => ({ whole: s.normalize("NFKC"), plain: plain(s) });
/** Stands it there as a word of its own? Chinese and Japanese have no spaces to go by. */
function finder(name: string): ((text: Text) => boolean) | undefined {
  const p = plain(name);
  if (CJK.test(p)) return (t) => t.plain.includes(p);
  if (p.length < 3) return undefined;
  const re = new RegExp("(?<![\\p{L}\\p{N}])" + name.normalize("NFKC").trim().split(/[\s\p{Pd}_·・]+/u).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[\\s\\p{Pd}_·・]*") + "(?![\\p{L}\\p{N}])", "iu");
  return (t) => re.test(t.whole);
}
/** What is in more of them than this tells nothing. */
const COMMON = 0.1, FEW = 12;
/** The words of each matter, each once and for its best reason. */
export function wordTies(all: readonly Told[], people: ReadonlySet<string>, c: Choices, cut: (matter: string, ref: string) => boolean = () => false): Map<string, WordTie[]> {
  type Seen = { kind: WordTie["kind"]; names: Map<string, number>; picked?: string; life: boolean; /** By matter. */ in: Map<string, { why: WordWhy; at: number }> };
  const known = new Map<string, Seen>(), parted = new Set<string>();
  const put = (t: Told, raw: unknown, why: WordWhy, at: number) => {
    const w = wordOf(raw, people), from = w && refOf(t.life, w), to = from ? chosen(c, from, w) : undefined;
    if (!to) return;
    if (cut(t.id, from) || cut(t.id, to.ref)) { parted.add(t.id + "\n" + to.ref); return; }
    let s = known.get(to.ref);
    if (!s) known.set(to.ref, s = { kind: "word", names: new Map(), life: t.life, in: new Map() });
    if (why === "project") s.kind = "project";
    if (c.to[from]) s.picked = to.name; else s.names.set(to.name, (s.names.get(to.name) ?? 0) + 1);
    const had = s.in.get(t.id);
    if (!had || at > had.at) s.in.set(t.id, { why: had?.why ?? why, at });
  };
  for (const t of all) {
    for (const d of t.days) put(t, d.topic, "topic", d.to);
    for (const d of t.days) for (const w of d.words ?? []) put(t, w, "given", d.to);
    if (!t.life) for (const d of t.days) put(t, d.project, "project", d.to);
  }
  const texts = all.map((t) => ({ t, titles: [...new Set([t.title, ...t.days.map((d) => d.title)])].map(textOf), days: t.days.map((d) => ({ to: d.to, text: textOf(d.outcome) })) }));
  const out = new Map<string, WordTie[]>(), size = { work: all.filter((t) => !t.life).length, life: all.filter((t) => t.life).length };
  for (const [ref, s] of known) {
    const name = s.picked ?? [...s.names].sort((a, b) => b[1] - a[1])[0]![0], most = Math.max(FEW, size[s.life ? "life" : "work"] * COMMON);
    if (s.in.size > most) continue;
    const said = new Map<string, { why: WordWhy; at: number }>(), finds = [name, ...s.names.keys()].flatMap((n) => finder(n) ?? []);
    for (const { t, titles, days } of texts) {
      if (t.life !== s.life || s.in.has(t.id) || parted.has(t.id + "\n" + ref) || cut(t.id, ref)) continue;
      const day = days.findLast((d) => finds.some((f) => f(d.text))), titled = titles.some((x) => finds.some((f) => f(x)));
      if (titled || day) said.set(t.id, { why: titled ? "titled" : "written", at: (titled ? t.days.at(-1)! : day!).to });
    }
    for (const [id, x] of [...s.in, ...(s.in.size + said.size > most ? [] : said)]) out.set(id, [...(out.get(id) ?? []), { kind: s.kind, ref, name, ...x }]);
  }
  return out;
}
/** The words used of late, those used most first, for the next report to call one thing the same. */
export function lately(matters: readonly Matter[], life: boolean, c: Choices, most = 40): string[] {
  const n = new Map<string, { name: string; n: number }>();
  for (const m of matters) if (m.life === life) for (const w of m.words ?? []) {
    const to = chosen(c, refOf(life, w), w);
    if (to) n.set(to.ref, { name: to.name, n: (n.get(to.ref)?.n ?? 0) + 1 });
  }
  return [...n.values()].sort((a, b) => b.n - a.n).slice(0, most).map((x) => x.name);
}
