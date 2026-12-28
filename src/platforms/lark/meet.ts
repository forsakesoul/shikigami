// Ways to meet that do not fit where people are: a call to somebody at the next desk, "come over" to another city.
// Narrow on purpose, and by clause: what already happened, or is not to happen, passes.
import type { Locale } from "../../i18n.ts";

export type Way = "call" | "visit";
const CALL = [
  /(?:打|通|来)(?:个|一?下|一?通)?(?:电话|语音|视频)|(?:电话|语音|视频)(?:里|上)?(?:聊|说|讲|沟通|对一下|过一下)|(?:线上|视频|语音|腾讯|飞书)会议?(?![员话计])|連絡?電話|電話(?:して|します|しま|で(?:話|相談))|オンライン会議|通話(?:し|で)/u,
  /\b(?:give (?:me|you|us|him|her|them) a (?:call|ring)|(?:hop|jump|get) on a (?:quick |short )?call|(?:quick|short|video|voice|phone) call|call (?:me|you)|online meeting)\b/i,
  /(?<!\p{L})(?:ll[aá]m(?:ame|eme|arte|amos)|(?:video)?llamada|reuni[oó]n (?:en l[ií]nea|online))(?!\p{L})/iu,
];
const VISIT = [
  /(?<![发传转拿反寄送搬迁步推拉带合改接切倒换调移导抄挪跑活抓取同])过来(?=一?下|一?趟|找|看|说|聊|吧|坐|我|$|\s)|当面|面对面|(?:去|来|到)(?:你|我|您)的?(?:工位|座位|位子|办公室)|(?:下|上)楼(?:找|聊|说|来|一?下)|碰个?面|見面|见面(?:聊|说|谈)|直接会って|席(?:に|まで)(?:行|来|伺)/u,
  /\b(?:come over|(?:stop|drop|swing) by|in person|face to face|(?:my|your) desk)\b/i,
  /(?<!\p{L})(?:en persona|cara a cara|p[aá]sate|acércate)(?!\p{L})/iu,
];
const NOT = /不用|不必|不要|别|没法|不能|无法|不方便|昨天|刚才|刚刚|之前|上次|已经|(?:打|通|开|聊|说|见|碰)(?:过|完|了)|\b(?:no need|don't|do not|can't|cannot|yesterday|already|earlier|last)\b|ました|ないで|(?<!\p{L})(?:ayer|ya no|no hace falta)(?!\p{L})/iu;

/** The words of a text that propose to meet, by how. */
export function meetHits(text: string): { way: Way; hit: string }[] {
  const out: { way: Way; hit: string }[] = [];
  for (const part of text.split(/[，。！？；,!?;\n]|\.\s/u)) {
    if (NOT.test(part)) continue;
    for (const [way, all] of [["call", CALL], ["visit", VISIT]] as const) for (const re of all) { const m = re.exec(part); if (m) out.push({ way, hit: m[0].trim() }); }
  }
  return out;
}
/** What does not fit. `near`: in one office, or not. A way the other side brought up themselves is fine. */
export function misfits(text: string, near: boolean | undefined, theirs: readonly string[] = []): string[] {
  if (near === undefined) return [];
  const bad: Way = near ? "call" : "visit", hits = meetHits(text).filter((x) => x.way === bad);
  if (hits.length === 0 || theirs.some((t) => (bad === "call" ? CALL : VISIT).some((re) => re.test(t)))) return [];
  return [...new Set(hits.map((x) => x.hit))];
}

/** Why it was not sent, and what to do. */
export function misfitText(lang: Locale, name: string, near: boolean, hits: readonly string[]): string {
  const list = hits.map((x) => "· " + x).join("\n");
  return {
    zh: () => "shikigami lark: 没发出去。" + name + (near ? "和用户在同一间办公室，这条却约电话、语音或线上会" : "和用户不在一处，这条却约当面见") + "。改掉这句再发。资料记错了，用户说了实际情况，就用 shikigami lark oncall know set 改。用户明确要这么约，加 --need '<用户怎么说的>'。\n" + list,
    en: () => "shikigami lark: not sent. " + name + (near ? " works in the user's office, but this proposes a call or an online meeting" : " does not work where the user does, but this proposes to meet in person") + ". Change that part. If the note is wrong and the user said how it is: shikigami lark oncall know set. If the user wants exactly this: --need '<what the user said>'.\n" + list,
    ja: () => "shikigami lark: 送信していません。" + name + (near ? "さんはユーザーと同じオフィスですが、電話やオンライン会議を提案しています" : "さんはユーザーとは別の場所ですが、対面を提案しています") + "。その部分を直してください。記録が誤りなら shikigami lark oncall know set で直します。ユーザーの希望なら --need '<ユーザーの言葉>' を付けます。\n" + list,
    es: () => "shikigami lark: no se envió. " + name + (near ? " trabaja en la oficina del usuario, pero esto propone una llamada o una reunión en línea" : " no trabaja donde el usuario, pero esto propone verse en persona") + ". Cambia esa parte. Si el dato es erróneo y el usuario lo aclaró: shikigami lark oncall know set. Si el usuario quiere justo esto: --need '<lo que dijo>'.\n" + list,
  }[lang]();
}
