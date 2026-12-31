// A session let more out than before: the user is told once, and can take it back in the app.
import { looser, noteTold, type Rule, type Value } from "../../origin.ts";
import type { Locale } from "../../i18n.ts";
import { tell } from "./notify.ts";
import type { Desk } from "./oncall.ts";

type Said = { title: string; limit: (from: Value, to: Value) => string; mark: string; how: string };
const most = (none: string, some: (n: Value) => string) => (n: Value) => (n === null ? none : some(n));
const words: Record<Locale, Said> = (() => {
  const zh = most("不限", (n) => n + " 条"), en = most("no limit", (n) => String(n)), ja = most("無制限", (n) => n + " 件"), es = most("sin límite", (n) => String(n));
  return {
    zh: { title: "会话放宽了一条规则", limit: (a, b) => "每小时最多发几条，从" + (a === null ? "" : " ") + zh(a) + "改成" + (b === null ? "" : " ") + zh(b) + "。", mark: "AI 发的消息，从带标记改成不带。", how: "可以在总览里撤掉。" },
    en: { title: "A session loosened a rule", limit: (a, b) => "Messages an hour: from " + en(a) + " to " + en(b) + ".", mark: "What an AI sends no longer says so.", how: "You can take it back in the Overview." },
    ja: { title: "セッションがルールをゆるめました", limit: (a, b) => "1 時間の送信数を " + ja(a) + " から " + ja(b) + " に変えました。", mark: "AI が送るメッセージに印が付かなくなりました。", how: "概要で取り消せます。" },
    es: { title: "Una sesión relajó una regla", limit: (a, b) => "Mensajes por hora: de " + es(a) + " a " + es(b) + ".", mark: "Lo que envía una IA ya no lo indica.", how: "Puedes deshacerlo en el Resumen." },
  };
})();

/** One look of the service. `now`: what holds in the chat at this moment. Only what still holds is worth a word. */
export async function tellLooser(desk: Desk, lang: Locale, now: (rule: Rule, chat: string) => Value | undefined, env: NodeJS.ProcessEnv = process.env): Promise<void> {
  for (const x of looser(env)) {
    if (x.told || now(x.rule, x.chat) !== x.now) continue;
    const w = words[lang], body = (x.rule === "mark" ? w.mark : w.limit(x.looser.from, x.looser.to)) + (lang === "zh" || lang === "ja" ? "" : " ") + w.how;
    noteTold(x.rule, x.chat, env);
    await tell(desk, body, { tier: "fyi", id: "looser:" + x.rule + ":" + x.chat + ":" + x.at, title: w.title, body, group: "chat:" + x.chat, open: { page: "home" } }).catch(() => {});
  }
}
