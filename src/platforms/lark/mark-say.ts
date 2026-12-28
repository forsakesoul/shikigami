// "Put the AI mark on what you send", "no mark for Gu Yan": the setting of src/mark.ts, changed by a note to oneself.
//
// A sentence counts only when all of it is about the mark. Names are looked for among people and groups that are known,
// so that a word of the sentence is never taken for one.
import type { Locale } from "../../i18n.ts";
import type { People } from "./people-view.ts";

type To = boolean | null;
const MARK = String.raw`(?:AI\s*(?:的\s*)?(?:代发|发送|发的)?\s*(?:标记|标注|标识|记号)|代发\s*(?:标记|标注))`;
const NO = String.raw`(?:不用|不要|不必|别|不|无需)(?:再)?(?:带|加|标)(?:上)?|去掉|取消|关掉|关闭`, YES = String.raw`(?:要)?(?:带|加|标|打)(?:上)?|打开|开启`;
const END = String.raw`(?:了|吧|啊)?$`, FROM = String.raw`^(?:以后|今后|之后|从现在(?:开始|起)?)?[，,\s]*`;
const SENT = String.raw`(?:你|AI|式神)?(?:都)?(?:替我|帮我|给我)?(?:发|回)?(?:出去)?(?:的)?(?:消息|信息|飞书|微信)?(?:时|的时候|里|前面)?\s*(?:都|全部|一律|也|请)*\s*`;
const enMark = String.raw`(?:the\s+|an?\s+|any\s+)?AI (?:mark|label|tag)s?`, jaMark = "AI\\s*(?:の)?(?:代理送信)?\\s*(?:の)?(?:印|マーク|ラベル|表示)", esMark = "(?:la )?marca de (?:la )?IA";
const r = (s: string) => new RegExp(s, "iu");
/** \0 stands for the name. */
const ALL: [RegExp, To][] = [
  [r(FROM + SENT + "(?:" + NO + ")\\s*(?:个|一个)?\\s*" + MARK + END), false], [r(FROM + SENT + "(?:" + YES + ")\\s*(?:个|一个)?\\s*" + MARK + END), true],
  [r(FROM + "(?:把)?\\s*" + MARK + "\\s*(?:都)?(?:" + NO + ")" + END), false], [r(FROM + "(?:把)?\\s*" + MARK + "\\s*(?:都)?(?:" + YES + ")" + END), true],
  [r("^(?:please\\s+)?(?:don['’]?t|do not|stop|no longer)\\s+(?:put(?:ting)?|add(?:ing)?|us(?:e|ing))\\s+" + enMark + "(?:\\s+(?:to|on|in)\\s+(?:my |the |your )?messages)?$"), false], [r("^(?:from now on,?\\s+)?(?:please\\s+)?(?:put|add|use)\\s+" + enMark + "(?:\\s+(?:to|on|in)\\s+(?:my |the |your )?messages)?$"), true],
  [r("^(?:今後|これから)?(?:の)?(?:メッセージ|送信)?(?:に|には|は)?\\s*" + jaMark + "(?:を|は)?(?:付け|つけ)(?:ないで|なくていい)(?:ください|です)?$"), false], [r("^(?:今後|これから)?(?:の)?(?:メッセージ|送信)?(?:に|には|は)?\\s*" + jaMark + "を(?:付けて|つけて)(?:ください)?$"), true],
  [r("^(?:no pongas|quita|sin)\\s+" + esMark + "(?:\\s+(?:en|a|de)\\s+(?:los |mis )?mensajes)?$"), false], [r("^(?:pon|añade)\\s+" + esMark + "(?:\\s+(?:en|a)\\s+(?:los |mis )?mensajes)?$"), true],
];
const TO = String.raw`(?:跟|给|对|和|与|发给|在)`, THERE = String.raw`\s*(?:群里|这个群里?|群|那边|里)?\s*(?:说话|发消息|发的消息|发的|回消息|聊天|聊)?(?:时|的时候)?\s*(?:都|就|也)*\s*`;
const ONE: [RegExp, To][] = [
  [r(FROM + TO + "\\s*\0" + THERE + "(?:" + NO + ")\\s*(?:个|一个)?\\s*(?:" + MARK + ")?" + END), false], [r(FROM + TO + "\\s*\0" + THERE + "(?:" + YES + ")\\s*(?:个|一个)?\\s*" + MARK + END), true],
  [r(FROM + "\0" + THERE + "(?:" + NO + ")\\s*" + MARK + END), false], [r(FROM + "\0" + THERE + "(?:" + YES + ")\\s*" + MARK + END), true],
  [r(FROM + TO + "?\\s*\0\\s*(?:的)?\\s*" + MARK + "\\s*(?:跟随|按照?|照|用)\\s*(?:总|默认|统一)(?:的)?设置" + END), null],
  [r("^(?:no|don['’]?t (?:put|add|use))\\s+" + enMark + "\\s+(?:for|to|with|in)\\s+\0$"), false], [r("^(?:put|add|use)\\s+" + enMark + "\\s+(?:for|to|with|in)\\s+\0$"), true], [r("^" + enMark + "\\s+(?:for|in)\\s+\0\\s+as (?:usual|for (?:all|everybody))$"), null],
  [r("^\0(?:さん)?(?:には|に|では|は)\\s*" + jaMark + "(?:を|は)?(?:付け|つけ)(?:ないで|なくていい)(?:ください|です)?$"), false], [r("^\0(?:さん)?(?:には|に|では|は)\\s*" + jaMark + "を(?:付けて|つけて)(?:ください)?$"), true], [r("^\0(?:さん)?の\\s*" + jaMark + "は全体の設定(?:で|に従って)(?:ください)?$"), null],
  [r("^(?:sin|no pongas|quita)\\s+" + esMark + "\\s+(?:para|a|con|en)\\s+\0$"), false], [r("^(?:pon|añade)\\s+" + esMark + "\\s+(?:para|a|con|en)\\s+\0$"), true], [r("^" + esMark + "\\s+(?:para|en)\\s+\0\\s+como en el ajuste general$"), null],
];
const words: Record<Locale, { all: (on: boolean) => string; one: (n: string, on: To, general: boolean) => string; who: string; several: (n: string) => string; back: string }> = {
  zh: { all: (on) => (on ? "已改：以后替你发的消息，前面带「[AI 代发]」。单独设过的人和群照旧。" : "已改：以后替你发的消息不带 AI 标记。单独设过的人和群照旧。"), one: (n, on, g) => "已改：发给「" + n + "」的消息" + (on === null ? "跟随总设置，现在" + (g ? "带" : "不带") + " AI 标记。" : on ? "带「[AI 代发]」。" : "不带 AI 标记。"), who: "没认出是哪个人或群，没改。名字要写全。", several: (n) => "有好几个「" + n + "」，没改。请在电脑上的人脉页里改。", back: "不对就回「撤销」。" },
  en: { all: (on) => (on ? "Changed: messages sent for you now start with “[sent by AI]”. " : "Changed: messages sent for you carry no AI mark. ") + "People and groups with their own setting keep it. ", one: (n, on, g) => "Changed: messages to " + n + (on === null ? " follow the general setting, now " + (g ? "with" : "without") + " the AI mark. " : on ? " start with “[sent by AI]”. " : " carry no AI mark. "), who: "I do not know that person or group, so nothing changed. Write the full name.", several: (n) => "There are several called " + n + ", so nothing changed. Set it on the People page of the app.", back: "If that is wrong, reply “undo”." },
  ja: { all: (on) => (on ? "変更しました：代わりに送るメッセージの先頭に AI の印を付けます。" : "変更しました：代わりに送るメッセージに AI の印を付けません。") + "個別に設定した人とグループはそのままです。", one: (n, on, g) => "変更しました：" + n + " へのメッセージは" + (on === null ? "全体の設定に従います（今は印" + (g ? "あり" : "なし") + "）。" : on ? "AI の印を付けます。" : "AI の印を付けません。"), who: "その人やグループが見つからないので、変更していません。名前を正確に書いてください。", several: (n) => n + " が複数いるので、変更していません。アプリの人物ページで設定してください。", back: "違うときは「取り消し」と返信してください。" },
  es: { all: (on) => (on ? "Cambiado: los mensajes que envío por ti empiezan por una marca de IA. " : "Cambiado: los mensajes que envío por ti no llevan marca de IA. ") + "Las personas y grupos con ajuste propio lo conservan. ", one: (n, on, g) => "Cambiado: los mensajes a " + n + (on === null ? " siguen el ajuste general, ahora " + (g ? "con" : "sin") + " marca. " : on ? " llevan marca de IA. " : " no llevan marca de IA. "), who: "No conozco a esa persona o grupo y no he cambiado nada. Escribe el nombre completo.", several: (n) => "Hay varios que se llaman " + n + " y no he cambiado nada. Ajústalo en la página de personas de la app.", back: "Si no es así, responde «deshacer»." },
};
const HAS = r(MARK + "|" + enMark + "|" + jaMark + "|" + esMark);

export function markNote(people: Pick<People, "mark" | "known" | "called">, groups: readonly { chat: string; name: string }[], text: string, lang: Locale, general: () => boolean): { say: string; undo?: string } | undefined {
  const s = text.replace(/[。.!！]+$/u, "").trim(), W = words[lang];
  const all = ALL.find(([re]) => re.test(s));
  if (all) return { undo: people.mark("all", "", all[1]).undo, say: W.all(all[1] === true) + W.back };
  const names = [...new Set([...people.called(), ...groups.map((g) => g.name)])].filter((n) => n.trim().length >= 2 && s.toLowerCase().includes(n.toLowerCase())).sort((a, b) => b.length - a.length);
  for (const name of names) {
    const at = s.toLowerCase().indexOf(name.toLowerCase()), hit = ONE.find(([re]) => re.test(s.slice(0, at) + "\0" + s.slice(at + name.length)));
    if (!hit) continue;
    const who = people.known(name), here = groups.filter((g) => g.name === name);
    if (who === "several" || here.length + (who ? 1 : 0) !== 1) return { say: W.several(name) };
    const { undo } = who ? people.mark("people", who.key, hit[1]) : people.mark("chats", here[0]!.chat, hit[1]);
    return { undo, say: W.one(name, hit[1], general()) + W.back };
  }
  // It names the mark and somebody, and nobody of that name is known.
  const shape = ONE.some(([re]) => new RegExp(re.source.replace("\0", "(.{1,30}?)"), "iu").test(s));
  return HAS.test(s) && shape ? { say: W.who } : undefined;
}
/** Is this one of the answers above? They are in the same chat. */
export const isMarkAnswer = (text: string): boolean => /^(?:已改：|Changed: |変更しました：|Cambiado: )/.test(text) || Object.values(words).some((w) => text === w.who || text.endsWith(w.several("").slice(-12)));
