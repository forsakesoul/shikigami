// Chinese or Japanese? Both write with Han characters, and only Chinese has a style check (stop-slop) here: a Japanese
// reply that was taken for Chinese was held back on every computer without it.
import { detectLang, type Locale } from "./i18n.ts";

const HAN = /\p{Script=Han}/gu, HIRAGANA = /(?!の)\p{Script=Hiragana}/gu;
/** Words that every Chinese sentence is full of, in characters that Japanese does not have. No surnames: 张さん is Japanese. */
const GRAMMAR = /[这這们們吗嗎呢吧啊说說没沒还還谁誰你您她哪么麼给对對请請让很]/u;
/** Other characters that only Chinese has, simplified or traditional, and words of characters that both have. */
const ONLY_ZH = /[时发过问题开关见现实际应该东车进远运边达迟选连话语读谢谈认记设证试详误调识议员业务为产样检测线级约红纪结经绝统续综编职联脑脸节药营虽补观规视觉览计订讨训讯诉词译许论资质贵费贴购贸赶赵趋跃转软轻较输辑银错键锁锅门间闻阅队阶陈险难页顶项顺须预领频颜风飞饭馆马验鱼龙刚块钱够买卖换报护择环电畅确离种稳穷竞笔签简类紧纯纸纳组细织终动办单两农净减划则创剧劳势华协历压变启围图圆场备复头夹奖审宽导层岁币师带帮库庆异强归录态总惯户执扩扫扰抢拟拥挥损摆显术权极构标树桥欢毕汇汉济浏满滚烦热牵盘码积习胜艺获虑负责账败货赏赔迁违遗释针钉钟钥钮链销镜长闭闲闹阳阴陆韩饮齐會應實來從發]|(?<!自)我(?![々慢流])|那(?!覇)|不[是行]|可以(?!外)|好的/u;
/** Characters that only Japanese has. A name of a place in a Chinese text may have one too (渋谷), so they are only a hint, like katakana and の. */
const HINT = /[対気変済応図帰検験込働実続関読売駅権価仮県経単戻沢広拡択訳駆歩毎鉄団圧囲剤労営栄桜絵総聴脳薬観覚譲軽転遅録隠険雑霊頼顔顕齢処渋塩焼犠戯拝払両辺巻徴徳恵悪戦掲揺斉畑枠峠榊笹辻匂栃円渓稲獣猟収効勧亜従縦乗剰壊懐楽帯の]|\p{Script=Katakana}/u;
/** Longer than this without a single hint of Japanese, it is Chinese: a Japanese sentence has kana. */
const SHORT = 20;

const count = (text: string, re: RegExp): number => text.match(re)?.length ?? 0;
/** Without what the writer only quotes or names. */
function prose(text: string): string {
  const own = text.replace(/`[^`]*`|https?:\/\/\S+|@\S+|^>.*$|「[^」]*」|『[^』]*』|“[^”]*”|"[^"\n]*"/gmu, " ");
  return count(own, HAN) > 0 ? own : text;
}
function sure(text: string): "zh" | "ja" | undefined {
  const kana = count(text, HIRAGANA);
  if (GRAMMAR.test(text)) return kana > count(text, HAN) ? "ja" : "zh";
  return kana > 0 ? "ja" : ONLY_ZH.test(text) ? "zh" : undefined;
}

export interface Around {
  /** What was written before it in the chat, what counts most first. */
  near?: readonly string[];
  /** The language of the user. Asked only when nothing else tells. */
  locale?: () => Locale;
}
/** Is this Chinese? 了解 and 確認済 alone may be either: then the chat decides, then the language of the user. */
export function isChinese(text: string, { near = [], locale = detectLang }: Around = {}): boolean {
  const own = prose(text), han = count(own, HAN);
  if (han === 0) return false;
  const plain = sure(own), hint = HINT.test(own);
  if (plain) return plain === "zh";
  if (!hint && han > SHORT) return true;
  for (const x of near) { const l = sure(prose(x)); if (l) return l === "zh"; }
  return hint ? locale() === "zh" : locale() !== "ja";
}
