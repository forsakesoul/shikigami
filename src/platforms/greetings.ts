// New Year greetings among those who wait for an answer. Told apart on this computer by their words, without an AI: whatever
// may be about something else stays where it was, since a request that is overlooked is worse than a greeting too many there.
import { cardOf, traitsIn } from "./lark/card.ts";
import type { Desk } from "./lark/oncall.ts";
import { apart, keyOf } from "./lark/people.ts";

const GREETING = /新年(?:快乐|好|安康|大吉|吉祥)|元旦(?:快乐|好|安康)|(?:春节|除夕|新春|新岁|过年|小年|元宵(?:节)?)(?:快乐|好|安康|大吉|吉祥|愉快)|恭喜发财|恭贺新|拜年|新的一年|辞旧迎新|岁序更替|[龙蛇马羊猴鸡狗猪鼠牛虎兔]年(?:快乐|大吉|吉祥|安康)|happy (?:lunar |chinese )?new year|happy (?:20\d\d|spring festival)|season's greetings|あけまして|明けまして|謹賀新年|新年おめでとう|よいお年を|良いお年を|feliz (?:año|ano)|próspero año|prospero ano/iu;
const SIMPLE: Record<string, string> = { 樂: "乐", 體: "体", 萬: "万", 順: "顺", 發: "发", 財: "财", 興: "兴", 歲: "岁", 闔: "阖", 節: "节", 過: "过", 龍: "龙", 馬: "马", 雞: "鸡", 豬: "猪", 團: "团", 圓: "圆", 長: "长", 運: "运", 誠: "诚", 謝: "谢", 祿: "禄", 業: "业", 進: "进", 來: "来", 們: "们", 個: "个", 給: "给", 願: "愿", 開: "开", 媽: "妈" };
/** One spelling for what looks different and is the same. */
const evened = (text: string): string => text.normalize("NFKC").replace(/\p{Script=Han}/gu, (c) => SIMPLE[c] ?? c).replace(/[’‘]/g, "'").toLowerCase();
/** Good wishes for the new year are in it, whatever else is. */
export const wishes = (type: string, text: string): boolean => (type === "text" || type === "post") && GREETING.test(evened(text));

const list = (s: string): string[] => s.trim().split(/\s+/);
/** Set phrases that are a wish by themselves. */
const SET = list("事事顺心 事事如意 诸事顺遂 诸事顺利 百事可乐 平安喜乐 平安顺遂 平安健康 健康平安 平平安安 健健康康 顺顺利利 开开心心 快快乐乐 红红火火 团团圆圆 幸福安康 幸福美满 阖家幸福 阖家欢乐 阖家安康 阖家团圆 阖家平安 合家欢乐 合家幸福 合家安康 合家团圆 全家幸福 全家安康 全家平安 家庭幸福 家庭和睦 家庭美满 身体健康 身体安康 身体棒棒 身强体健 工作顺利 事业有成 事业顺利 步步高升 学业有成 学业进步 学习进步 生意兴隆 财源广进 财源滚滚 财运亨通 日进斗金 招财进宝 恭喜发财 大吉大利 大展宏图 鹏程万里 前程似锦 蒸蒸日上 更上一层楼 心想事成 万事如意 万事顺意 万事大吉 万事胜意 吉祥如意 吉星高照 好运连连 好运常伴 鸿运当头 福星高照 福如东海 寿比南山 五福临门 年年有余 岁岁平安 岁岁年年 年年岁岁 笑口常开 青春永驻 越来越好 天天开心 天天快乐 早生贵子 龙马精神 马到成功 一马当先 马上有钱 虎虎生威 牛气冲天 蛇来运转 暴富 发大财 行大运 多多发财 多赚钱");
/** Those that people pass on rather than write. */
const LOFTY = list("辞旧迎新 岁序更替 岁序更新 岁序常易 华章日新 华章更新 山河无恙 人间皆安 国泰民安 繁荣昌盛 春风得意 万象更新 所求皆如愿 所行皆坦途 所行化坦途 所得皆所愿 多喜乐 长安宁 岁无忧 凡是过往 皆为序章 未来可期 福满人间 喜气盈门 瑞气盈门 值此新春佳节来临之际 值此新春佳节之际 值此新年来临之际 值此元旦来临之际 值此佳节来临之际 值此佳节之际 新春佳节 佳节来临之际 谨祝 恭祝 敬祝");
const PLAIN = list("新年快乐 新年好 新年安康 新年大吉 新年吉祥 新年愉快 元旦快乐 元旦好 元旦安康 元旦愉快 春节快乐 春节好 春节愉快 春节安康 春节吉祥 除夕快乐 除夕好 除夕安康 新春快乐 新春好 新春愉快 新春大吉 新春吉祥 新岁安康 新岁快乐 过年好 过年快乐 小年快乐 元宵快乐 元宵节快乐 恭贺新春 恭贺新禧 恭贺新年 拜年啦 拜年了 拜年 快乐 健康 平安 幸福 顺利 顺遂 顺心 如意 吉祥 安康 愉快 开心 好运 发财 喜乐 同乐 同喜 同祝 祝福 谢谢 谢谢啦 多谢 感谢 你也是 您也是 你也一样 您也一样 多多关照 请多关照 请多多关照 继续关照 感谢关照 感谢照顾 谢谢照顾 谢谢关照 一切顺利 一切都好 越来越旺 越来越年轻 越来越美 越来越帅 天天好心情 好心情 身体好 新年新气象 " +
  [..."龙蛇马羊猴鸡狗猪鼠牛虎兔"].flatMap((x) => ["大吉", "快乐", "吉祥", "安康"].map((y) => x + "年" + y)).join(" ") +
  " あけましておめでとうございます あけましておめでとう 明けましておめでとうございます 明けましておめでとう あけおめ ことよろ 謹賀新年 新年おめでとうございます 新年おめでとう おめでとうございます おめでとう よいお年を 良いお年を よいお年をお迎えください 良いお年をお迎えください 今年もよろしくお願いいたします 今年もよろしくお願いします 今年もよろしくお願い致します 今年もよろしくね 今年もよろしく 本年もよろしくお願いいたします 本年もよろしくお願いします 本年もどうぞよろしくお願いいたします 今年もどうぞよろしくお願いします 昨年はお世話になりました 昨年は大変お世話になりました 旧年中はお世話になりました 旧年中は大変お世話になりました ありがとうございます ありがとう ご健康とご多幸をお祈りします ご健康とご多幸をお祈り申し上げます 素敵な一年になりますように 良い一年になりますように よい一年になりますように").map(evened);
/** Hello, a laugh, and how people are addressed. Also alone. */
const HELLO = list("你好 您好 大家好 哈喽 嗨 嘿嘿 嘻嘻 哈哈 呵呵 哈 哥 哥哥 大哥 姐 姐姐 大姐 弟 弟弟 老弟 妹 妹妹 兄弟 兄弟们 姐妹 姐妹们 老铁 亲 亲爱的 宝 宝贝 宝宝 总 老总 老师 老板 老板娘 师傅 师父 师兄 师姐 师弟 师妹 学长 学姐 领导 经理 主任 医生 教授 叔 叔叔 阿姨 伯伯 伯父 伯母 婶婶 舅舅 舅妈 姑姑 姑父 姨妈 姨父 爷爷 奶奶 外公 外婆 姥姥 姥爷 爸 爸爸 妈 妈妈 老爸 老妈 表哥 表姐 表弟 表妹 堂哥 堂姐 嫂子 姐夫 朋友们 各位 大家 家人们 小伙伴们 美女 帅哥");
/** They only join wishes, and say nothing alone. */
const JOIN = list("新的一年里 新的一年 在新的一年里 在新的一年 新一年 今年 来年 祝你们 祝您 祝你 祝大家 祝 祝愿 愿 愿你 愿您 预祝 提前 先 也 都 你们 你 您 我 我们 全家 一家 一家人 和 与 及 以及 跟 的 家人 朋友 在这里 给你 给您 给大家 给 向你 向您 向大家 衷心 诚挚的 诚挚 天天 永远 继续 更加 呀 啊 哦 啦 哟 喔 嘞 哇 噢 吖 鸭 了 里 新年 春节 元旦 新春 工作 生活 事业 学业 家庭 身体 所有 一切");
const SURNAMES = "赵钱孙李周吴郑王冯陈卫蒋沈韩杨朱秦许何吕张孔曹严魏陶姜谢邹章苏潘葛范彭鲁韦马方任袁柳史唐薛雷贺倪汤罗郝邵毛戴宋庞熊纪舒祝董梁杜阮季贾江郭梅林钟徐邱骆高夏蔡田樊胡霍万卢莫丁邓洪石崔龚程陆段侯武刘叶黎白乔曾廖肖尹姚易龙黄丘";
const TITLED = "(?:[" + SURNAMES + "](?:哥|姐|总|老师|老板|师傅|师兄|师姐|经理|主任|医生|教授|工|叔叔?|阿姨|伯伯?|爷爷|奶奶|董|局|处|科)|[小老阿][" + SURNAMES + "])";
const quoted = (s: string): string => s.replace(/[.*+?^$()[\]{}|\\/]/g, "\\$&"), either = (words: readonly string[]): string => [...new Set(words)].filter(Boolean).sort((a, b) => b.length - a.length).map(quoted).join("|");
const STOCK = new RegExp(either([...SET, ...LOFTY]), "gu"), WISH = either([...SET, ...LOFTY, ...PLAIN]), CALL = TITLED + "|" + either(HELLO), GLUE = either(JOIN);
/** Of the languages with spaces: every word must be one of these, and one of a part must be a wish. */
const WEST = new Set(list("happy new year year's years lunar chinese merry christmas holidays holiday season's greetings spring festival and to you your yours the family families loved ones wish wishing wishes we i my our all best for a an of in with from great wonderful prosperous healthy joyful bright blessed peaceful health wealth joy happiness peace luck success prosperity blessings much lots cheers thank thanks same too as well may be filled full bring brings bringing ahead hope everyone everybody friend friends good very everything " +
  "feliz año ano nuevo próspero prospero navidad fiestas felices para ti tu tus usted ustedes su sus vosotros vuestra y a al de del la las el los en con familia toda todo todos todas mucha mucho muchas muchos salud amor paz alegría alegria felicidad prosperidad éxito exito éxitos suerte te os les deseo deseamos deseos mejores lo mejor que este sea lleno gracias igualmente también abrazo abrazos un una fuerte amigo amiga amigos amigas"));
const WEST_WISH = new Set(list("happy merry greetings best wish wishing wishes wonderful prosperous healthy health wealth joy happiness peace luck success prosperity blessings cheers thank thanks feliz felices próspero prospero salud paz alegría alegria felicidad prosperidad éxito exito éxitos suerte deseo deseamos deseos mejores gracias igualmente abrazo abrazos"));
const WEST_HELLO = /^(?:hi|hello|hey|dear|hola|querid[oa]s?|(?:ha){2,}|(?:ja){2,}|(?:and )?(?:to )?you too|same to you|(?:y )?(?:a|para) ti también)$/u;
/** A picture, a file or money may stand there as a word too. */
const THING = /\[[^\[\]]*(?:红包|转账|图片|照片|文件|视频|语音|链接|位置|名片|小程序|聊天记录|red packet|image|file|video|voice|link|transfer)[^\[\]]*\]|https?:|[?？¿]/iu;

/** Nothing but good wishes. What is no wish, no hello, no laugh and no name must not be in it: one word more, and it stays with
 *  the other chats. names: what the two are called. */
export function greets(type: string, text: string, names: readonly string[] = []): boolean {
  if (!wishes(type, text) || text.length > 600 || THING.test(text)) return false;
  // Of 林小满 people also write 小满.
  const own = either(names.map((n) => evened(n).trim()).filter((n) => [...n].length >= 2 && !/^\d+$/.test(n)).flatMap((n) => [n, ...(/^\p{Script=Han}{3}$/u.test(n) ? [n.slice(1)] : /^[\p{Script=Latin}' ]+$/u.test(n) ? n.split(" ").filter((x) => x.length > 1) : [])]));
  // What is taken out leaves a gap, so that nothing new comes together.
  const less = (p: string, re: string) => (re ? p.replace(new RegExp(re, "gu"), " ") : p);
  const clean = evened(text).replace(/\[[^\[\]\s]{1,12}\]/g, "\n").replace(/20\d\d年?/g, " ").replace(/[^\p{L}\p{N}\p{M}' ]+/gu, "\n");
  // A line in Chinese or Japanese ends at a space too.
  const parts = clean.split("\n").flatMap((p) => (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(p) ? p.split(" ") : [p])).map((p) => p.trim()).filter(Boolean);
  return parts.every((part) => {
    if (/^[\p{Script=Latin}' ]+$/u.test(part)) {
      const words = less(part, own && "(?<!\\p{L})(?:" + own + ")(?!\\p{L})").split(/\s+/).filter(Boolean), said = words.join(" ");
      return said === "" || WEST_HELLO.test(said) || (words.every((w) => WEST.has(w) || WEST_HELLO.test(w)) && words.some((w) => WEST_WISH.has(w)));
    }
    const named = less(part, own), rest = less(named, WISH), bare = less(rest, CALL);
    return bare.trim() === "" || (rest !== named && less(bare, GLUE).trim() === "");
  });
}
/** What the letters say, without marks and faces. */
export const plainOf = (text: string): string => text.replace(/\[[^\[\]\s]{1,12}\]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** It reads as sent to many. Not sure, so it is only said, and left to the user. */
export function massy(text: string): boolean {
  const said = evened(text), n = [...plainOf(text)].length;
  return n >= 80 || (said.match(STOCK) ?? []).length >= 4 || LOFTY.some((x) => said.includes(x)) || (n >= 36 && /[您你]?(?:和|及|与)[您你]?的?家人|阖家|合家|全家|and your family|y (?:a )?(?:tu|su) familia|ご家族|ご多幸/iu.test(said));
}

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
