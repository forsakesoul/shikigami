// A sentence about somebody that the user writes to themselves in Lark: "Gu Yan moved to Shanghai". It is noted when all of it is
// plain and about people who are known; anything else in that chat is left alone. What was noted is said there, with a way back.
import type { Locale } from "../../i18n.ts";
import type { Heard, People } from "./people-view.ts";
import { isMarked } from "../../mark.ts";
import { isMarkAnswer, markNote } from "./mark-say.ts";

const UNDO = /^(?:式神|shikigami)?[，,:： ]*(?:撤销|记错了|undo|取り消し|取り消す|deshacer)[。.!！]?$/i;
const words: Record<Locale, { noted: string; back: string; undone: string; ask: string; which: (name: string, nick: string) => string; what: Record<string, string>; near: [string, string]; until: (name: string) => string; rest: string }> = {
  zh: { noted: "已记下：", back: "不对就回「撤销」。", undone: "已撤销，刚才记的不算。", ask: "问一下：", which: (n, k) => "「" + k + "」是当面叫，还是跟别人提起时叫？回「私聊叫" + n + k + "」或「跟别人提起" + n + "我叫" + k + "」。", what: { call: "当面叫", mention: "跟别人提起叫", not: "不再叫", relation: "关系", title: "职位", city: "城市", near: "办公室", pron: "提到时用", account: "账号", away: "休假", back: "回来了" }, near: ["和你同一间", "和你不在一处"], until: (n) => n + " 休假到哪天？回「" + n + " 休假到 1月5日」这样就行。", rest: "这段时间会话不找 TA，落在里面的跟进顺延到 TA 回来。" },
  en: { noted: "Noted: ", back: "If that is wrong, reply “undo”.", undone: "Undone. The last note does not count.", ask: "A question: ", which: (n, k) => "Do you call them " + k + " to their face, or when speaking to others? Reply “To their face I call " + n + " " + k + "” or “To others I call " + n + " " + k + "”.", what: { call: "to their face", mention: "to others", not: "no longer", relation: "relation", title: "title", city: "city", near: "office", pron: "mentioned as", account: "account", away: "on leave", back: "is back" }, near: ["the same as yours", "not where you are"], until: (n) => "Until when is " + n + " on leave? Reply like “" + n + " is on leave until Jan 5”.", rest: "Sessions leave them alone until then, and follow-ups wait until they are back. " },
  ja: { noted: "記録しました：", back: "違うときは「取り消し」と返信してください。", undone: "取り消しました。", ask: "確認です：", which: (n, k) => "「" + k + "」は本人に対する呼び方ですか、他の人に話すときの呼び方ですか。「本人には" + n + "を" + k + "と呼ぶ」か「他の人には" + n + "を" + k + "と呼ぶ」と返信してください。", what: { call: "本人への呼び方", mention: "他の人に話すとき", not: "使わない", relation: "関係", title: "役職", city: "都市", near: "オフィス", pron: "話に出すとき", account: "アカウント", away: "休暇", back: "戻りました" }, near: ["あなたと同じ", "あなたとは別の場所"], until: (n) => n + " さんの休暇はいつまでですか。「" + n + "は1月5日まで休暇」のように返信してください。", rest: "その間セッションは連絡せず、フォローは復帰後に延ばします。" },
  es: { noted: "Anotado: ", back: "Si no es así, responde «deshacer».", undone: "Deshecho. Lo último anotado no cuenta.", ask: "Una pregunta: ", which: (n, k) => "¿Le llamas " + k + " a la cara o al hablar con otros? Responde «A la cara llamo a " + n + " " + k + "» o «Con otros llamo a " + n + " " + k + "».", what: { call: "a la cara", mention: "con otros", not: "ya no", relation: "relación", title: "cargo", city: "ciudad", near: "oficina", pron: "al mencionar", account: "cuenta", away: "de vacaciones", back: "ha vuelto" }, near: ["la misma que la tuya", "no donde tú"], until: (n) => "¿Hasta cuándo está " + n + " de vacaciones? Responde así: «" + n + " está de vacaciones hasta el 5 de enero».", rest: "Hasta entonces las sesiones no le escriben y los seguimientos esperan a que vuelva. " },
};
/** The text to answer with, or undefined where there is nothing to note. `last` is what the way back undoes. */
export function selfNote(people: People, text: string, lang: Locale, last?: string, groups: readonly { chat: string; name: string }[] = []): { say: string; undo?: string } | undefined {
  const s = text.trim(), W = words[lang];
  if (last !== undefined && UNDO.test(s)) return people.undo(last) ? { say: W.undone } : undefined;
  // One short line; longer ones are texts, lists or something that was forwarded.
  if (s === "" || s.length > 80 || s.includes("\n") || /[?？]\s*$/.test(s) || isMarkAnswer(s) || Object.values(words).some((w) => s.startsWith(w.noted) || s.startsWith(w.ask.trim()))) return undefined;
  const mark = markNote(people, groups, s.replace(/^(?:式神|shikigami)[，,:： ]*/i, ""), lang, () => isMarked({}));
  if (mark) return mark;
  const line0 = s.replace(/^(?:式神|shikigami)[，,:： ]*(?:记一下|记住|note that|remember that)?[，,:： ]*/i, ""), { noted, undo, which } = people.hear(line0, true);
  if (which && noted.length === 0) return { say: W.ask + W.which(which.name, which.text) };
  const whose = noted.length === 0 ? people.openLeave(line0) : undefined;
  if (whose !== undefined) return { say: W.ask + W.until(whose) };
  if (noted.length === 0 || undo === undefined) return undefined;
  const line = (h: Heard) => (h.name === "me" ? { zh: "你", en: "you", ja: "あなた", es: "tú" }[lang] : h.name) + " · " + (W.what[h.what] ?? h.what) + " " + (h.what === "near" ? W.near[h.text === "yes" ? 0 : 1] : h.text);
  return { say: W.noted + noted.map((h) => line(h).trimEnd()).join(lang === "zh" || lang === "ja" ? "；" : "; ") + (lang === "zh" || lang === "ja" ? "。" : ". ") + (noted.some((h) => h.what === "away") ? W.rest : "") + W.back, undo };
}
