// A sentence about somebody that the user writes to themselves in Lark: "Gu Yan moved to Shanghai". It is noted when all of it is
// plain and about people who are known; anything else in that chat is left alone. What was noted is said there, with a way back.
import type { Locale } from "../../i18n.ts";
import type { Heard, People } from "./people-view.ts";

const UNDO = /^(?:式神|shikigami)?[，,:： ]*(?:撤销|记错了|undo|取り消し|取り消す|deshacer)[。.!！]?$/i;
const words: Record<Locale, { noted: string; back: string; undone: string; what: Record<string, string>; near: [string, string] }> = {
  zh: { noted: "已记下：", back: "不对就回「撤销」。", undone: "已撤销，刚才记的不算。", what: { relation: "关系", title: "职位", city: "城市", near: "办公室", account: "账号" }, near: ["和你同一间", "和你不在一处"] },
  en: { noted: "Noted: ", back: "If that is wrong, reply “undo”.", undone: "Undone. The last note does not count.", what: { relation: "relation", title: "title", city: "city", near: "office", account: "account" }, near: ["the same as yours", "not where you are"] },
  ja: { noted: "記録しました：", back: "違うときは「取り消し」と返信してください。", undone: "取り消しました。", what: { relation: "関係", title: "役職", city: "都市", near: "オフィス", account: "アカウント" }, near: ["あなたと同じ", "あなたとは別の場所"] },
  es: { noted: "Anotado: ", back: "Si no es así, responde «deshacer».", undone: "Deshecho. Lo último anotado no cuenta.", what: { relation: "relación", title: "cargo", city: "ciudad", near: "oficina", account: "cuenta" }, near: ["la misma que la tuya", "no donde tú"] },
};
/** The text to answer with, or undefined where there is nothing to note. `last` is what the way back undoes. */
export function selfNote(people: People, text: string, lang: Locale, last?: string): { say: string; undo?: string } | undefined {
  const s = text.trim(), W = words[lang];
  if (last !== undefined && UNDO.test(s)) return people.undo(last) ? { say: W.undone } : undefined;
  // One short line; longer ones are texts, lists or something that was forwarded.
  if (s === "" || s.length > 80 || s.includes("\n") || /[?？]\s*$/.test(s) || Object.values(words).some((w) => s.startsWith(w.noted))) return undefined;
  const { noted, undo } = people.hear(s.replace(/^(?:式神|shikigami)[，,:： ]*(?:记一下|记住|note that|remember that)?[，,:： ]*/i, ""), true);
  if (noted.length === 0 || undo === undefined) return undefined;
  const line = (h: Heard) => (h.name === "me" ? { zh: "你", en: "you", ja: "あなた", es: "tú" }[lang] : h.name) + " · " + (W.what[h.what] ?? h.what) + " " + (h.what === "near" ? W.near[h.text === "yes" ? 0 : 1] : h.text);
  return { say: W.noted + noted.map(line).join(lang === "zh" || lang === "ja" ? "；" : "; ") + (lang === "zh" || lang === "ja" ? "。" : ". ") + W.back, undo };
}
