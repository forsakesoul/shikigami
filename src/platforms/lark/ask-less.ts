// What a session can find out or settle itself does not go to the user (docs/oncall.md). A request says what was looked up
// and what the session advises. A fact, or a choice that can be taken back, is handed back once; asked again it goes through,
// so nothing gets stuck here. What only the user can give is never held up.
import type { Locale } from "../../i18n.ts";
import type { Knower } from "../../sessions/near.ts";
import { terms } from "../../sessions/near.ts";
import type { Desk } from "./oncall.ts";
import { graveHits } from "./request.ts";

/** fact: can be looked up. choice: can be taken back. user: only they can give it. unclear: goes to them. */
export type Kind = "fact" | "choice" | "user" | "unclear";
export const LEAST = 8, MOST = 300;

/** Touches what others use, or cannot be had back. Whoever has no free hand asks before that, also in a test environment. */
const TOUCHES = /生产|正式|线上|测试环境|预发|环境|发布|上线|部署|重启|停机|停掉|回滚|迁移|数据库|删|清空|清理|覆盖|强推|合并到|推送|花钱|费用|付费|购买|预算|额度|权限|密钥|密码|账号|帐号|授权|证书|对外|公开|通知(?:大家|用户|客户)|\b(?:prod\w*|staging|test environment|releas\w*|deploy\w*|restart\w*|roll ?back|migrat\w*|databases?|delet\w*|remov\w*|drop|overwrit\w*|force[- ]push|push|merge|cost\w*|pay\w*|buy|budget|permissions?|access|secrets?|keys?|tokens?|passwords?|accounts?|public\w*|customers?)\b|本番|検証環境|公開|再起動|移行|データベース|削除|上書き|費用|購入|予算|権限|鍵|パスワード|アカウント|顧客|(?<!\p{L})(?:producci[oó]n|entorno|public\p{L}+|despl[ei]\p{L}+|reinici\p{L}+|migra\p{L}+|base de datos|borr\p{L}+|elimin\p{L}+|sobrescrib\p{L}+|cost\p{L}+|pag(?:o|ar|a)|comprar?|presupuesto|permisos?|acceso|claves?|contraseñas?|cuentas?|clientes?)(?!\p{L})/iu;
/** Their own wish, time or word. */
const THEIRS = /你(?:本人|自己|想|希望|喜欢|偏好|更(?:想|喜欢)|愿意|同意|有空|方便|打算|答应|承诺|认识|那天|明天|下周)|您(?:本人|想|希望|同意|有空|方便)|你的(?:安排|行程|时间|意愿|想法|偏好|私人|家)|请假|出差|\b(?:do you (?:want|like|prefer|agree)|would you (?:like|prefer)|are you (?:free|ok|okay|fine)|your (?:plans?|schedule|calendar|preference|wish|family|home))\b|ご?都合|ご本人|希望(?:します|されます|は)|(?:お?好み|ご?予定)|(?<!\p{L})(?:quieres|prefieres|te gusta|te parece bien|est[aá]s de acuerdo|tu (?:agenda|horario|preferencia|familia|casa))(?!\p{L})/iu;
const CHOICE = /还是|要不要|哪(?:种|一种|个方案|个写法|个名字)|选哪|先做哪|怎么命名|叫什么(?:名字|好)|\b(?:should I|shall I|which (?:one|option|approach|name|way|first)|or (?:should|rather))\b|それとも|どちら|どっち|どの(?:案|方法|名前)|(?<!\p{L})(?:cu[aá]l (?:prefier\p{L}*|uso|opci[oó]n)|qu[eé] (?:opci[oó]n|nombre|enfoque)|deber[ií]a|lo hago)(?!\p{L})/iu;
const FACT = /在哪|哪(?:个|里|儿|台|份|条)|谁(?:负责|写的|在做|管)|是谁|是什么|什么(?:意思|状态|情况|版本|时候(?:改|上|发|加)的)|是不是|有没有|是否|为什么|怎么(?:调用|配置|启动|运行|用|跑|连)|\b(?:where (?:is|are|does|do|can)|who (?:owns|wrote|is|handles)|what (?:is|are|does|version|state)|why (?:does|is|do|did)|is there|are there|does (?:it|the|this)|how (?:do|does|is) )|どこ|誰が|だれが|何です|なぜ|ありますか|どう(?:やって|呼び)|(?<!\p{L})(?:d[oó]nde (?:est[aá]|se)|qui[eé]n (?:lleva|escribi[oó]|es)|qu[eé] (?:es|significa|versi[oó]n|estado)|por qu[eé]|hay alg[uú]n)(?!\p{L})/iu;
const QUESTION = /[?？]|[吗呢么](?=[\s。！!]|$)|ですか|ますか/u;
/** By the words alone. In doubt it is not a fact and not a choice: wrongly handed back costs the user more than one question. */
export function kindOf(text: string): Kind {
  const t = text.normalize("NFC");
  if (graveHits(t).length > 0 || TOUCHES.test(t) || THEIRS.test(t)) return "user";
  if (CHOICE.test(t)) return "choice";
  return QUESTION.test(t) && FACT.test(t) ? "fact" : "unclear";
}

type Back = { at: number; text: string };
const DAY = 86_400_000, SOON = 10 * 60_000;
/** The same matter in other words: most of what the shorter one is about is in the other too. */
export function sameWords(a: string, b: string): boolean {
  const x = terms(a), y = terms(b), least = Math.min(x.size, y.size);
  return a.trim() === b.trim() || (least > 0 && [...x].filter((t) => y.has(t)).length / least >= 0.5);
}
/** Whether this one is handed back. Noted here, so that the same matter goes through the next time, and so does whatever the session asks right after. */
export function handBack(desk: Desk, owner: string, text: string, at = Date.now()): Extract<Kind, "fact" | "choice"> | undefined {
  const kind = kindOf(text);
  if (kind !== "fact" && kind !== "choice") return undefined;
  const k = "asked-back:" + owner, had = (desk.get<Back[] | null>(k) ?? []).filter((b) => at - b.at < DAY);
  if (had.some((b) => at - b.at < SOON || sameWords(b.text, text))) return undefined;
  desk.set(k, [...had, { at, text: text.slice(0, 300) }].slice(-20));
  return kind;
}

const WHERE = "Look in the code, the logs, the chat (its history), who does what (shikigami oncall know <person or module>), and what other sessions know (ocs dm <address> '<question>')";
const knows = (list: readonly Knower[]): string => (list.length === 0 ? "" : " These sessions may know: " + list.map((k) => k.address + (k.closed ? " (closed: shikigami open " + k.address + " --behind first)" : "")).join(", ") + ".");
/** Why a request without them does not go out; undefined when both are there. */
export function lacksWork(checked: string | undefined, advise: string | undefined, list: readonly Knower[] = []): string | undefined {
  const no = [...((checked?.trim().length ?? 0) < LEAST ? ["--checked '<where you looked and what you found>'"] : []), ...((advise?.trim().length ?? 0) < 4 ? ["--advise '<what you would do, and why>'"] : [])];
  if (no.length === 0) return undefined;
  return "Not asked yet: the user answers better when the work is done. Missing: " + no.join(" and ") + ". " + WHERE + "." + knows(list) + " If that settles it, do not ask. What can be taken back you decide yourself, and tell the user afterwards. Only what they alone can give goes to them: what cannot be undone, money, access and secrets, their own wishes and plans. Ask everything at once.";
}
export const backText = (kind: "fact" | "choice", list: readonly Knower[] = []): string => (kind === "fact"
  ? "Not asked yet: this reads like something that can be found out. " + WHERE + "." + knows(list)
  : "Not asked yet: this reads like a choice that can be taken back. Take what you advise, go on, and tell the user what you chose and how to change it.") + " If only the user can say it, run the same command again: it goes to them.";

export const workWords: Record<Locale, { checked: string; advise: string }> = {
  zh: { checked: "🔎 查过：", advise: "💡 建议：" }, en: { checked: "🔎 Looked up: ", advise: "💡 Advice: " },
  ja: { checked: "🔎 調べたこと: ", advise: "💡 提案: " }, es: { checked: "🔎 Ya se miró: ", advise: "💡 Propuesta: " },
};
