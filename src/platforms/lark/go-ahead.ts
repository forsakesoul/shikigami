// Somebody who decides for the user says by themselves that something may be done, without having been asked (#763). A
// session that reads it judges what it is about. Everything else is looked up here: whose message it is, where they
// decide, how old it is, whether it was used, and whether its words are a plain yes to this kind of work. Whatever is
// not plain is no yes: they are asked in a reply to their message, and that goes the way of every other question.
import { randomUUID } from "node:crypto";
import type { Desk } from "./oncall.ts";
import type { LarkMessage } from "./chat.ts";
import { unmark } from "../../mark.ts";
import { messageTime, readState } from "../../wake.ts";
import { awayAt } from "./away.ts";
import { projectKey } from "./duty.ts";
import { projectOf } from "./know.ts";
import { leftIn } from "./left.ts";
import { all, decide, MAX_ASK, save, type Ask } from "./oncall-ask.ts";
import { isGrave, settingFor, type Asked, type Person, type Setting } from "./oncall-delegate.ts";
import { goesTo, objects, titleOf, typedBy, type Why } from "./oncall-deputy.ts";
import { byAi } from "./oncall-policy.ts";
import { LIVE, NO_WAY } from "./oncall-same.ts";
import { agentSent } from "./routing.ts";

/** So long a word holds, and no longer than this may it be. */
export const FRESH_MS = 12 * 3_600_000, LONGEST = 200;

/** What a yes may be about. The grave ones have to be in their words, each of them. */
const KINDS: Record<string, { is: RegExp; grave?: true }> = {
  release: { grave: true, is: /发(?:版|布|车|生产|正式|线上|到(?:生产|正式|线上)|上去|出去)|(?:可以|能|就|直接|先|现在|马上)发(?:了|吧|$|[\s，。,.!！])|(?<!\p{L})发(?:了|吧|(?=[\s。.!！]*$))|上(?:线|生产|正式)|部署|推(?:到|上)?(?:生产|正式|线上)|\b(?:releas\w*|ship\w*|deploy\w*|publish\w*|go(?:es)? live)\b|本番|リリース|デプロイ|公開|(?<!\p{L})(?:publi[cq]\p{L}+|despl[ie]\p{L}+|lan[zc]\p{L}+)/iu },
  rollback: { grave: true, is: /回滚|回退|\b(?:roll(?:ed|ing)? ?back|revert\w*)\b|切り戻|巻き戻|ロールバック|(?<!\p{L})revi?ert\p{L}+/iu },
  delete: { grave: true, is: /删|清(?:空|掉|库|表|理)|销毁|\b(?:delet\w*|remov\w*|drop\w*|purg\w*|wip(?:e|es|ed|ing)|truncat\w*)\b|削除|消去|破棄|(?<!\p{L})(?:borr\p{L}+|elimin\p{L}+|vaci\p{L}+)/iu },
  pay: { grave: true, is: /付(?:款|费|钱)|花钱|买|采购|充值|续费|订阅|转账|打款|退款|\b(?:pay\w*|buy\w*|purchas\w*|spend\w*|renew\w*|refund\w*|subscri\w*)\b|支払|購入|課金|決済|返金|(?<!\p{L})(?:pag(?:ar|o|a|ue)|compr(?:ar|a|e)|gast\p{L}+|reembols\p{L}+)(?!\p{L})/iu },
  access: { grave: true, is: /权限|授权|开通|放开|密钥|秘钥|密码|令牌|吊销|作废|\b(?:access|permissions?|grant\w*|revok\w*|passwords?|secrets?|tokens?|(?:api |ssh )?keys?)\b|権限|鍵|パスワード|トークン|(?<!\p{L})(?:acceso|permisos?|claves?|contrase\p{L}+)(?!\p{L})/iu },
  merge: { is: /合(?:并|了|吧|进|到)|\bmerg\w*\b|マージ|(?<!\p{L})fusion\p{L}+/iu },
  restart: { is: /重启|\b(?:restart\w*|reboot\w*)\b|再起動|(?<!\p{L})reinici\p{L}+/iu },
  change: { is: /改|换|切|迁移|升级|更新|\b(?:chang\w*|switch\w*|migrat\w*|updat\w*|upgrad\w*)\b|変更|切り替|移行|更新|(?<!\p{L})(?:cambi\p{L}+|migr\p{L}+|actualiz\p{L}+)/iu },
  send: { is: /发(?:消息|邮件|通知|公告|给)|群发|\b(?:send\w*|announc\w*)\b|送信|送って|(?<!\p{L})(?:env[ií]\p{L}*|mand\p{L}+)/iu },
};
const kindsIn = (text: string): string[] => Object.keys(KINDS).filter((k) => KINDS[k]!.is.test(text));
const TRIAL = /测试(?:环境|服|库|版|站)|预发|灰度|\b(?:staging|sandbox|test (?:env\w*|server|site)|preview|canary)\b|テスト環境|検証環境|ステージング|entorno de pruebas?|preproducci[oó]n/iu;

/** Why words are no plain yes. "condition" is one that the session may have seen to. */
export type Unfit = "long" | "question" | "no" | "relayed" | "quoted" | "joke" | "supposed" | "past" | "condition" | "unsaid" | "other" | "test";
const QUESTION = /[?？]|(?:吗|么|嘛|了没有?|是吧|对吧|了吧|没有)[\s。.!！~～]*$|能不能|可不可以|可否|能否|是否|是不是|要不要|行不行|好不好|(?<!不管|无论|任)(?:谁|什么|哪|怎么|多少|几点|为啥|为何)|^\s*(?:who|what|when|where|how|why|which|should|shall|can (?:we|i|you)|could|may (?:we|i)|do|does|did|is|are|have|has)\b|(?:ですか|ますか|でしょうか|かな|かね|の)[\s。]*$|(?:誰|何|どう|いつ|どこ|なぜ)|¿/iu;
const RELAYED = /说(?!明)|听(?:说|讲)|据说|据称|转告|转达|通知(?:我|你)|让(?:我|你)(?:跟|告诉|转|问)|的意思|\b(?:said|says|say|saying|told|tells?|heard|hears?|according to|apparently|asked me|wants? (?:me|you) to)\b|と(?:言|い|の)(?:って|われ|っていま|こと)|って(?:言|いって)|らしい|そうです|とのこと|(?<!\p{L})(?:dij[oe]\p{L}*|dice[ns]?|seg[uú]n|me (?:cont|coment)\p{L}+|o[ií] que)(?!\p{L})/iu;
const QUOTED = /[「『“”"«»]|^\s*>|(?:^|\s)['‘][^'’]+['’](?:\s|$)/mu;
const JOKE = /哈哈|嘿嘿|嘻嘻|呵呵|开玩笑|说笑|逗你|手动|狗头|滑稽|(?<!\p{L})doge|233|\[(?:旺柴|奸笑|坏笑|偷笑|捂脸|笑哭|狗头|呲牙|憨笑|机智|吃瓜|LAUGH|LOL|SMIRK|WITTY|WINK|TRICK|FACEPALM)\]|\b(?:lol|lmao|rofl|haha\w*|hehe\w*|jk|just kidding|kidding|joking|as if|yeah,? right)\b|冗談|(?:笑|w{2,}|ｗ+)[)）\s。]*$|(?<!\p{L})(?:ja(?:ja)+|broma|bromeando)(?!\p{L})|[😂🤣😜😝😏😈🙃🐶🤡😹😆😉]/iu;
const SUPPOSED = /假如|假设|假定|万一|本来|原本|按理|照理|原则上|理论上|应该|可能|也许|大概|估计|好像|似乎|感觉|或者|要不(?!要)|不然|的话就好|以后|将来|随时|每次|都可以|可以(?!了)\S{0,8}的(?!$|[\s，。,.!！])|\b(?:would|could|might|maybe|perhaps|probably|possibly|theoretically|in theory|in principle|suppos\w+|hypothetically|imagine|seems?|i (?:think|guess)|always|any ?time|from now on|every time)\b|かも|たぶん|多分|はず|だろう|もしも|仮に|いつでも|今後|(?<!\p{L})(?:quiz[aá]s?|tal vez|podr[ií]a\p{L}*|deber[ií]a\p{L}*|supong\p{L}+|en teor[ií]a|creo|siempre)(?!\p{L})/iu;
const PAST = /昨[天晚]|上次|上回|上周|之前|当时|那时|刚才?发|已经(?:发|上|删|合|部)|发过|\b(?:yesterday|last (?:time|week|night)|previously|back then|already (?:shipped|released|deployed|merged|deleted))\b|昨日|前回|先週|(?<!\p{L})(?:ayer|la [uú]ltima vez|antes)(?!\p{L})/iu;
const CONDITION = /如果|若(?:是|没)?|要是|只要|除非|一旦|前提|等(?!于)|(?:完|好|过|通过|确认|之|以)[了]?(?:以|之)?(?:后|再|就)|没(?:有)?问题(?:的话)?(?:就|再)|(?:可以|行|好)的话|再(?:发|上|合|删|改|重启|部署)|明[天早晚]|后天|下(?:周|午|班)|今晚|晚上|凌晨|点(?:钟)?(?:以|之)?(?:后|再)|\b(?:if|unless|once|after|when|until|as long as|provided|assuming|before|tonight|tomorrow|later|next week|at \d)\b|(?:たら|れば|なら|てから|次第|まで|後に|あとで|明日|今夜|来週)|(?<!\p{L})(?:si|cuando|despu[eé]s|una vez|hasta|siempre que|en cuanto|ma[ñn]ana|esta noche|luego)(?!\p{L})/iu;
const AGREES = /可以|(?<!不)可(?=发|上|合|删)|行(?!为|情)|(?<!不|可|功|性)能(?=发|上|合|删|改|重|部|推|开)|好(?:的|啊|呀|了|，|,|\s)|同意|批准|准了|放行|直接|没问题|就(?=发|上|合|删|改|重|部|推)|去(?=发|上|合|删|改|部)|吧|\b(?:go ahead|go for it|you can|you may|can (?:go|be)|ok(?:ay)?|yes|yep|sure|please|approved?|feel free|ship it|good to|fine|let'?s|now)\b|いい(?:です|よ)|(?:て|で)(?:も)?(?:いい|良い|大丈夫|ください|OK)|どうぞ|お願い|承認|大丈夫|(?<!\p{L})(?:puedes|pued(?:e|en)|pod[eé]is|adelante|vale|ok|s[ií]|de acuerdo|aprobado)(?!\p{L})/iu;
/** Only politeness, though it has a "no" in it. */
const NOT_WAITING = /(?:不用|不必|别|不要)(?:再)?等(?:我|了)*|\b(?:no need to wait|don'?t wait)(?: for me)?\b/giu;
const clean = (s: string): string => s.normalize("NFKC").replace(/\p{Cf}/gu, "").replace(/<at\b[^>]*>[^<]*<\/at>/g, " ").replace(/@[^\s,，:：]+/g, " ").trim();
/** Two letters of Chinese or a longer word that both have, without those that say yes. */
function shared(a: string, b: string): boolean {
  const flat = b.toLowerCase(), bare = a.toLowerCase().replace(/可以|直接|没问题|现在|我们|你们|一下|这个|那个|同意/gu, " ");
  return (bare.match(/\p{Script=Han}{2,}/gu) ?? []).some((run) => [...run].some((_, i, x) => i + 1 < x.length && flat.includes(x[i]! + x[i + 1]!)))
    || (bare.match(/[\p{Script=Latin}\p{N}_-]{4,}|[\p{Script=Katakana}ー]{3,}/gu) ?? []).some((w) => !/^(?:please|ahead|okay|with|that|this|just|your|puedes|adelante)$/.test(w) && flat.includes(w));
}
/** Everything that speaks against taking these words as a yes to this. Empty: nothing does. */
export function unfit(said: string, what: string): Unfit[] {
  const t = clean(said), w = clean(what), out: Unfit[] = [], bare = t.replace(NOT_WAITING, " ");
  if ([...t].length > LONGEST) out.push("long");
  if (QUESTION.test(t)) out.push("question");
  if (QUOTED.test(t)) out.push("quoted");
  if (RELAYED.test(t)) out.push("relayed");
  if (JOKE.test(said.normalize("NFC")) || JOKE.test(t)) out.push("joke");
  if (SUPPOSED.test(t)) out.push("supposed");
  if (PAST.test(t)) out.push("past");
  if (objects(bare)) out.push("no");
  if (CONDITION.test(bare)) out.push("condition");
  const theirs = kindsIn(t), ours = kindsIn(w), heavy = ours.filter((k) => KINDS[k]!.grave);
  if (!AGREES.test(t) && !(theirs.length > 0 && /^(?:releas|ship|deploy|publish|merge|restart|delete|lanza|publica|despliega)/iu.test(t))) out.push("unsaid");
  const same = (theirs.some((k) => ours.includes(k)) || shared(t, w)) && heavy.every((k) => theirs.includes(k)) && !(isGrave(w) && heavy.length === 0 && !isGrave(t));
  // A version they name is the one they mean.
  const versions: string[] = t.match(/\d+(?:\.\d+)+/g) ?? [], known: string[] = w.match(/\d+(?:\.\d+)+/g) ?? [];
  if (!same || versions.some((v) => !known.includes(v))) out.push("other");
  if (TRIAL.test(t) && !LIVE.test(t.replace(TRIAL, " ").replace(/发[版布]|\b(?:releas|ship|deploy|publish)\w*/giu, " ")) && !TRIAL.test(w)) out.push("test");
  return out;
}

export type Unclear = Unfit | "ai" | "edited" | "addressed" | "old" | "before" | "used" | "several" | "final";
const why: Record<Unclear, string> = {
  long: "it is too long to be a plain yes", question: "it asks something", no: "it says no, stop or wait", relayed: "it passes on what somebody else said", quoted: "it quotes something", joke: "it may be a joke", supposed: "it is a guess, a supposition or a rule for later, not a yes to this one thing now", past: "it is about something in the past",
  condition: "it depends on something. If you have checked that this is so now, say what you checked with --met '<…>'; if you cannot check it, ask", unsaid: "it does not say yes", other: "it does not name this work, all of it, or names another version", test: "it is about a test environment only",
  ai: "their AI wrote it", edited: "it was changed after it was sent", addressed: "it answers or addresses somebody else", old: "it is older than 12 hours", before: "it was said before the user set them, or before high-risk matters were theirs too", used: "it was used already: one message covers one thing, once", several: "more than one thing of this kind waits for an answer there", final: "this cannot be undone, and that needs an answer to a question",
};
export const reasons = (list: readonly Unclear[]): string => list.map((x) => "· " + why[x]).join("\n");

export type Word = { chat: string; person: Person; text: string; at: number; /** In an app beside Lark. */ side?: Desk; group?: boolean };
export type Heard = { ask: Ask } | { unclear: Unclear[]; word: Word } | { user: Why | "not them" };
export type Wish = { message: string; what: string; undo: string; met?: string; project?: string };

/** The message, from Lark and not from the session. */
async function fetch(desk: Desk, id: string): Promise<LarkMessage | undefined> {
  if (desk.api.identity() !== desk.plan().owner) throw Error("Lark login changed");
  return ((await desk.api.get("im", "+messages-mget", "--message-ids", id)).messages as LarkMessage[] | undefined)?.find((m) => m.message_id === id);
}
/** Whether it was meant for the user: it answers nobody else, and mentions nobody else alone. */
async function meant(desk: Desk, m: LarkMessage, me: string): Promise<boolean> {
  const named = ((m as { mentions?: { id?: string }[] }).mentions ?? []).map((x) => x.id).filter((x): x is string => typeof x === "string" && x.startsWith("ou_"));
  if (named.length > 0 && !named.includes(me)) return false;
  if (!m.reply_to) return true;
  const to = await fetch(desk, m.reply_to).catch(() => undefined);
  return to?.sender?.id === me;
}
const sameKind = (a: string, b: string): boolean => { const x = kindsIn(a), y = kindsIn(b); return x.some((k) => y.includes(k)) || (x.length === 0 && y.length === 0); };

/** `oncall ask --said`: goes by what somebody who decides said by themselves. */
export async function heard(desk: Desk, owner: string, wish: Wish, at = Date.now()): Promise<Heard> {
  const what = wish.what.trim(), undo = wish.undo.trim();
  if (what === "" || what.length > MAX_ASK || undo.length > 500 || (wish.met?.length ?? 0) > 300) throw Error("ask --said <message> --undo '<how to take it back>' '<what you do now>'");
  const side = !/^om_\w+$/.test(wish.message), place = { ...(wish.project ? { project: wish.project } : {}) };
  if (!side && !desk.plan()) return { user: "nobody" };
  const found = side ? await inOthers(desk, wish, at) : await inLark(desk, wish, place, at);
  if ("user" in found) return found;
  const { word, setting, grave, m, me, meant: mine } = found, bad: Unclear[] = unfit(word.text, what);
  // They set the condition and the session says how it was met. That is on record, and the reply has it.
  if (wish.met?.trim()) { const i = bad.indexOf("condition"); if (i >= 0) bad.splice(i, 1); }
  if (byAi(m, me)) bad.push("ai");
  if ((m as { updated?: unknown }).updated === true) bad.push("edited");
  if (!mine) bad.push("addressed");
  if (at - word.at > FRESH_MS || word.at > at + 2 * 60_000) bad.push("old");
  // Lark tells the minute only: what was said in the minute of the setting counts as before it.
  if (word.at < setting.at || (grave && word.at < (setting.graveAt ?? 0))) bad.push("before");
  if (undo === "" || NO_WAY.test(undo)) bad.push("final");
  const ref = word.side?.ref;
  return desk.db.transaction((): Heard => {
    const list = all(desk), near = (a: Ask) => a.to?.chat === word.chat || a.to?.posts.some((p) => p.chat === word.chat) === true || (wish.project !== undefined && projectKey(projectOf(desk, a.to?.project ?? "")) === projectKey(projectOf(desk, wish.project)));
    if (list.some((a) => a.to?.said?.message === wish.message)) bad.push("used");
    const own = list.find((a) => a.state === "open" && a.owner === owner && a.text === what);
    if (own?.verification || own?.site || own?.moved?.no) return { user: "not them" }; // somebody objected to it, and the user was asked
    if (list.some((a) => a.state === "open" && a.id !== own?.id && a.to !== undefined && near(a) && sameKind(a.short ?? a.text, what))) bad.push("several");
    if (bad.length > 0) return { unclear: bad, word };
    const to: Asked = { key: setting.key, scope: setting.scope, people: setting.people, set: setting.at, ...(grave ? { grave: true } : {}), ...(wish.project ? { project: wish.project } : {}), ...(word.side ? { ref: ref!, account: word.side.plan()!.owner } : {}), ...(word.group ? { chat: word.chat, title: setting.scope.kind === "group" ? setting.scope.title : found.title ?? word.chat } : {}),
      posts: [{ to: [word.person.id], chat: word.chat, key: randomUUID(), message: wish.message, at: word.at, tries: 1, tried: word.at, ...(word.side ? { out: word.at } : {}) }],
      said: { message: wish.message, text: word.text.slice(0, 300), at: word.at, undo, ...(wish.met?.trim() ? { met: wish.met.trim() } : {}) } };
    const id = own?.id ?? randomUUID().slice(0, 8);
    save(desk, { id, owner, text: what, at: own?.at ?? at, state: "open", ...(own?.shown ? { shown: own.shown } : {}), ...(own?.message ? { message: own.message } : {}), to });
    if (!decide(desk, id, "yes", word.side ? "chat" : "lark", undefined, at, false, { who: "delegate", id: word.person.id, name: word.person.name, scope: setting.scope, set: setting.at })) throw Error("Not agreed: the user changed who decides just now. Ask as usual");
    save(desk, { ...desk.get<Ask>("ask:" + id)!, told: true }); // the session is told here
    return { ask: desk.get<Ask>("ask:" + id)! };
  }).immediate();
}

type Found = { word: Word; setting: Setting; grave: boolean; m: LarkMessage; me: string; meant: boolean; title?: string } | { user: Why | "not them" };
async function inLark(desk: Desk, wish: Wish, place: { project?: string }, at: number): Promise<Found> {
  const m = await fetch(desk, wish.message), me = desk.plan().owner;
  if (!m?.chat_id || m.deleted) throw Error("--said: no such message, or it was taken back");
  if ((m.msg_type !== "text" && m.msg_type !== "post") || !m.content?.trim() || m.sender?.sender_type === "app") throw Error("--said: not a message that somebody wrote. A forwarded one is not theirs");
  const from = m.sender?.id ?? "", go = goesTo(desk, { ...place, chat: m.chat_id }, wish.what, {});
  if ("why" in go) return { user: go.why };
  const person = go.to.people.find((p) => p.id === from);
  if (!person || from === me || leftIn(desk.db).has(from)) return { user: "not them" };
  // Also what a session of this Mac sent is nobody's own word.
  if (new Set(agentSent(readState(process.env))).has(wish.message)) return { user: "not them" };
  const direct = (go.to.scope.kind === "group" && go.to.scope.direct === true) || desk.get("direct:" + m.chat_id) === true || (m as { chat_type?: string }).chat_type === "p2p" || desk.plan().targets[m.chat_id]?.scope === "person";
  const group = !direct && (go.to.scope.kind === "group" || (await titleOf(desk, m.chat_id)).group);
  return { word: { chat: m.chat_id, person, text: unmark(m.content).trim(), at: messageTime(m) ?? 0 /* unknown: too old */, group }, setting: go.to, grave: go.grave, m, me, meant: await meant(desk, m, me), ...(group ? { title: (await titleOf(desk, m.chat_id)).title } : {}) };
}
/** Beside Lark they say it in their direct chat with the user. High-risk matters stay with the user there. */
async function inOthers(main: Desk, wish: Wish, at: number): Promise<Found> {
  const grave = isGrave(wish.what);
  for (const d of main.others) {
    const plan = d.plan() as ReturnType<Desk["plan"]> | undefined, setting = plan && settingFor(d, { ...(wish.project ? { project: wish.project } : {}) });
    if (!setting) continue;
    for (const p of setting.people) {
      if (!p.chat) continue;
      if (d.api.owner !== plan.owner) d.ready();
      if (d.api.identity() !== plan.owner) break;
      const { messages } = await d.api.read({ chat: p.chat, name: "", scope: "person", peer: p.id, since: at - FRESH_MS - 60_000 }), m = messages.find((x) => x.message_id === wish.message);
      if (!m) continue;
      if (m.deleted || !typedBy(m) || m.sender?.id === plan.owner || awayAt(main.db, at).has(d.app + ":" + p.id)) return { user: "not them" };
      if (grave) return { user: "grave" };
      if (d.trial() || d.get("paused") || d.isShut(p.chat)) return { user: "held" };
      const to = m.reply_to ? messages.find((x) => x.message_id === m.reply_to) : undefined;
      return { word: { chat: p.chat, person: p, text: unmark(m.content!).trim(), at: messageTime(m) ?? 0 /* unknown: too old */, side: d }, setting, grave: false, m, me: plan.owner, meant: !m.reply_to || to?.sender?.id === plan.owner };
    }
  }
  return { user: "nobody" };
}
