// New Year greetings among those who wait for an answer. Told apart on this computer by their words, without an AI: whatever
// may be about something else stays where it was, since a request that is overlooked is worse than a greeting too many there.
import { cardOf, traitsIn } from "./lark/card.ts";
import type { Desk } from "./lark/oncall.ts";
import { apart, keyOf } from "./lark/people.ts";

const GREETING = /新年(?:快乐|好|安康|大吉|吉祥)|元旦(?:快乐|好|安康)|(?:春节|除夕|新春|新岁|过年|小年|元宵(?:节)?)(?:快乐|好|安康|大吉|吉祥|愉快)|恭喜发财|恭贺新|给[你您].{0,6}拜年|拜年[啦了]|(?:龙|蛇|马|羊|猴|鸡|狗|猪|鼠|牛|虎|兔)年(?:快乐|大吉|吉祥|安康|行大运)|新年快樂|新年好|春節快樂|元旦快樂|恭喜發財|happy (?:lunar |chinese )?new year|happy (?:20\d\d|spring festival)|happy new year's|season's greetings|あけまして|明けまして|謹賀新年|新年おめでとう|ハッピーニューイヤー|よいお年を|良いお年を|feliz (?:año|ano)|próspero año|prospero ano/iu;
const WISH = /新年|新的一年|元旦|春节|除夕|新春|新岁|拜年|过年|祝|愿|快乐|愉快|恭喜|恭贺|发财|安康|健康|平安|幸福|顺利|顺遂|如意|吉祥|大吉|兴隆|美满|团圆|步步高升|心想事成|阖家|合家|全家|家人|多多关照|感谢|谢谢|[龙蛇马羊猴鸡狗猪鼠牛虎兔]年|new year|wish|happy|happiness|health|joy|prosper|best|family|love|cheers|おめでとう|ございます|お願い|昨年|今年|本年|お世話|幸|良い|よい|feliz|año|salud|deseo|mejores|prosper|familia|éxito|abrazo/iu;
const MATTER = /[?？¿]|https?:|合同|报价|付款|转账|发票|文件|链接|会议|开会|上线|发版|对账|报告|方案|帮[我忙]|麻烦|请[你您]|发我|发给|给我|看一?下|回复我|确认|电话|能不能|可不可以|记得|别忘|明天|后天|今晚|下周|周[一二三四五六日天]|几点|\d+[点元块万千%]|\d[:：]\d|\b(?:contract|invoice|payment|meeting|deadline|file|please|could you|can you|send me|call me|tomorrow|tonight|monday|tuesday|wednesday|thursday|friday)\b|契約|請求|会議|明日|ください|確認|contrato|factura|reunión|mañana|por favor|puedes/iu;
/** Nothing but good wishes. */
export function greets(type: string, text: string): boolean {
  if ((type !== "text" && type !== "post") || text.length > 600 || !GREETING.test(text) || MATTER.test(text)) return false;
  const parts = text.replace(/\[[^\[\]\s]{1,12}\]/g, "").split(/[，,。.！!~～、;；:：\n]+/).map((x) => x.replace(/[^\p{L}\p{N}' ]/gu, "").trim()).filter(Boolean), other = parts.filter((x) => !WISH.test(x));
  // A name, a hello, or a line of verse among wishes.
  return other.every((x) => [...x].length <= 6 || (/^[\p{Script=Latin}' ]+$/u.test(x) && x.split(" ").length <= 3)) || parts.length - other.length >= 4;
}
/** What the letters say, without marks and faces. */
export const plainOf = (text: string): string => text.replace(/\[[^\[\]\s]{1,12}\]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** It reads as sent to many. Not sure, so it is only said, and left to the user. */
export const massy = (text: string): boolean => { const n = [...plainOf(text)].length; return n >= 80 || (n >= 36 && /[您你]?(?:和|及|与)[您你]?的?家人|阖家|合家|全家|and your family|y (?:a )?(?:tu|su) familia|ご家族/iu.test(text)); };

/** Two of them are nearly one sentence. */
export function alike(a: string, b: string): boolean {
  const pairs = (s: string) => { const c = [...plainOf(s)], out = new Map<string, number>(); for (let i = 1; i < c.length; i++) { const k = c[i - 1]! + c[i]!; out.set(k, (out.get(k) ?? 0) + 1); } return out; };
  const x = pairs(a), y = pairs(b), size = (m: Map<string, number>) => [...m.values()].reduce((s, n) => s + n, 0), all = size(x) + size(y);
  if (all === 0) return plainOf(a) === plainOf(b);
  let both = 0;
  for (const [k, n] of x) both += Math.min(n, y.get(k) ?? 0);
  return (2 * both) / all >= 0.75;
}

/** Before the usual rules for a draft: what is different about a greeting. */
export const greetingRules = (call: string | undefined, avoid?: string): string =>
  "What waits here is a New Year greeting, and the owner wants to answer it. A warm greeting back is enough of an answer: it need not give them anything else, and null is only right if they also ask for something. One or two short lines, as the owner writes to this person and as fits what they are to the owner: to somebody older or a client politely, to a friend lightly. Take up what they wished or what is known of the two, if something fits, rather than a set phrase that would do for anybody. No couplets, no rows of four-character wishes, no list of emoji. Make up nothing about them, their family or plans. Name the festival that they name. " +
  (call ? "The owner calls them " + JSON.stringify(call) + ": use that, once at most. " : "It is not noted what the owner calls them: use no name, title or form of address for them, and do not guess one from their account name. ") +
  (avoid ? "Somebody else already gets nearly this sentence, so write a different one: " + JSON.stringify(avoid) + ". " : "") + "\n";

/** What the user calls somebody to their face, if it is noted. Nobody guesses it. */
export function calledBy(main: Desk): (app: Desk["app"], peer: string | undefined) => string | undefined {
  const traits = traitsIn(main.db), notes = apart(main.db);
  return (app, peer) => { if (peer === undefined) return undefined; const k = keyOf(app, peer), call = app === "lark" ? cardOf(traits, k).call?.text : notes.find((n) => n.key === k && n.what === "call")?.text; return call || undefined; };
}
