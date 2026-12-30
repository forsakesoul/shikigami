import { spawnSync } from "node:child_process";

/** The languages of everything people read. Text is a Record<Locale, …>, so a missing one does not compile. */
export const LOCALES = ["en", "zh", "ja", "es"] as const;
export type Locale = (typeof LOCALES)[number];

/** The language of "zh-Hans-CN", "ja_JP.UTF-8" or "es"; undefined for one we do not write. */
const known = (tag: string): Locale | undefined => LOCALES.find((l) => new RegExp("^" + l + "(?![a-z])", "i").test(tag));

/**
 * The one place that decides the language: SHIKIGAMI_LANG, then OCS_LANG, then the locale, then the system language
 * of a Mac or of Windows, then English. A language we do not write is English too.
 * macOS terminals set LANG=en_US whatever language the system runs in, so an English LANG alone decides nothing there.
 */
export function detectLang(env: NodeJS.ProcessEnv = process.env, system: () => string = systemLanguage): Locale {
  const set = env.SHIKIGAMI_LANG || env.OCS_LANG || env.LC_ALL || env.LC_MESSAGES;
  if (set && !/^(?:C|POSIX)(?:\.|$)/.test(set)) return known(set) ?? "en";
  const lang = env.LANG || "";
  if (lang !== "" && !/^(?:en|C|POSIX)(?![a-z])/i.test(lang)) return known(lang) ?? "en";
  return known(system()) ?? "en";
}

let asked: string | undefined;
/** Asked only when nothing else decided, and once per process: it takes some milliseconds. */
function systemLanguage(): string {
  if (process.platform === "win32") return Intl.DateTimeFormat().resolvedOptions().locale;
  if (process.platform !== "darwin") return "";
  return (asked ??= /[A-Za-z][\w-]*/.exec(spawnSync("/usr/bin/defaults", ["read", "-g", "AppleLanguages"], { encoding: "utf8", timeout: 2000 }).stdout ?? "")?.[0] ?? "");
}

/** Instructions to agents exist in two languages; everybody else's agents get English. */
export type PromptLocale = "en" | "zh";
export const promptLocale = (lang: Locale): PromptLocale => (lang === "zh" ? "zh" : "en");

/** What the chat apps are called. */
export const APPS = {
  lark: { en: "Lark", zh: "飞书", ja: "Lark", es: "Lark" },
  wechat: { en: "WeChat", zh: "微信", ja: "WeChat", es: "WeChat" },
  dingtalk: { en: "DingTalk", zh: "钉钉", ja: "DingTalk", es: "DingTalk" },
  slack: { en: "Slack", zh: "Slack", ja: "Slack", es: "Slack" },
  telegram: { en: "Telegram", zh: "Telegram", ja: "Telegram", es: "Telegram" },
  whatsapp: { en: "WhatsApp", zh: "WhatsApp", ja: "WhatsApp", es: "WhatsApp" },
} satisfies Record<string, Record<Locale, string>>;
/** Behind the name of an app that has not been proven with a real account. */
export const TRYOUT: Partial<Record<keyof typeof APPS, Record<Locale, string>>> = { dingtalk: { en: " (beta)", zh: "（试用）", ja: "（試用版）", es: " (beta)" }, slack: { en: " (beta)", zh: "（试用）", ja: "（試用版）", es: " (beta)" },
  telegram: { en: " (beta)", zh: "（试用）", ja: "（試用版）", es: " (beta)" }, whatsapp: { en: " (beta)", zh: "（试用）", ja: "（試用版）", es: " (beta)" } };
/** The chat apps that on-call can answer in. One more starts here; the type check then names what else it needs. */
export type ChatApp = keyof typeof APPS;
export const CHAT_APPS = Object.keys(APPS) as ChatApp[];
export const isChatApp = (x: string): x is ChatApp => Object.hasOwn(APPS, x);
/** The app somebody named; what is not known counts as Lark, as it did when there was nothing else. */
export const chatApp = (x: unknown): ChatApp => CHAT_APPS.find((a) => a === x) ?? "lark";

/** The language on-call last heard from its user, or the one of this computer. */
export const localeOf = (saved: unknown): Locale => LOCALES.find((l) => l === saved) ?? detectLang();
