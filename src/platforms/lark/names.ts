// What the user calls somebody: to them ("call"), and when speaking of them to others ("mention"). The second must never be
// written to the person themselves; whatever goes out is checked here, by code.
import type { Locale } from "../../i18n.ts";
import type { Trait } from "./card.ts";
import { clean, key } from "./duty.ts";

/** The user wants no nickname: the plain name. */
export const PLAIN = "-";
const HAN = /\p{Script=Han}/u, WIDE = /[^\x00-\u{24f}]/u;
export const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A Latin name is a word of its own, also right beside Chinese or Japanese: "找Nora吧". */
export const finds = (name: string, all = "") => new RegExp(WIDE.test(name) ? escaped(name) : "(?<![\\p{Script=Latin}\\p{N}])" + escaped(name) + "(?![\\p{Script=Latin}\\p{N}])", "iu" + all);
export const says = (text: string, name: string): boolean => name !== "" && finds(name).test(text);

/** Good enough for a nickname: short, no pronoun, nothing said in anger. */
export function nickname(raw: string): string | undefined {
  const s = clean(raw).replace(/^[@「『“"'‘]+|[」』”"'’,，。.!！?？~～:：]+$/gu, "").trim();
  if (key(s) === "" || s.length > 12 || (HAN.test(s) && s.length > 6) || /\d{3}/.test(s)) return undefined;
  if (/^(?:你|您|他|她|它|ta|我|大家|各位|哥|姐|兄弟|兄弟们|同学|同事|朋友|老板|领导|师傅|亲|亲爱的|宝|bro|dude|man|guys|sir|you|he|she|me|all|everyone|皆さん|あなた|君|tío|tía|todos)$/iu.test(s)) return undefined;
  return /[傻蠢笨猪狗滚贱屁]|垃圾|混蛋|王八|废物|白痴|变态|idiot|stupid|moron|asshole|jerk|バカ|馬鹿|アホ|クソ|imbécil|idiota/iu.test(s) ? undefined : s;
}
/** Could this nickname be made from that name? "小顾" and "顾工" from 顾言, "Kat" from Katrin Vale. */
export function fits(nick: string, name: string): boolean {
  const n = key(nick), full = key(name);
  if (n === "" || full === "") return false;
  if (!HAN.test(n)) return full.startsWith(n) || name.toLowerCase().split(/\s+/).some((w) => key(w).startsWith(n));
  const core = n.replace(/^[小老阿大]/u, "").replace(/(?:老师|经理|哥哥|姐姐|哥|姐|总|工|桑|董|さん|くん|ちゃん|君)$/u, "") || n;
  return core.length === 1 ? full.startsWith(core) || full.endsWith(core) : full.includes(core);
}

export interface Behind { formal: string; /** What to write instead. */ call?: string; names: string[] }
/** What must not be written to somebody: everything the user calls them only when speaking to others, however sure that is. */
export function behind(formal: string, calls: readonly string[], mentions: readonly string[], call?: string): Behind {
  const fine = [formal, ...calls, ...(call ? [call] : [])].map(key).filter(Boolean);
  return { formal, ...(call ? { call } : {}), names: [...new Set(mentions)].filter((m) => m !== PLAIN && key(m) !== "" && !fine.some((f) => f.includes(key(m)))).sort((a, b) => b.length - a.length) };
}
export const slips = (text: string, b: Behind | undefined): string[] => b?.names.filter((n) => says(text, n)) ?? [];
/** The same text with what they may read in its place. */
export const corrected = (text: string, b: Behind | undefined): string => slips(text, b).reduce((t, n) => t.replace(finds(n, "g"), () => b!.call ?? b!.formal), text);
export function behindIn(traits: readonly Trait[], who: string, call?: string): Behind | undefined {
  const mine = traits.filter((t) => t.who === who), of = (what: Trait["what"]) => mine.filter((t) => t.what === what && t.state !== "no" && !(what === "call" && t.state === "old")).map((t) => t.text);
  const mentions = of("mention");
  return mentions.length === 0 ? undefined : behind([...mine].sort((a, b) => b.last - a.last)[0]!.name, of("call").filter((c) => c !== PLAIN), mentions, call);
}
/** Whom a nickname means. It only helps to recognise people, so what others call them counts too. */
export function meant(traits: readonly Trait[], nick: string): string[] {
  const k = key(nick);
  return k === "" ? [] : [...new Set(traits.filter((t) => (t.what === "call" || t.what === "mention" || t.what === "aka") && t.state !== "no" && (t.by === "said" || t.seen >= 2) && key(t.text) === k).map((t) => t.who))];
}

export function slipText(lang: Locale, b: Behind, hits: readonly string[]): string {
  const bad = hits.join(", "), good = b.call ?? b.formal;
  return {
    zh: "shikigami lark: 没发出去。「" + bad + "」是用户跟别人提起 " + b.formal + " 时的叫法，不能对本人用。改成「" + good + "」或者不带称呼，再发。",
    en: "shikigami lark: not sent. \"" + bad + "\" is what the user calls " + b.formal + " when speaking to others, never to them. Write \"" + good + "\" or no name, then send again.",
    ja: "shikigami lark: 送信していません。「" + bad + "」はユーザーが他の人に " + b.formal + " のことを話すときの呼び方で、本人には使えません。「" + good + "」にするか、呼びかけを省いてください。",
    es: "shikigami lark: no se envió. «" + bad + "» es como el usuario llama a " + b.formal + " al hablar con otros, nunca a la cara. Escribe «" + good + "» o ningún nombre y vuelve a enviar.",
  }[lang];
}

export interface Named { what: "call" | "mention" | "not"; nick: string; /** The words that name the person, or none: whoever was named before. */ who: string }
const FACE = /私聊|私下(?:里)?|当着?面|面对面|对(?:他|她|ta)?本人|单聊|直接/iu, BACK = /(?:跟|和|对|与|在)(?:别人|其他人|同事们?|大家|其他同事)(?:之间|面前)?(?:说|聊|提)?(?:起|到)?|同事(?:之间|面前)|背后|提起|提到|在?群里/iu;
const FILLER = /我|他|她|(?<![a-z])ta(?![a-z])|以后|平时|一般|现在|都|会|就|的时候|时候|时|也|则/giu;
/** What follows "叫" where somebody is asked to do something, not named. */
const ERRAND = /^(?:我|了|过|着|来|去|帮|把|给|明天|后天|今天|今晚|一起|等|做|看|发|改|车|外卖|人|到|上|下|出|回|开|买|吃|喝|早点|晚点|快点|先)/u;
type Naming = Omit<Named, "what"> & { what?: Named["what"] };
/** "顾言我叫他小顾，私聊叫顾老师", "别叫他小顾", "I call Katrin Kat". Undefined where it is not about that; a scene that is not said is undefined in `what`.
 *  `loose`: "顾言叫他小顾" counts too, which may also be somebody sending for somebody. */
export function namings(s: string, known: (words: string) => string | undefined, loose = false): { list: Naming[] } | undefined {
  /** Name and nickname stand side by side: the longest name that is known ends the first. */
  const apart = (text: string, what?: Named["what"]) => {
    const words = text.trim().split(/\s+/);
    for (let i = words.length - 1; i > 0; i--) {
      const who = words.slice(0, i).join(" "), nick = nickname(words.slice(i).join(" "));
      if (known(who) && nick) return { list: [{ who, nick, ...(what ? { what } : {}) }] };
    }
    return undefined;
  };
  const line = s.trim();
  const en = /^(?:(to (?:his|her|their) face|in (?:direct|private) chats?|to (?:others|colleagues)|behind (?:his|her|their) back),?\s+)?(?:i\s+call|(don['’]t\s+call))\s+(.+?)[.!]?$/iu.exec(line);
  if (en) return apart(en[3]!, en[2] ? "not" : en[1] ? (/face|direct|private/i.test(en[1]) ? "call" : "mention") : undefined);
  const es = /^(?:(a la cara|en privado|con (?:otros|los demás)|a sus espaldas),?\s+)?(?:(?:l[eoa]\s+)?llamo\s+a|(no\s+(?:l[eoa]\s+)?llames\s+a))\s+(.+?)[.!]?$/iu.exec(line);
  if (es) return apart(es[3]!, es[2] ? "not" : es[1] ? (/cara|privado/i.test(es[1]) ? "call" : "mention") : undefined);
  const ja = /^(?:(本人(?:に|の前で)は|直接は|(?:他の人|ほかの人|同僚)(?:に|の前で)は|陰では)、?\s*)?(.+?)(?:のこと)?を\s*(.+?)と(?:(?:呼ぶ|呼びます|呼んで(?:い)?(?:る|ます))|(呼ばないで(?:ください)?))[。.!！]?$/u.exec(line);
  if (ja) {
    const who = ja[2]!.trim(), nick = nickname(ja[3]!), what = ja[4] ? "not" as const : ja[1] ? (/^(?:本人|直接)/.test(ja[1]) ? "call" as const : "mention" as const) : undefined;
    return known(who) && nick ? { list: [{ who, nick, ...(what ? { what } : {}) }] } : undefined;
  }
  const list: Naming[] = [], CALLS = /^(.*?)(别|不要|不准|不)?(?:再)?叫(?:他|她|ta(?![a-z]))?\s*(.+)$/iu;
  const sceneOf = (x: string) => (FACE.test(x) ? "call" as const : BACK.test(x) ? "mention" as const : undefined);
  const bare = (x: string) => x.replace(new RegExp(FACE.source, "giu"), "").replace(new RegExp(BACK.source, "giu"), "").replace(FILLER, "").replace(/^\s*的|的\s*$/u, "").trim();
  const parts = line.replace(/[。.!！]+$/u, "").split(/[，,、；;]|但是|不过|可是|但(?=\s*(?:私|当|面|单|跟|和|对|与|在|我))/u).map((x) => x.trim()).filter(Boolean);
  let subject = "", scene: "call" | "mention" | undefined;
  for (const [i, part] of parts.entries()) {
    const m = CALLS.exec(part);
    if (!m) {
      const what = sceneOf(part), last = list.at(-1);
      if (what && bare(part) === "") { // "和同事之间" on its own: for the name after it if that has no scene, else for the one before
        const next = CALLS.exec(parts[i + 1] ?? "");
        if (last && last.what === undefined && !(next && !next[2] && sceneOf(next[1]!) === undefined)) last.what = what; else scene = what;
        continue;
      }
      if (!last && known(part)) { subject = part; continue; } // "顾言，我叫他小顾"
      return undefined;
    }
    const before = m[1]!, what = m[2] ? "not" as const : sceneOf(before) ?? scene;
    scene = undefined;
    let who = bare(before), rest = m[3]!.trim();
    if (what === undefined && !/我|以后|平时|一般/u.test(before) && list.length === 0 && !(loose && /叫(?:他|她|ta(?![a-z]))/iu.test(part))) return undefined; // "顾言叫车了"
    if (who !== "" && !known(who)) return undefined;
    if (who === "") for (let n = rest.length - 1; n >= 2; n--) if (known(rest.slice(0, n))) { who = rest.slice(0, n); break; }
    if (who !== "" && rest.startsWith(who)) rest = rest.slice(who.length).replace(/^\s*(?:叫|为|做)?\s*/u, "");
    rest = rest.replace(/(?:就行|就好|就可以|好了|吧|了|的)$/u, "");
    if (ERRAND.test(rest)) return undefined;
    const nick = nickname(rest);
    if (nick === undefined) return undefined;
    list.push({ who: who || list.at(-1)?.who || subject, nick, ...(what ? { what } : {}) });
  }
  if (list.length === 0) return undefined;
  // Two names, one of them with its scene: the other is for the other one.
  if (list.length === 2 && list[0]!.who === list[1]!.who) for (const [a, b] of [[list[0]!, list[1]!], [list[1]!, list[0]!]] as const) if (a.what === undefined && b.what !== undefined && b.what !== "not") a.what = b.what === "call" ? "mention" : "call";
  return { list };
}
