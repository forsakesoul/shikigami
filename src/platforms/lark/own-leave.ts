// The user's own leave: from when to when, who decides what meanwhile, and the mark on what is sent for them (docs/oncall.md,
// "When you are on leave yourself"). A sentence of theirs or a session fills in a card; only their own yes to it counts
// (oncall-ask.ts). It lies on top of what is set otherwise and changes none of it, so that nothing has to be put back when
// the days are over: every reader asks leaveNow(), which goes by the date.
import type { Locale } from "../../i18n.ts";
import { localeOf } from "../../i18n.ts";
import { marksOf, setLeaveMark, sample } from "../../mark.ts";
import { atClock, dayKey, dayText, leaves, plus, spanOf, spanText } from "./away.ts";
import type { Person, Scope, Setting } from "./oncall-delegate.ts";
import { ME } from "./card.ts";
import { projectKey } from "./duty.ts";
import type { Desk } from "./oncall.ts";
import type { Within } from "./within.ts";

/** Who decides there; nobody: it waits for the user. */
export type Rule = { scope: Scope; people: Person[]; /** High-risk matters too: ticked by the user in the app, or in their own sentence. No session can set it. */ grave?: true };
/** The days are those of this Mac, `to` is the last day off. */
export type Plan = { from: string; to: string; rules: Rule[]; mark: boolean };
/** `by`: the Lark login that agreed, or "me" without Lark. */
export type OwnLeave = Plan & { by: string; at: number; /** When it began, once it was changed after that. */ since?: number };
/** The last one, once it began: `since` its first moment. `told`: the user knows that it is over. */
export type Back = { from: string; to: string; since: number; ended: number; by: string; told?: boolean; seen?: boolean };
const KEY = "leave:me", LAST = "leave-back", BACK_MS = 30 * 86_400_000, TEN = 10, RULES = 8, DAYS = 120;

/** Agreed to before Lark was connected counts afterwards too. */
const theirs = (desk: Desk, by: string): boolean => by === ME || by === desk.plan()?.owner;
const kept = (desk: Desk): OwnLeave | undefined => { const l = desk.get<OwnLeave | null>(KEY); return l && theirs(desk, l.by) ? l : undefined; };
/** Agreed to, and not over: it may begin later. */
export const ownLeave = (desk: Desk, at = Date.now()): OwnLeave | undefined => { const l = kept(desk); return l && dayKey(at) <= l.to ? l : undefined; };
/** What the user set otherwise, with what holds while they are on leave on top. High-risk matters only where the user said so for this leave. */
export function withLeave(list: Record<string, Setting>, l: OwnLeave | undefined, keyOf: (s: Scope) => string): Record<string, Setting> {
  return l ? { ...list, ...Object.fromEntries(l.rules.map((r) => { const key = keyOf(r.scope); return [key, { key, scope: r.scope, people: r.people, at: l.at, ...(r.grave && r.people.length > 0 ? { grave: true, graveAt: l.at } : {}) } satisfies Setting]; })) } : list;
}
/** The user is on leave now. */
export const leaveNow = (desk: Desk, at = Date.now()): OwnLeave | undefined => { const l = ownLeave(desk, at); return l && l.from <= dayKey(at) ? l : undefined; };
/** When the last one ended: what waited meanwhile has its full time from then on. */
export const leaveEnded = (desk: Desk): number => desk.get<Back | null>(LAST)?.ended ?? 0;
export const backOf = (desk: Desk, at = Date.now()): Back | undefined => { const b = desk.get<Back | null>(LAST); return b && theirs(desk, b.by) && at - b.ended < BACK_MS ? b : undefined; };
/** What was decided or done since then is kept: from the leave that holds, or the last one for a month after it. */
export const keptSince = (desk: Desk, at = Date.now()): number => { const l = leaveNow(desk, at); return Math.min(l ? since(l) : Infinity, backOf(desk, at)?.since ?? Infinity); };
const since = (l: OwnLeave): number => l.since ?? Math.max(l.at, atClock(l.from, 0));

export function check(p: Plan, now = Date.now()): Plan {
  if (p.to < p.from) throw Error("It ends before it begins");
  if (p.to < dayKey(now)) throw Error("These days are over already");
  if (atClock(p.to) - now > DAYS * 86_400_000) throw Error("At most " + DAYS + " days ahead");
  if (p.rules.filter((r) => r.people.length > 0).length > RULES || p.rules.length > 10 * RULES) throw Error("At most " + RULES + " entries for who decides");
  return p;
}
/** Only the user's own yes leads here: decide(), and agreedInApp(). One that is set already is changed: what happened since it began stays part of it. */
export function setOwn(desk: Desk, p: Plan, at = Date.now()): void {
  if (p.to < dayKey(at)) return; // agreed to when it was over
  let was = ownLeave(desk, at);
  // It had begun and now begins later: those days are over.
  if (was && was.from <= dayKey(at) && p.from > dayKey(at)) { endOwn(desk, at); was = undefined; }
  const begun = was && was.from <= dayKey(at) ? since(was) : undefined;
  desk.set(KEY, { ...p, by: desk.me(), at, ...(begun === undefined ? {} : { since: begun }) } satisfies OwnLeave);
  setLeaveMark(p.mark ? { from: p.from, to: p.to } : undefined);
  desk.event("", "leave");
}
/** The user's switch for the words in front, which counts at once. The rest of the leave stays, and so does whether their
 * messages are marked otherwise. False: there is no leave. */
export function markOwn(desk: Desk, on: boolean, at = Date.now()): boolean {
  const l = ownLeave(desk, at);
  if (!l) return false;
  desk.set(KEY, { ...l, mark: on } satisfies OwnLeave);
  setLeaveMark(on ? { from: l.from, to: l.to } : undefined);
  desk.event("", "leave");
  return true;
}
/** One that would begin later begins today. False: there is none, or it has begun. */
export function beginOwn(desk: Desk, at = Date.now()): boolean {
  const l = ownLeave(desk, at);
  if (!l || l.from <= dayKey(at)) return false;
  setOwn(desk, { from: dayKey(at), to: l.to, rules: l.rules, mark: l.mark }, at);
  return true;
}
/** Back, or the days are over. False: there was none. `told`: the user ends it, so they know. */
export function endOwn(desk: Desk, at = Date.now(), told = true): boolean {
  if (!desk.get(KEY)) return false;
  const l = kept(desk), was = l !== undefined && l.from <= dayKey(at);
  desk.db.run("delete from local where k=?", [KEY]);
  // Over is over at midnight, also when nothing ran then.
  if (was) desk.set(LAST, { from: l.from, to: l.to, since: since(l), ended: Math.min(at, atClock(plus(l.to, 1), 0)), by: l.by, ...(told ? { told } : {}) } satisfies Back);
  setLeaveMark(undefined);
  desk.event("", "leave-end");
  return true;
}
/** One look of the service: is it over? And which chats are inside the company, so that the mark may say until when. */
export async function ownRound(desk: Desk, chats: () => string[], at = Date.now()): Promise<void> {
  const l = desk.get<OwnLeave | null>(KEY);
  if (!l) return;
  if (!theirs(desk, l.by) || dayKey(at) > l.to) {
    endOwn(desk, at, false); // the user hears of it at nine (leave-back.ts)
    return;
  }
  if (!l.mark || l.from > dayKey(at)) return;
  let asked = 0;
  for (const chat of new Set(chats())) {
    const seen = desk.get<Within>("within:" + chat);
    if (!/^oc_\w+$/.test(chat) || (seen && at - seen.at < 86_400_000)) continue;
    if (++asked > 3) return; // the rest at the next looks
    let inside: boolean | undefined;
    try { const x = await desk.api.get("im", "chats", "get", "--params", JSON.stringify({ chat_id: chat })); if (typeof x.external === "boolean") inside = !x.external; } catch { /* not known: no date */ }
    desk.set("within:" + chat, { at, inside: inside === true } satisfies Within);
  }
}
/** On leave, what waits for the user comes together once a day: ten o'clock today, and the next one. */
export const ten = (at: number): number => atClock(dayKey(at), TEN);
export const nextTen = (at: number): number => (at < ten(at) ? ten(at) : atClock(plus(dayKey(at), 1), TEN));

// ---- what is said about it ----

const lang = (desk: Desk): Locale => localeOf(desk.get("locale"));
type Words = {
  title: string; ask: (scope: string, who: string) => string; wait: (scope: string) => string; scope: (s: Scope) => string; rest: string; all: string; grave: string; /** Behind somebody who decides these too, what that is, and those above who do not. */ graveToo: string; graveIs: string; graveRest: string; kept: (n: number) => string; mark: (m: string) => string; noMark: string; but: (n: number) => string; free: string; status: string; note: string;
  off: (n: string, days: string) => string; how: string; on: (days: string) => string; onApp: (days: string) => string; alone: string; end: string; over: string; back: string; still: string; until: string; unclear: (part: string) => string; who: (n: string) => string; where: (n: string) => string; again: string; list: string; days: string; notice: string; look: string; backTitle: string; decidedBy: (who: string, t: string) => string; begun: string; notYet: string; change: string; seen: string; undo: string;
};
export const words: Record<Locale, Words> = {
  zh: {
    graveToo: "，高风险的事也由对方定", graveIs: "高风险的事是指：撤不回的、发生产、花钱、删数据、给权限或密钥。写明的人答应了就会做，主动说可以也算，不再等你", graveRest: "上面没写明的人不能定高风险的事，只等你",
    title: "🌴 你的休假", ask: (s, p) => s + "：问 " + p, wait: (s) => s + "：等你回来", scope: (s) => (s.kind === "group" ? "群「" + s.title + "」" : s.kind === "project" ? "项目「" + s.project + "」" : "所有的事"),
    rest: "别的事每天 10 点一起发给你，你没答就一直等", all: "对方答不了的，每天 10 点一起发给你", grave: "撤不回的、发生产、花钱、删数据、给权限或密钥：上面的人不能定，只等你", kept: (n) => "平时设好由别人决定的 " + n + " 处，上面没提到的照旧",
    mark: (m) => "替你发的消息前面写「" + m + "」，确定是公司内部的聊天才写到哪天", noMark: "替你发的消息按平时的设置，不写休假", but: (n) => "单独设过「不带标记」的 " + n + " 处照旧不带", free: "「放手做」开着，休假时照样有效", status: "飞书个人状态要你自己改", note: "交接单写好先给你看，你点发送才发出去",
    off: (n, d) => "⚠️ " + n + " " + d + " 也休假，那几天会发给你", how: "👍 就这样，👎 不设。要改就重新说一句完整的。", on: (d) => "已设好：" + d + " 休假。到期自动恢复，提前回来就回「我回来了」。", onApp: (d) => "已设好：" + d + " 休假。到期自动恢复，提前回来就在 App 的总览里点「结束休假」。", alone: "没连飞书时，休假单上还不能写由谁替你定，什么都没设。只说「我休假到 1月5日」就行。你平时设了谁替你定，照旧，其余的都等你。", end: "结束休假", over: "休假结束了，代为决定和标记已经恢复成平时的设置。",
    back: "休假结束了，代为决定和标记已经恢复成平时的设置。", still: "值班代答没有动，要停就回「式神 我回来了」。", until: "休到哪天？重新说一句，比如「我休假到 1月5日，星图项目的事问顾言」。", unclear: (p) => "没看懂「" + p + "」，什么都没设。可以这样说：「我休假到 1月5日，星图项目的事问顾言，对账的事等我」。",
    who: (n) => "没认出「" + n + "」是哪位同事，什么都没设。请写全名。", where: (n) => "没找到叫「" + n + "」的群或项目，什么都没设。", again: "没有设。要改就重新说一句完整的，比如「我休假到 1月5日，星图项目的事问顾言」。", list: "你的休假", days: "天", notice: "确认你的休假", look: "这几天别人替你定的、AI 自己做的，在 App 的总览和值班标签里。还没动手的可以改主意。", backTitle: "休假这几天", decidedBy: (w, t) => w + " 替你定的 · " + t, begun: "已动手", notYet: "还没动手", change: "改成不同意", seen: "看过了", undo: "怎么撤回：",
  },
  en: {
    graveToo: ", high-risk matters too", graveIs: "High-risk matters are what cannot be undone, production releases, spending, deleting data, access and secrets. With a yes from the people marked so, also one they give unasked, it is done without waiting for you", graveRest: "The others above do not decide high-risk matters: those wait for you",
    title: "🌴 Your leave", ask: (s, p) => s + ": ask " + p, wait: (s) => s + ": waits for you", scope: (s) => (s.kind === "group" ? "Group " + s.title : s.kind === "project" ? "Project " + s.project : "Everything"),
    rest: "Anything else comes to you, once a day at 10:00, and waits until you answer", all: "What they cannot answer comes to you, once a day at 10:00", grave: "What cannot be undone, production releases, spending, deleting data, access and secrets: not for the people above, only you", kept: (n) => "Where somebody decides for you already (" + n + "), that stays, unless it is named above",
    mark: (m) => "Messages sent for you start with “" + m + "”. The date is added only in chats known to be inside the company", noMark: "Messages sent for you follow the usual setting and do not mention the leave", but: (n) => n + (n === 1 ? " person or chat" : " people or chats") + " set to no mark stay without one", free: "Free hand is on and stays on", status: "Your Lark status is yours to change", note: "A handover note is written for you to look at, and goes out only when you press send",
    off: (n, d) => "⚠️ " + n + " is on leave too, " + d + ": on those days it comes to you", how: "👍 set it, 👎 do not. To change something, write the whole sentence again.", on: (d) => "Set: on leave " + d + ". It ends by itself. If you are back earlier, reply “I'm back”.", onApp: (d) => "Set: on leave " + d + ". It ends by itself. If you are back earlier, press End leave on the Overview of the app.", alone: "Without Lark a leave cannot name who decides for you yet, so nothing is set. Just write “I'm on leave until Jan 5”. People you have set to decide for you go on doing so; everything else waits for you.", end: "End leave", over: "Your leave is over. Who decides and the mark are as usual again.",
    back: "Your leave is over. Who decides and the mark are as usual again. ", still: "On-call goes on answering. To stop that, write “Shikigami take back”.", until: "Until when? Write it again, such as “I'm on leave until Jan 5, ask Tess about Atlas”.", unclear: (p) => "I did not understand “" + p + "”, so nothing is set. Write it like “I'm on leave until Jan 5, ask Tess about Atlas, billing can wait for me”.",
    who: (n) => "I do not know which colleague " + n + " is, so nothing is set. Write the full name.", where: (n) => "There is no group or project called " + n + ", so nothing is set.", again: "Nothing is set. To change it, write the whole sentence again, such as “I'm on leave until Jan 5, ask Tess about Atlas”.", list: "Your leave", days: "days", notice: "Confirm your leave", look: " What others decided for you and what the sessions did is on the Overview in the app and on the on-call tab. What has not begun you can still change.", backTitle: "While you were away", decidedBy: (w, t) => w + " decided this for you · " + t, begun: "begun", notYet: "not begun", change: "Change to no", seen: "Seen", undo: "To undo: ",
  },
  ja: {
    graveToo: "（高リスクのことも含む）", graveIs: "高リスクのこととは、元に戻せないこと、本番リリース、支払い、データ削除、権限や秘密情報です。明記した人が承認すれば（自分から言った場合も含む）、あなたを待たずに進めます", graveRest: "明記していない人は高リスクのことを決められず、あなたを待ちます",
    title: "🌴 あなたの休暇", ask: (s, p) => s + "：" + p + " さんに確認", wait: (s) => s + "：あなたの復帰を待つ", scope: (s) => (s.kind === "group" ? "グループ「" + s.title + "」" : s.kind === "project" ? "プロジェクト「" + s.project + "」" : "すべて"),
    rest: "ほかの件はあなたに届きます。毎日 10 時に 1 通にまとめ、返事があるまで待ちます", all: "代わりの人が答えられない件は、毎日 10 時にまとめて届きます", grave: "元に戻せないこと、本番リリース、支払い、データ削除、権限や秘密情報：上の人は決められず、あなただけが決めます", kept: (n) => "普段から他の人が決める設定 " + n + " 件は、上に書いたもの以外そのままです",
    mark: (m) => "代わりに送るメッセージの先頭に「" + m + "」と付けます。日付は社内と確認できたチャットだけに付けます", noMark: "代わりに送るメッセージは普段の設定のままで、休暇とは書きません", but: (n) => "「印なし」にした " + n + " 件はそのまま付けません", free: "「おまかせ」はオンのまま有効です", status: "Lark のステータスはご自身で変更してください", note: "引き継ぎメモはまずあなたに見せます。送信を押すまで送りません",
    off: (n, d) => "⚠️ " + n + " さんも " + d + " は休暇です。その間はあなたに届きます", how: "👍 設定する、👎 設定しない。変えるときは、もう一度文全体を送ってください。", on: (d) => "設定しました：" + d + " 休暇。期間が過ぎると自動で戻ります。早く戻ったら「戻りました」と返信してください。", onApp: (d) => "設定しました：" + d + " 休暇。期間が過ぎると自動で戻ります。早く戻ったら、アプリの概要で「休暇を終える」を押してください。", alone: "Lark をつないでいないと、休暇の設定で代わりに決める人はまだ指定できません。何も設定していません。「1月5日まで休暇です」とだけ書いてください。普段から設定している人はそのまま代わりに決め、それ以外はあなたを待ちます。", end: "休暇を終える", over: "休暇が終わりました。代わりに決める人と印は普段の設定に戻りました。",
    back: "休暇を終えました。代わりに決める人と印は普段の設定に戻りました。", still: "当番の返信は続いています。止めるには「Shikigami 解除」と送ってください。", until: "いつまでですか。「1月5日まで休暇です、アトラスの件は田中さんに聞いて」のように送り直してください。", unclear: (p) => "「" + p + "」が分からなかったので、何も設定していません。「1月5日まで休暇です、アトラスの件は田中さんに聞いて」のように書いてください。",
    who: (n) => "「" + n + "」がどなたか分からないので、何も設定していません。氏名を正確に書いてください。", where: (n) => "「" + n + "」というグループやプロジェクトがないので、何も設定していません。", again: "設定していません。変えるときは「1月5日まで休暇です、アトラスの件は田中さんに聞いて」のように、もう一度文全体を送ってください。", list: "あなたの休暇", days: "日", notice: "休暇の確認", look: "休暇中に他の人が決めたことと AI が行ったことは、アプリの概要と当番タブで確認できます。まだ始まっていないものは変更できます。", backTitle: "休暇中のこと", decidedBy: (w, t) => w + " さんが代わりに決定 · " + t, begun: "着手済み", notYet: "未着手", change: "却下に変える", seen: "確認した", undo: "戻し方: ",
  },
  es: {
    graveToo: ", también lo de alto riesgo", graveIs: "Alto riesgo es lo que no se puede deshacer, producción, gastos, borrar datos, accesos y secretos. Con el sí de quienes están marcados, también si lo dan sin que se les pregunte, se hace sin esperarte", graveRest: "Los demás de arriba no deciden lo de alto riesgo: eso te espera",
    title: "🌴 Tus vacaciones", ask: (s, p) => s + ": pregunta a " + p, wait: (s) => s + ": espera a que vuelvas", scope: (s) => (s.kind === "group" ? "Grupo " + s.title : s.kind === "project" ? "Proyecto " + s.project : "Todo"),
    rest: "Lo demás te sigue llegando, una vez al día a las 10:00, y espera tu respuesta", all: "Lo que no puedan responder te llega una vez al día, a las 10:00", grave: "Lo que no se puede deshacer, producción, gastos, borrar datos, accesos y secretos: no lo deciden ellos, solo tú", kept: (n) => "Donde ya decide otra persona por ti (" + n + "), sigue igual, salvo lo dicho arriba",
    mark: (m) => "Los mensajes que envío por ti empiezan por «" + m + "». La fecha solo se pone en chats que constan como internos", noMark: "Los mensajes que envío por ti siguen el ajuste normal y no mencionan las vacaciones", but: (n) => n + (n === 1 ? " persona o chat" : " personas o chats") + " sin marca siguen sin ella", free: "«Mano libre» está activada y sigue así", status: "Tu estado en Lark lo cambias tú", note: "La nota de traspaso la ves tú primero y solo sale cuando pulses enviar",
    off: (n, d) => "⚠️ " + n + " también está de vacaciones, " + d + ": esos días te llega a ti", how: "👍 activarlo, 👎 no. Para cambiar algo, escribe otra vez la frase entera.", on: (d) => "Hecho: vacaciones " + d + ". Termina solo. Si vuelves antes, responde «ya volví».", onApp: (d) => "Hecho: vacaciones " + d + ". Termina solo. Si vuelves antes, pulsa «Terminar vacaciones» en el resumen de la app.", alone: "Sin Lark, al anunciar tus vacaciones aún no puedes indicar quién decide por ti, y no he activado nada. Escribe solo «estoy de vacaciones hasta el 5 de enero». Quienes ya hayas fijado siguen decidiendo por ti; lo demás te espera.", end: "Terminar vacaciones", over: "Tus vacaciones han terminado. Quién decide y la marca vuelven a ser los de siempre.",
    back: "Tus vacaciones han terminado. Quién decide y la marca vuelven a ser los de siempre. ", still: "La guardia sigue respondiendo. Para pararla, escribe «Shikigami retomar».", until: "¿Hasta cuándo? Escríbelo otra vez, como «estoy de vacaciones hasta el 5 de enero, pregunta a Ana sobre Atlas».", unclear: (p) => "No entendí «" + p + "» y no he activado nada. Escríbelo así: «estoy de vacaciones hasta el 5 de enero, pregunta a Ana sobre Atlas».",
    who: (n) => "No sé qué colega es " + n + " y no he activado nada. Escribe el nombre completo.", where: (n) => "No hay ningún grupo ni proyecto llamado " + n + " y no he activado nada.", again: "No he activado nada. Para cambiarlo, escribe otra vez la frase entera, como «estoy de vacaciones hasta el 5 de enero, pregunta a Ana sobre Atlas».", list: "Tus vacaciones", days: "días", notice: "Confirma tus vacaciones", look: " Lo que otros decidieron por ti y lo que hicieron las sesiones está en el resumen de la app y en la pestaña de guardia. Lo que no ha empezado aún se puede cambiar.", backTitle: "Mientras no estabas", decidedBy: (w, t) => w + " lo decidió por ti · " + t, begun: "ya empezó", notYet: "sin empezar", change: "Cambiar a no", seen: "Visto", undo: "Para deshacer: ",
  },
};
const people = (r: Rule, l: Locale) => r.people.map((p) => p.name).join(l === "zh" || l === "ja" ? "、" : ", ");
export const ruleLine = (r: Rule, l: Locale): string => { const w = words[l]; return r.people.length > 0 ? w.ask(w.scope(r.scope), people(r, l)) + (r.grave ? w.graveToo : "") : w.wait(w.scope(r.scope)); };
const graveLines = (p: Plan, w: Words): string[] => { const named = p.rules.filter((r) => r.people.length > 0), some = named.some((r) => r.grave), not = named.some((r) => !r.grave); return some ? ["· " + w.graveIs, ...(not ? ["· " + w.graveRest] : [])] : ["· " + w.grave]; };
/** What the user agrees to, all of it. */
export function card(desk: Desk, p: Plan, o: { free: boolean; kept: number }, l = lang(desk)): string {
  const w = words[l], m = marksOf(), bare = [...Object.values(m.people), ...Object.values(m.chats)].filter((x) => !x).length;
  const off = leaves(desk.db).filter((x) => x.from <= p.to && x.to >= p.from && p.rules.some((r) => r.people.some((q) => q.id === x.who)));
  return [w.title + "  " + spanText(p, l), "", ...p.rules.map((r) => "· " + ruleLine(r, l)), "· " + (p.rules.some((r) => r.scope.kind === "all" && r.people.length > 0) ? w.all : w.rest), ...(p.rules.some((r) => r.people.length > 0) ? [...graveLines(p, w), "· " + w.note] : []), ...(o.kept > 0 ? ["· " + w.kept(o.kept)] : []),
    "· " + (p.mark ? w.mark(sample(l)) : w.noMark), ...(p.mark && bare > 0 ? ["· " + w.but(bare)] : []), ...(o.free ? ["· " + w.free] : []), ...(desk.plan() ? ["· " + w.status] : []), ...off.map((x) => w.off(x.name, spanText(x, l)))].join("\n");
}
export const setText = (p: Plan, l: Locale, lark = true): string => words[l][lark ? "on" : "onApp"](p.from === p.to ? dayText(p.to, l) : spanText(p, l));
/** Without Lark a leave names nobody; the usual settings of the other apps go on (../side-deputy.ts). A string: what to tell the user instead. */
export const planAlone = (said: Extract<Said, { span: unknown }>, l: Locale): Plan | string =>
  said.span === "open" ? words[l].until : said.parts.some((p) => p.who) ? words[l].alone : { ...said.span, rules: [], mark: said.mark };
/** A plain yes in words. Anything else is no yes to a card. */
export const agrees = (text: string): boolean => /^(?:好的?|可以的?|行|同意|确认|没问题|ok(?:ay)?|yes|sure|はい|承認|お願いします|vale|sí|si)[\s。.!！]*$/iu.test(text.trim());

// ---- a sentence of the user ----

export type Said = { back: true } | { span: { from: string; to: string } | "open"; parts: Part[]; mark: boolean; /** They said that the people named decide high-risk matters too. */ grave?: true } | { unclear: string };
export const isBack = (text: string): boolean => { const s = ownSaid(text); return s !== undefined && "back" in s; };
/** `where` "" means everything; no `who`: it waits for the user. */
export type Part = { where: string; kind?: "group" | "project"; who?: string[] };
const START = /^(?:我|本人)(?:要|会|想|打算|准备)?|^(?:私は?|自分は)|^i(?:['’]m| am|['’]ll be| will be)(?: going)?\s+|^(?:yo )?(?:estoy|estar[eé]|me voy|voy a estar|me tomo)\s+/iu;
const BACK = /^(?:我(?:已经|今天|提前)?(?:休完假)?回来(?:上班)?了|i['’]?m back|i am back|(?:私は)?(?:休暇から)?戻りました|ya (?:volv[ií]|estoy de vuelta)|he vuelto)[\s。.!！]*$/iu;
const EVERYTHING = /^(?:其他|其它|其余|别的|剩下|所有|全部|一切)?(?:的|所有的?)?(?:事情?)?$|^(?:everything|anything|all)(?: else)?$|^(?:他|ほか|その他|すべて|全部)(?:の件|のこと)?$|^(?:todo(?: lo dem[aá]s)?|lo dem[aá]s)$/iu;
const NO_MARK = /^(?:消息)?(?:不用|不要|不|别)(?:带|加|写|标)(?:休假)?(?:的)?标记$|^(?:no|without(?: the)?) (?:leave )?mark$|^(?:休暇の)?印(?:は|を)?(?:付け|つけ)ないで(?:ください)?$|^sin marca$/iu;
/** Said of those named in the same sentence. */
const GRAVE_TOO = /^高风险(?:的)?(?:事情?)?(?:也|都|也都)(?:可以)?(?:由|归|让|问|交给)?(?:他|她|他们|她们|对方|这个人|这些人)(?:们)?(?:来)?(?:定|决定)$|^(?:and )?(?:they|he|she) (?:also )?decides? (?:on )?high[- ]risk (?:matters|things)(?: too| as well)?$|^high[- ]risk (?:matters|things) too$|^高リスクのこと(?:も|は)(?:任せ(?:ます|る)|その人が決め(?:ます|る))$|^(?:y )?(?:también )?lo de alto riesgo(?: también)?$/iu;
const lists = (s: string) => s.split(/\s*(?:、|\/|和|跟|与|\band\b|と|\by\b)\s*/iu).map((x) => x.replace(/(?:さん|くん)$/u, "").trim()).filter(Boolean);
function part(s: string): Part | undefined {
  const place = (raw: string, who?: string[]): Part | undefined => {
    const x = raw.trim().replace(/^(?:the |el |la )/iu, "").replace(/(?:的|里的?|の)$/u, "");
    if (EVERYTHING.test(x)) return { where: "", ...(who ? { who } : {}) };
    const g = /^(?:群|group |grupo |グループ)\s*[「"“]?(.+?)[」"”]?$/iu.exec(x) ?? /^[「"“]?(.+?)[」"”]?\s*(?:群里?|这个群|グループ| group)$/iu.exec(x), p = /^(?:项目|project |proyecto |プロジェクト)\s*[「"“]?(.+?)[」"”]?$/iu.exec(x) ?? /^[「"“]?(.+?)[」"”]?\s*(?:这个项目|项目|プロジェクト| project)$/iu.exec(x), name = (g ?? p)?.[1] ?? x.replace(/^[「"“]|[」"”]$/gu, "");
    return name.trim() === "" || name.length > 60 ? undefined : { where: name.trim(), ...(g ? { kind: "group" as const } : p ? { kind: "project" as const } : {}), ...(who ? { who } : {}) };
  };
  let m = /^(.*?)(?:的)?(?:事情?|请示)?(?:都|就|先)?等我(?:回来)?(?:再说|再定)?$/u.exec(s) ?? /^(.+?) (?:can wait|waits?)(?: for me| until i['’]?m back)?$/iu.exec(s) ?? /^(.+?)(?:の件|のこと)?は(?:私の)?(?:復帰|戻る)(?:を|まで)?待(?:って|つ)(?:ください)?$/u.exec(s) ?? /^(.+?) (?:me espera|espera a que vuelva)$/iu.exec(s);
  if (m) return place(m[1]!);
  m = /^(.*?)(?:的)?(?:事情?|请示)?(?:都|就|先)?(?:问|找|交给|让|由)\s*(.+?)(?:来)?(?:定|决定|处理|负责|管)?$/u.exec(s) ?? /^(.+?)(?:の件|のこと)?は(.+?)(?:に(?:聞いて|確認して|任せ(?:て|ます|る))|が決め(?:ます|る))(?:ください)?$/u.exec(s);
  if (m) return place(m[1]!, lists(m[2]!));
  m = /^(?:please )?ask (.+?) (?:about|for) (.+)$/iu.exec(s) ?? /^(?:pregunta|preg[uú]ntale|consulta) a (.+?) (?:sobre|por) (.+)$/iu.exec(s) ?? /^(.+?) decides (?:about |on |for )?(.+)$/iu.exec(s);
  return m ? place(m[2]!, lists(m[1]!)) : undefined;
}
/** Undefined: it is about something else. */
export function ownSaid(text: string, now = Date.now()): Said | undefined {
  const s = text.replace(/^(?:式神|shikigami)[，,:： ]*/i, "").replace(/(\d)\s*([年月日号])\s*(?=\d|[^\d\s]|$)/gu, "$1$2").replace(/(到|至)\s+(?=\d)/gu, "$1").trim();
  if (s === "" || s.length > 300 || /[?？]\s*$/.test(s)) return undefined;
  if (BACK.test(s)) return { back: true };
  const parts = s.split(/[，,；;。\n]+|(?<=です|ます|休み|休暇)、|\.(?=\s|$)/u).map((x) => x.trim()).filter(Boolean), first = parts[0] ?? "", lead = START.exec(first);
  // Japanese leaves "I" out: then the sentence is all about the days.
  const span = lead ? spanOf(first.slice(lead[0].length), now) : /まで.*休|休暇(?:です|を取り)/u.test(first) ? spanOf("は" + first, now) : undefined;
  if (span === undefined) return undefined;
  const out: Part[] = [];
  let mark = true, grave = false;
  for (const x of parts.slice(1)) {
    if (GRAVE_TOO.test(x)) { grave = true; continue; }
    if (NO_MARK.test(x)) { mark = false; continue; }
    const p = part(x.replace(/^(?:and|y|另外|还有|然后|それと)\s*/iu, ""));
    if (!p || p.who?.length === 0) return { unclear: x.slice(0, 40) };
    out.push(p);
  }
  if (grave && !out.some((p) => p.who)) return { unclear: parts.find((x) => GRAVE_TOO.test(x))!.slice(0, 40) };
  return { span, parts: out, mark, ...(grave ? { grave: true as const } : {}) };
}
/** The names in it as people, groups and projects. A string: what to tell the user instead. */
export function plan(said: Extract<Said, { span: unknown }>, know: { person: (name: string) => { key: string; name: string } | "several" | undefined; groups: readonly { chat: string; name: string }[]; project: (name: string) => { name: string; also: string[]; known: boolean } }, l: Locale): Plan | string {
  const w = words[l];
  if (said.span === "open") return w.until;
  const rules: Rule[] = [];
  for (const p of said.parts) {
    const who: Person[] = [];
    for (const n of p.who ?? []) { const x = know.person(n); if (!x || x === "several" || !/^ou_\w+$/.test(x.key)) return w.who(n); if (!who.some((y) => y.id === x.key)) who.push({ id: x.key, name: x.name }); }
    let scope: Scope = { kind: "all" };
    if (p.where !== "") {
      const groups = p.kind === "project" ? [] : know.groups.filter((g) => /^oc_\w+$/.test(g.chat) && g.name.trim().toLowerCase() === p.where.toLowerCase()), project = p.kind === "group" ? undefined : know.project(p.where);
      if (groups.length === 1 && !project?.known) scope = { kind: "group", chat: groups[0]!.chat, title: groups[0]!.name };
      else if (groups.length === 0 && project && (project.known || p.kind === "project") && projectKey(project.name) !== "") scope = { kind: "project", project: project.name, names: project.also };
      else return w.where(p.where);
    }
    rules.push({ scope, people: who, ...(said.grave && who.length > 0 ? { grave: true as const } : {}) });
  }
  return { ...said.span, rules, mark: said.mark };
}
