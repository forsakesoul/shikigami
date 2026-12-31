// Which chat, person or app a name of the user means: "wechat use" is the group "wechat-use 官方群".
import { APPS, CHAT_APPS, type ChatApp } from "../i18n.ts";

/** What else people call the apps. */
const ALSO: Record<ChatApp, string[]> = { lark: ["feishu"], wechat: ["weixin"], dingtalk: ["dingding", "釘釘"], slack: [], telegram: ["tg", "电报", "テレグラム"], whatsapp: ["ワッツアップ"] };
const called = CHAT_APPS.flatMap((app) => [...new Set([app, ...Object.values(APPS[app]), ...ALSO[app]].map((n) => n.toLowerCase()))].map((n) => ({ app, n }))).sort((a, b) => b.n.length - a.n.length);
const appOf = (n: string): ChatApp | undefined => called.find((c) => c.n === n.toLowerCase())?.app;

/** Without case, accents, spaces and signs. */
export const bare = (s: string): string => s.normalize("NFKC").toLowerCase().normalize("NFD").replace(/([a-z])\p{M}+/gu, "$1").normalize("NFC").replace(/[^\p{L}\p{N}]/gu, "");
/** And with an app called the same in every language. Not by names so short that they are part of other words. */
const same = (s: string): string => called.reduce((t, c) => (c.n.length > 2 || /\P{ASCII}/u.test(c.n) ? t.replaceAll(c.n, c.app) : t), bare(s));
const key = (s: string): string => { const k = same(s); return k.replace(/^(?:群聊|群)|(?:群聊?|さん|くん|ちゃん|様|group|chat|grupo)$/g, "") || k; };
/** Those with just this name, else those that have it in theirs, else those that have each word of it. */
export function like<T>(all: readonly T[], who: string, names: (t: T) => readonly string[]): T[] {
  const w = key(who), words = who.normalize("NFKC").split(/[^\p{L}\p{N}]+|(?<=\p{Script=Han})(?=[a-z\d])|(?<=[a-z\d])(?=\p{Script=Han})/iu).map(key).filter(Boolean);
  if (w === "") return all.filter((t) => names(t).some((n) => n.includes(who.trim())));
  for (const fits of [(n: string) => key(n) === w, (n: string) => same(n).includes(w), (n: string) => words.length > 1 && words.every((x) => same(n).includes(x))]) {
    const got = all.filter((t) => names(t).some(fits));
    if (got.length > 0) return got;
  }
  return [];
}

const A = "(" + called.map((c) => c.n).join("|") + ")";
const ALONE = new RegExp("^" + A + "(?:这边|那边|里面?|上面?)?$", "iu"), FIRST = new RegExp("^" + A + "(?:里面?|上面?)?(?:的|の)\\s*(.+)$", "iu"), LAST = new RegExp("^(.+?)(?:\\s*(?:的|の)\\s*|\\s+(?:on|in|en)\\s+)" + A + "(?:群|里面?|上面?)?$", "iu");
/** "the X group on Telegram": a name, and the app where it is. */
export function placed(text: string): { who: string; app?: ChatApp } {
  const t = text.trim(), alone = ALONE.exec(t), first = FIRST.exec(t), last = LAST.exec(t);
  if (alone) return { who: "", app: appOf(alone[1]!)! };
  if (last) return { who: last[1]!, app: appOf(last[2]!)! };
  return first ? { who: first[2]!, app: appOf(first[1]!)! } : { who: t };
}
/** Whether an app is named in what was typed. */
export const says = (typed: string, app: ChatApp): boolean => called.some((c) => c.app === app && typed.toLowerCase().includes(c.n));
