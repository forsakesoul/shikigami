// One yes for a kind of work: for some hours, the named sessions do what the scope says without asking, as long as it
// can be undone, and note it first. The user gets a summary twice a day and can end it at any time. Nothing here can
// check what a session really does; the scope, the notes and the undo are what the user has.
import { ME } from "./card.ts";
import { randomUUID } from "node:crypto";
import type { Desk } from "./oncall.ts";
import { localeOf, type Locale } from "../../i18n.ts";
import { dayAt } from "../../daily.ts";
import { forgetNotice, gist, tell, toSelf } from "./notify.ts";
import { keptSince } from "./own-leave.ts";

export const HOURS = 72;
/** The user lets every session do what can be undone, until they switch it off. Kept like a mandate for everybody. */
export const FREE = "free";
const FOREVER = Date.UTC(9999, 0);
export type Did = { at: number; by: string; what: string; undo: string; told?: boolean };
export type Mandate = { id: string; owner: string; with: string[]; text: string; /** The user's login that gave it. */ by: string; at: number; until: number; ended?: number; did: Did[] };
const KEEP_MS = 14 * 86_400_000, SLOTS = [9, 21], LEFT = 20;

const all = (desk: Desk): Mandate[] => (desk.db.query("select v from local where k glob 'mandate:*' and v!='null' order by rowid").all() as { v: string }[]).map((r) => JSON.parse(r.v) as Mandate).sort((a, b) => a.at - b.at);
const save = (desk: Desk, m: Mandate) => desk.set("mandate:" + m.id, m);
export const active = (desk: Desk, at = Date.now()): Mandate[] => all(desk).filter((m) => !m.ended && m.until > at && (m.by === desk.me() || m.by === ME));
/** Those that a session works under. */
export const covers = (desk: Desk, session: string, at = Date.now()): Mandate[] => active(desk, at).filter((m) => m.id === FREE || m.owner === session || m.with.includes(session));
export const isFree = (desk: Desk, at = Date.now()): boolean => active(desk, at).some((m) => m.id === FREE);
export function setFree(desk: Desk, on: boolean, at = Date.now()): void {
  if (!on) { end(desk, FREE, at); return; }
  if (isFree(desk, at)) return;
  save(desk, { id: FREE, owner: "*", with: [], text: "", by: desk.me(), at, until: FOREVER, did: desk.get<Mandate | null>("mandate:" + FREE)?.did ?? [] });
}

/** The user said yes. */
export function grant(desk: Desk, a: { id: string; owner: string; text: string }, o: { hours: number; with: string[] }, at: number): void {
  save(desk, { id: a.id, owner: a.owner, with: o.with, text: a.text, by: desk.me(), at, until: at + o.hours * 3_600_000, did: [] });
}
export function end(desk: Desk, id: string, at = Date.now()): boolean {
  return desk.db.transaction(() => {
    const m = desk.get<Mandate | null>("mandate:" + id);
    if (!m || m.ended || m.until <= at) return false;
    save(desk, { ...m, ended: at, until: Math.min(m.until, at) });
    return true;
  }).immediate();
}

/** Notes what a session is about to do. Throws when it has no yes for it. */
export function note(desk: Desk, session: string, what: string, undo: string, id?: string, at = Date.now()): Mandate {
  if (!what.trim() || !undo.trim() || what.length > 500 || undo.length > 500) throw Error("act '<what you do now, and why>' --undo '<how to take it back>' [--under <id>], at most 500 characters each. What cannot be taken back needs its own oncall ask");
  return desk.db.transaction(() => {
    const mine = covers(desk, session, at), m = id ? mine.find((x) => x.id === id) : mine.find((x) => x.id === FREE) ?? mine[0];
    if (!m) throw Error("No mandate of the user covers this session now. Ask once for a scope: oncall ask --for <hours> [--with <sessions>] '<scope>'");
    if (!id && m.id !== FREE && mine.length > 1) throw Error("Several mandates cover this session: add --under " + mine.map((x) => x.id).join(" or "));
    const since = keptSince(desk, at), next = { ...m, did: [...m.did.filter((d) => !d.told || at - d.at < KEEP_MS || d.at >= since), { at, by: session, what: what.trim(), undo: undo.trim() }] };
    save(desk, next);
    return next;
  }).immediate();
}

export const mandateWords: Record<Locale, { list: string; until: (t: string, n: number) => string; recall: string; terms: (hours: number, who: string[]) => string; title: (o: string) => string; how: string; told: string }> = {
  zh: { list: "你给的授权", until: (t, n) => "到 " + t + "，做了 " + n + " 件", recall: "收回", title: (o) => "🗝 请你给一次授权（" + o + "）", told: "有会话请你给一次授权",
    terms: (h, who) => "🗝 从你同意起 " + h + " 小时内，" + who.join("、") + " 在上面的范围里，能撤回的事直接做，不再逐条问。每件先记下做什么、怎么撤回，9 点和 21 点汇总给你。删数据、花钱、给权限、看或换密钥、会影响正常用户的，仍然单独问你。",
    how: "👍 授权，👎 不授权，也可以直接回复怎么改。以后回复这条「收回」，马上停。" },
  en: { list: "Mandates you gave", until: (t, n) => "until " + t + ", " + n + " done", recall: "Take back", title: (o) => "🗝 Asks for one yes to a kind of work (" + o + ")", told: "A session asks for a mandate",
    terms: (h, who) => "🗝 For " + h + " hours after your yes, " + who.join(", ") + " may do what is in the scope above without asking each time, if it can be undone. Each step is noted first with how to undo it, and you get a summary at 9:00 and 21:00. Deleting data, spending, access, reading or changing secrets, and anything that affects normal users still come to you one by one.",
    how: "👍 yes, 👎 no, or reply with what to change. Reply “stop” to this message later to end it at once." },
  ja: { list: "まとめて許可した作業", until: (t, n) => t + " まで、" + n + " 件実行", recall: "取り消す", title: (o) => "🗝 作業をまとめて許可してください（" + o + "）", told: "セッションがまとめての許可を求めています",
    terms: (h, who) => "🗝 承認から " + h + " 時間、" + who.join("、") + " は上の範囲内で、元に戻せる作業を確認なしで行います。内容と戻し方を先に記録し、9 時と 21 時にまとめて知らせます。データ削除、支払い、権限、秘密情報の閲覧や変更、一般ユーザーに影響することは、これまでどおり個別に確認します。",
    how: "👍 許可、👎 却下。変更点を返信しても構いません。あとでこのメッセージに「取り消す」と返信すると、すぐに止まります。" },
  es: { list: "Permisos que diste", until: (t, n) => "hasta " + t + ", " + n + " hechas", recall: "Retirar", title: (o) => "🗝 Pide un solo sí para un tipo de trabajo (" + o + ")", told: "Una sesión pide un permiso",
    terms: (h, who) => "🗝 Durante " + h + " horas desde tu sí, " + who.join(", ") + " puede hacer lo que dice el alcance sin preguntar cada vez, si se puede deshacer. Cada paso se anota antes con cómo deshacerlo, y recibes un resumen a las 9:00 y a las 21:00. Borrar datos, gastar, dar accesos, leer o cambiar secretos y lo que afecte a usuarios normales se te sigue preguntando aparte.",
    how: "👍 sí, 👎 no, o responde qué cambiar. Más tarde, responde «retirar» a este mensaje para pararlo al momento." },
};
export const freeWords: Record<Locale, { title: string; on: string; off: string; state: (n: number) => string; hint: string; confirm: string; back: string; final: string; noted: string }> = {
  zh: { title: "放手做", on: "打开", off: "关掉", state: (n) => "开着，做了 " + n + " 件", hint: "关着。打开后，能撤回的事会话直接做，不再问你",
    confirm: "打开「放手做」？所有会话，能撤回的事都直接做，不再问你，包括发生产、改测试环境、临时放开权限。每件先记下做什么、怎么撤回，9 点和 21 点汇总给你。删数据、花钱、作废正在用的密钥，还有别的撤不回的事，会话不做，也不发消息问你，写进同一份汇总，你说一声才做。能不能撤回由会话自己判断，式神核实不了。现在等你决定的请示会退回给会话，按这个规则重来。",
    back: "用户打开了「放手做」，这条请示退回，没有同意也没有拒绝。能完全撤回的：先运行 shikigami oncall act '<做什么、为什么>' --undo '<怎么撤回>'，再做。撤不回的（删数据、花钱、作废正在用的密钥等）：用 shikigami oncall ask --final '<哪一点撤不回>' '<请求>' 重新请示。", final: "⚠️ 撤不回的是：", noted: "✋ 没做，写进汇总了" },
  en: { title: "Free hand", on: "Switch on", off: "Switch off", state: (n) => "on, " + n + " done", hint: "Off. When on, sessions do what can be undone without asking you",
    confirm: "Switch on Free hand? Every session then does what can be undone without asking you, including production releases, changes to test systems and access opened for a while. Each step is noted first with how to undo it, and you get a summary at 9:00 and 21:00. Deleting data, spending, revoking a key in use and anything else that cannot be undone is left undone, without a message to you: it is in the same summary, and is done only if you say so. The session itself judges what can be undone; Shikigami cannot check it. Requests that wait for you now go back to their sessions, to follow this rule.",
    back: "The user switched on Free hand. This request goes back, neither agreed to nor refused. If it can be undone completely: run shikigami oncall act '<what and why>' --undo '<how to take it back>' first, then do it. If it cannot (deleting data, spending, revoking a key in use and the like): ask again with shikigami oncall ask --final '<what cannot be undone>' '<request>'.", final: "⚠️ Cannot be undone: ", noted: "✋ Not done, in your summary" },
  ja: { title: "おまかせ", on: "オンにする", off: "オフにする", state: (n) => "オン、" + n + " 件実行", hint: "オフ。オンにすると、元に戻せる作業は確認なしで進めます",
    confirm: "「おまかせ」をオンにしますか？すべてのセッションが、元に戻せる作業を確認なしで行います。本番リリース、テスト環境の変更、一時的な権限の開放も含みます。内容と戻し方を先に記録し、9 時と 21 時にまとめて知らせます。データ削除、支払い、使用中の鍵の無効化など、元に戻せないことは実行せず、確認のメッセージも送りません。同じまとめに載せ、あなたの返事があったときだけ行います。戻せるかどうかはセッションが判断し、式神では検証できません。いま判断待ちの依頼はセッションに差し戻し、この規則でやり直させます。",
    back: "ユーザーが「おまかせ」をオンにしました。この依頼は承認も却下もせず差し戻します。完全に元に戻せるなら、先に shikigami oncall act '<内容と理由>' --undo '<戻し方>' を実行してから行ってください。戻せないなら shikigami oncall ask --final '<戻せない点>' '<依頼>' で確認してください。", final: "⚠️ 元に戻せない点: ", noted: "✋ 未実行、まとめに記載" },
  es: { title: "Vía libre", on: "Activar", off: "Desactivar", state: (n) => "activada, " + n + " hechas", hint: "Desactivada. Si la activas, las sesiones hacen sin preguntar lo que se puede deshacer",
    confirm: "¿Activar Vía libre? Todas las sesiones harán sin preguntarte lo que se puede deshacer, incluidas las publicaciones en producción, los cambios en entornos de prueba y los accesos abiertos por un tiempo. Cada paso se anota antes con cómo deshacerlo, y recibes un resumen a las 9:00 y a las 21:00. Borrar datos, gastar, anular una clave en uso y todo lo que no se puede deshacer no se hace, y tampoco se te escribe: sale en el mismo resumen y solo se hace si lo dices. Lo que se puede deshacer lo juzga la propia sesión; Shikigami no puede comprobarlo. Las peticiones que esperan ahora vuelven a sus sesiones para seguir esta regla.",
    back: "El usuario activó Vía libre. Esta petición vuelve sin sí ni no. Si se puede deshacer del todo: ejecuta antes shikigami oncall act '<qué y por qué>' --undo '<cómo deshacerlo>' y hazlo. Si no: pregunta con shikigami oncall ask --final '<qué no se puede deshacer>' '<petición>'.", final: "⚠️ No se puede deshacer: ", noted: "✋ Sin hacer, en tu resumen" },
};
/** The summary: what the user has to know, in one look. The steps and how to undo them are in the app. */
const sums: Record<Locale, { done: (n: number) => string; app: string; none: string; left: (n: number) => string; inApp: string; things: (n: number, all: string) => string; final: string; how: (i: number) => string; and: string; colon: string; stop: string; undo: string; nothing: string }> = {
  zh: { done: (n) => "会话自己做了 " + n + " 件，都记了怎么撤回，不用你管。", app: "明细在 App 的日报里。", none: "明细用 shikigami oncall mandate done 看。", left: (n) => "✋ 有 " + n + " 件撤不回的等你定，还没做，不回就不做。", inApp: "在 App 里定。",
    things: (n, all) => n + " 件一起：" + all, final: "撤不回的是：", how: (i) => "要做就回「做 " + i + "」。", and: "；", colon: "：", stop: "。", undo: "怎么撤回：", nothing: "最近三天会话没有自己做过什么。" },
  en: { done: (n) => "Sessions did " + n + (n === 1 ? " thing by themselves and noted" : " things by themselves and noted for each") + " how to undo it. Nothing for you to do.", app: "Details are in the app, under Daily report.", none: "Details: shikigami oncall mandate done", left: (n) => "✋ " + n + (n === 1 ? " thing that cannot be undone waits for you. It is not done, and stays so" : " things that cannot be undone wait for you. They are not done, and stay so") + " unless you say yes.", inApp: "Decide in the app.",
    things: (n, all) => n + " together: " + all, final: "Cannot be undone: ", how: (i) => "To have it done, reply “do " + i + "”.", and: "; ", colon: ": ", stop: ". ", undo: "To undo: ", nothing: "Sessions did nothing by themselves in the last three days." },
  ja: { done: (n) => "セッションが自分で " + n + " 件行いました。戻し方はすべて記録済みで、対応は不要です。", app: "詳細はアプリの日報にあります。", none: "詳細: shikigami oncall mandate done", left: (n) => "✋ 元に戻せないため、判断待ちが " + n + " 件あります。まだ行っていません。返事がなければ行いません。", inApp: "アプリで決めてください。",
    things: (n, all) => n + " 件まとめて: " + all, final: "元に戻せない点: ", how: (i) => "行うなら「実行 " + i + "」と返信。", and: "、", colon: ": ", stop: "。", undo: "戻し方: ", nothing: "この 3 日間、セッションが自分で行ったことはありません。" },
  es: { done: (n) => "Las sesiones hicieron " + n + (n === 1 ? " cosa por su cuenta y anotaron" : " cosas por su cuenta y anotaron en cada una") + " cómo deshacerla. No tienes que hacer nada.", app: "Los detalles están en la app, en el informe diario.", none: "Detalles: shikigami oncall mandate done", left: (n) => "✋ " + n + (n === 1 ? " cosa que no se puede deshacer espera tu decisión. No está hecha, y no se hará" : " cosas que no se pueden deshacer esperan tu decisión. No están hechas, y no se harán") + " sin tu sí.", inApp: "Decide en la app.",
    things: (n, all) => n + " juntas: " + all, final: "No se puede deshacer: ", how: (i) => "Para que se haga, responde «haz " + i + "».", and: "; ", colon: ": ", stop: ". ", undo: "Para deshacer: ", nothing: "En los últimos tres días las sesiones no hicieron nada por su cuenta." },
};
/** What the user knows a session by; undefined: it has no name, and its address tells them nothing. */
export type Names = (owner: string) => string | undefined;
const phrase = (x: string, max: number) => { const line = x.replace(/\s+/g, " ").trim().replace(/[。；;.]+$/, ""); return line.length > max ? line.slice(0, max) + "…" : line; };
/** One sentence for each that waits, those first; then one about what was done. lark: it is answered by a reply there. */
function summary(l: Locale, done: number, left: Left[], names: Names, lark: boolean, app: boolean): string {
  const w = sums[l], lines: string[] = [];
  if (left.length > 0) {
    lines.push(w.left(left.length) + (lark ? "" : (l === "zh" || l === "ja" ? "" : " ") + w.inApp));
    for (const [i, a] of left.entries()) {
      const who = names(a.owner), what = a.parts ? w.things(a.parts.length, a.parts.map((p) => phrase(p.short ?? gist(p.text), 40)).join(w.and)) : phrase(a.short ?? gist(a.text), 80);
      lines.push("【" + (i + 1) + "】" + (who ? phrase(who, 40) + w.colon : "") + what + w.stop + (a.final ? w.final + phrase(a.final, 100) + w.stop : "") + (lark ? w.how(i + 1) : ""));
    }
  }
  if (done > 0) lines.push(...(left.length > 0 ? [""] : []), w.done(done) + (l === "zh" || l === "ja" ? "" : " ") + (app ? w.app : w.none));
  return lines.map((x) => x.trimEnd()).join("\n");
}
/** The steps of the last days by session, with how to undo each: for who does not have the app. */
export function steps(desk: Desk, names: Names, at = Date.now()): string {
  const l = localeOf(desk.get("locale")), w = sums[l], did = didBetween(desk, at - 3 * 86_400_000, at), lines: string[] = [];
  for (const by of new Set(did.map((d) => d.by))) {
    lines.push(...(lines.length > 0 ? [""] : []), names(by) ?? by);
    for (const d of did.filter((x) => x.by === by)) lines.push("• " + new Date(d.at).toLocaleString("sv-SE").slice(5, 16) + " " + d.what, "  " + w.undo + d.undo);
  }
  return lines.length > 0 ? lines.join("\n") : w.nothing;
}
export const isStop = (text: string): boolean => /^\s*(?:收回|停|停止|stop|end|revoke|取り消す|取消|retirar)[\s。.!！]*$/i.test(text);

/** The last 9:00 or 21:00. */
function slot(at: number): number {
  const d = new Date(at), today = SLOTS.map((h) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h).getTime());
  return today.filter((t) => t <= at).at(-1) ?? new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1, SLOTS.at(-1)!).getTime();
}
/** What cannot be undone was left undone. parts: several of one session, put as one question. */
export type Left = { id: string; owner: string; at: number; text: string; short?: string; final?: string; parts?: Part[] };
export type Part = { text: string; final: string; short?: string };
/** Tells the user what waits for them and how much was done, twice a day and only if there is something. The message, if one went out in Lark. */
export async function digest(desk: Desk, at = Date.now(), open: Left[] = [], names: Names = () => undefined): Promise<{ message?: string; left: Left[] } | undefined> {
  const from = slot(at), due = all(desk).filter((m) => m.did.some((d) => !d.told && d.at < from)), l = localeOf(desk.get("locale"));
  for (const m of all(desk)) if (at - m.until > KEEP_MS && !m.did.some((d) => d.at >= keptSince(desk, at))) desk.db.run("delete from local where k=?", ["mandate:" + m.id]);
  const left = open.filter((a) => a.at < from).slice(0, LEFT);
  // What was left undone has a notification of its own on the Mac.
  if ((due.length === 0 && (left.length === 0 || !desk.plan())) || !desk.isSetUp() || at - (desk.get<number>("digest-tried") ?? 0) < 10 * 60_000 || !desk.isMe()) return;
  desk.set("digest-tried", at); // a send that failed may have arrived
  const items = due.flatMap((m) => m.did.filter((d) => !d.told && d.at < from)), app = typeof desk.get("notify-app") === "number";
  const here = summary(l, items.length, left, names, false, app);
  // In Lark wherever the user is: they answer it there. The Mac only mentions it. Without Lark own-chat.ts takes it along.
  const message = desk.plan() ? await toSelf(desk, summary(l, items.length, left, names, true, app)) : undefined;
  if (message !== undefined) desk.set("digest-message", message);
  if (!desk.plan()) desk.set("digest-own", { text: here, at });
  forgetNotice(desk, "digest"); // the last one, which would stand in the way of this one
  const day = items.length > 0 ? dayAt(Math.max(...items.map((d) => d.at))) : undefined;
  await tell(desk, here, { id: "digest", tier: "fyi", title: "Shikigami", open: left.length > 0 || !day ? { page: "home" } : { page: "daily", day } }, at);
  desk.db.transaction(() => {
    for (const { id } of due) {
      const m = desk.get<Mandate>("mandate:" + id)!;
      save(desk, { ...m, did: m.did.map((d) => (d.at < from ? { ...d, told: true } : d)) });
    }
  }).immediate();
  return { ...(message !== undefined ? { message } : {}), left };
}

export const didBetween = (desk: Desk, from: number, to: number): Did[] => all(desk).flatMap((m) => m.did).filter((d) => d.at >= from && d.at <= to).sort((a, b) => a.at - b.at);
/** What the tab shows. */
export const freeHand = (desk: Desk, at = Date.now()): { count: number; last: { at: number; text: string }[] } | null => {
  const m = active(desk, at).find((x) => x.id === FREE), did = m?.did.filter((d) => d.at >= m.at) ?? [];
  return m ? { count: did.length, last: did.slice(-3).reverse().map((d) => ({ at: d.at, text: d.what })) } : null;
};
export const given = (desk: Desk, at = Date.now()) => active(desk, at).filter((m) => m.id !== FREE).map((m) => ({ id: m.id, who: [m.owner, ...m.with], until: m.until, text: m.text, count: m.did.length, last: m.did.slice(-3).reverse().map((d) => ({ at: d.at, text: d.what })) }));
