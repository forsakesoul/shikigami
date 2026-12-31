// The phone number and mail address somebody gave as their own in a chat. Found by rules on this computer, in chats that are
// read anyway: no AI is asked for it. Whose it is has to be plain; where it may be, the user is asked. Kept with the rest of
// what is noted of people, shown on this computer's page only, and told to a session only when the user asks it for one.
import type { Database } from "bun:sqlite";
import { redact } from "../../report.ts";
import type { Locale } from "../../i18n.ts";
import { messageTime } from "../../wake.ts";
import { ME } from "./card.ts";
import type { LarkMessage } from "./chat.ts";
import { clean } from "./duty.ts";
import { appOf, delicate, FORGOT, hiddenApp, keyOf, type AppName, type Met } from "./people.ts";

export const CONTACT = ["phone", "email"] as const;
export type ContactWhat = (typeof CONTACT)[number];
/** own: they said it is theirs. maybe: they sent it, and did not say whose it is. said: by the user. */
export interface Contact { key: string; name: string; what: ContactWhat; text: string; at: number; by: "own" | "maybe" | "said"; /** The chat it was in. */ where?: string; group?: true; /** What was said, without anything else that stood there. */ quote?: { mine: boolean; text: string }[]; /** Not theirs, the user says, or not wanted: the text is gone, and it is not noted again. */ no?: true }
export interface Said { at: number; /** Their key; empty for the user. */ by: string; name: string; text: string }
export interface Found { by: string; name: string; what: ContactWhat; text: string; at: number; sure: boolean; quote: { mine: boolean; text: string }[] }
type Store = { db: Database; set(key: string, value: unknown): void; get<T>(key: string): T | undefined };

const MINUTES = 10 * 60_000, KEEP = 5;
const CN = /(?<![\w+-])(?:\+?86[\s-]?)?1[3-9]\d[\s-]?\d{4}[\s-]?\d{4}(?![\d-])/g;
const JP = /(?<![\w+-])0[5789]0[\s-]?\d{4}[\s-]?\d{4}(?![\d-])/g;
const ABROAD = /(?<![\w+])\+\d{1,3}[\s-]?(?:\(\d{1,4}\)[\s-]?)?\d[\d\s-]{5,14}\d(?!\d)/g;
/** Any other row of digits is a number only where it is called one. */
const LOOSE = /(?<![\w+-])\(?\d[\d\s()-]{6,14}\d(?![\w-])/g;
const MAIL = /(?<![\w.%+-])[\w.%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}(?![\w-])/gi;
const OFFICE = /^(?:no-?reply|support|service|info|admin|help|notif\w*|sales|contact)@/i;

const PHONE = "手机|手機|电话|電話|号码|號碼|联系方式|聯絡方式|联系电话", POST = "邮箱|郵箱|邮件|郵件|e-?mail";
const OWN: Record<ContactWhat, RegExp> = {
  phone: new RegExp("(?:(?:我(?:自己)?|本人)的?(?:新|常用|备用|另一个|工作|私人|国内|日本)?的?(?:" + PHONE + ")|打我(?:手机|手機|电话|電話)|\\bmy\\s+(?:new\\s+|work\\s+|personal\\s+|private\\s+)?(?:cell|mobile|phone|number)|\\b(?:call|text|reach)\\s+me\\s+(?:at|on)|(?:私|僕|俺)の?(?:新しい)?(?:携帯|電話|番号)|\\bmi\\s+(?:nuevo\\s+)?(?:n[úu]mero|m[óo]vil|tel[ée]fono|celular))[^0-9。；;]{0,16}$", "iu"),
  email: new RegExp("(?:(?:我(?:自己)?|本人)的?(?:新|常用|备用|另一个|工作|私人)?的?(?:" + POST + ")|\\bmy\\s+(?:new\\s+|work\\s+|personal\\s+|private\\s+)?e-?mail|\\b(?:write|mail)\\s+(?:to\\s+)?me\\s+at|(?:私|僕|俺)の?(?:新しい)?メール(?:アドレス)?|\\bmi\\s+(?:nuevo\\s+)?(?:correo|e-?mail))[^@。；;]{0,16}$", "iu"),
};
const MINE = /(?:^|[\s，,。])我的(?:是|[:：])?\s*$/u;
const ASKED: Record<ContactWhat, RegExp> = {
  phone: new RegExp("(?:你的?|(?:发|發|给|給)我.{0,6})(?:" + PHONE + ")|(?:" + PHONE + ")(?:号|號)?(?:是|发|發|给|給)?(?:多少|几号|幾號|我|一下)|\\byour\\s+(?:cell|mobile|phone|number)|(?:携帯|電話番号).{0,6}(?:教え|何番)|\\btu\\s+(?:n[úu]mero|m[óo]vil|tel[ée]fono|celular)", "iu"),
  email: new RegExp("(?:你的?|(?:发|發|给|給)我.{0,6})(?:" + POST + ")|(?:" + POST + ")(?:是|发|發|给|給)?(?:多少|什么|什麼|我|一下)|\\byour\\s+e-?mail|メール(?:アドレス)?.{0,6}教え|\\btu\\s+(?:correo|e-?mail)", "iu"),
};
/** Somebody else, whose number it may be. */
const SOMEBODY = /[他她]|妈|媽|爸|老公|老婆|丈夫|妻子|儿子|兒子|女儿|女兒|孩子|同事|朋友|同学|同學|老师|老師|师傅|師傅|司机|司機|中介|房东|房東|经理|經理|老板|老闆|医生|醫生|护士|助理|秘书|秘書|阿姨|叔|哥|姐|弟|妹|彼|\b(?:his|her|their|mom|mum|dad|wife|husband|boss|colleague|friend)\b|\bsu\s/iu;
/** What is no way to reach a person, or not theirs. */
const THING = /客服|热线|熱線|快递|快遞|运单|運單|单号|單號|订单|訂單|验证码|驗證碼|校验码|取件|工号|工號|群号|卡号|卡號|账号|帳號|密码|密碼|身份证|銀行|银行|前台|物业|门店|供应商|受付|追跡|注文|認証|番号札|\b(?:support|hotline|customer|tracking|order|code|otp|password|account)\b|c[óo]digo|pedido|soporte|contrase/iu;
const NOT = /(?:不是|不要|别|別|旧|舊|以前|之前|原来|原來|停机|停機|注销|註銷|古い|\bnot\b|\bold\b|\bno es\b|\bantiguo)[^。；;]*$/iu;
/** Words of somebody else: "she said: my number is …". */
const QUOTED = /[“”"「」『』]|[说說讲講问問]\s*[:：，,]?\s*(?:我|本人)|\b(?:said|says|dijo)\b/iu;

const norm = (what: ContactWhat, raw: string): string => { if (what === "email") return raw.toLowerCase(); const d = raw.replace(/\D/g, ""), cn = /^(?:86)?(1[3-9]\d{9})$/.exec(d); return cn ? cn[1]! : (raw.trim().startsWith("+") ? "+" : "") + d; };
/** As one reads it out. */
const shown = (what: ContactWhat, raw: string): string => { const n = norm(what, raw); return what === "phone" && /^1[3-9]\d{9}$/.test(n) ? n.slice(0, 3) + " " + n.slice(3, 7) + " " + n.slice(7) : raw.trim().replace(/\s+/g, " "); };
type Hit = { what: ContactWhat; raw: string; i: number; loose?: true };
function hits(text: string): Hit[] {
  const bare = text.replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, (u) => " ".repeat(u.length)), out: Hit[] = [];
  const add = (what: ContactWhat, re: RegExp, loose?: true) => { for (const m of bare.matchAll(re)) if (!out.some((h) => m.index < h.i + h.raw.length && h.i < m.index + m[0].length)) out.push({ what, raw: m[0], i: m.index, ...(loose ? { loose } : {}) }); };
  add("email", MAIL); add("phone", CN); add("phone", JP); add("phone", ABROAD); add("phone", LOOSE, true);
  return out.filter((h) => { const n = h.raw.replace(/\D/g, "").length; return h.what === "email" ? !OFFICE.test(h.raw) : n >= 7 && n <= 15 && !/^\d{4}-\d{1,2}-\d{1,2}/.test(h.raw); });
}
/** Only the part of the sentence with the number, and that alone where anything private stands beside it. */
function quoteOf(text: string, h?: Hit): string {
  const from = h ? Math.max(...[..."\n，,。；;！!？?"].map((c) => text.lastIndexOf(c, h.i - 1))) + 1 : 0, rest = h ? text.slice(h.i + h.raw.length).search(/[\n，,。；;！!？?]/) : -1;
  const part = (h ? text.slice(from, rest < 0 ? undefined : h.i + h.raw.length + rest) : text).replace(/\s+/g, " ").trim(), beside = h ? part.replace(h.raw.replace(/\s+/g, " ").trim(), " ") : part;
  const plain = [...part].length <= 60 && !delicate(beside) && !/密码|密碼|password|contrase|パスワード/iu.test(beside) && redact(beside).text === beside && hits(beside).length === 0;
  return plain ? part : h ? shown(h.what, h.raw) : "";
}
/** What stands before it is a name: then it is that one's. */
function named(before: string, own: string): boolean {
  const left = before.replace(new RegExp(PHONE + "|" + POST + "|微信|联系|\\b(?:tel|phone|mobile|mail)\\b|[号是\\s:：，,（(]", "giu"), "");
  return left !== "" && left !== clean(own).replace(/\s/g, "") && /^(?:\p{Script=Han}{2,4}|\p{Lu}\p{L}+(?:\p{Lu}\p{L}+)?)$/u.test(left) && !/^(?:这|這|打|加|就|可|给|給|新|好|行|嗯|用|Call|Here|This)/u.test(left);
}

/** Out of the lines of one chat, whatever their order. In a group only what somebody plainly calls their own. */
export function contactsIn(lines: readonly Said[], direct: boolean): Found[] {
  const list = [...lines].sort((a, b) => a.at - b.at), out: Found[] = [], mine = new Set<string>();
  for (const [i, l] of list.entries()) {
    const found = hits(l.text);
    if (l.by === "") { for (const h of found) mine.add(norm(h.what, h.raw)); continue; }
    for (const h of found) {
      const before = l.text.slice(Math.max(0, h.i - 32), h.i).replace(/^.*[。；;\n]/su, ""), n = norm(h.what, h.raw);
      if (NOT.test(before)) continue;
      const own = !QUOTED.test(before) && !SOMEBODY.test(before.replace(/^.*?(?=我|本人|\bm[yi]\b|私|僕|俺)/iu, "")) && (OWN[h.what].test(before) || (!h.loose && MINE.test(before)));
      // The user asked for it, and this is nothing but the answer.
      const ask = direct ? list.slice(Math.max(0, i - 3), i).findLast((x) => x.by === "" && l.at - x.at <= MINUTES && ASKED[h.what].test(x.text) && !SOMEBODY.test(x.text)) : undefined;
      const answer = ask !== undefined && (l.text.slice(0, h.i) + l.text.slice(h.i + h.raw.length)).replace(/我的|这个|這個|[是号號嗯好的\s\p{P}]/gu, "") === "";
      if (!own && !answer && (!direct || h.loose || mine.has(n) || SOMEBODY.test(l.text) || THING.test(l.text) || QUOTED.test(l.text) || named(before, l.name))) continue;
      const asked = ask && quoteOf(ask.text);
      out.push({ by: l.by, name: l.name, what: h.what, text: shown(h.what, h.raw), at: l.at, sure: own || answer, quote: [...(answer && asked ? [{ mine: true, text: asked }] : []), { mine: false, text: quoteOf(l.text, h) }] });
    }
  }
  return out;
}

const slot = (k: string, what: ContactWhat, text: string) => "contact:" + k + "|" + what + "|" + Bun.hash(norm(what, text)).toString(36);
/** Notes them. Nobody who is not wanted, nothing from before all was forgotten, and nothing the user took off. */
export function noteContacts(desk: Store, app: AppName, lines: readonly Said[], chat: { name: string; direct: boolean }): void {
  if (hiddenApp(desk, app)) return;
  const since = desk.get<number | null>(FORGOT) ?? 0;
  for (const f of contactsIn(lines.filter((l) => l.at > since), chat.direct)) {
    const met = desk.get<Met | null>("met:" + f.by);
    if (met?.no || (!chat.direct && !met)) continue;
    const at = slot(f.by, f.what, f.text), old = desk.get<Contact | null>(at);
    if (old && (old.no || old.by === "said" || (old.by === "own" && !f.sure) || (f.at <= old.at && (old.by === "own") === f.sure))) continue;
    desk.set(at, { key: f.by, name: f.name, what: f.what, text: f.text, at: f.at, by: f.sure ? "own" : "maybe", where: chat.name, ...(chat.direct ? {} : { group: true as const }), quote: f.quote } satisfies Contact);
    // Whoever sends numbers all day does not fill the page with them.
    for (const x of kept(desk.db, f.by, f.what).filter((c) => c.c.by !== "said").slice(KEEP)) desk.db.run("delete from local where k=?", [x.id]);
  }
}
/** From what a chat app gave. who: with whom a direct chat is. */
export function takeContacts(desk: Store, app: AppName, messages: readonly LarkMessage[], owner: string, chat: { name: string; direct: boolean; who?: string }): void {
  noteContacts(desk, app, messages.flatMap((m): Said[] => {
    const at = messageTime(m), id = m.sender?.id;
    if (at === null || !id || m.deleted || m.msg_type !== "text" || !m.content?.trim() || !["user", undefined].includes(m.sender?.sender_type)) return [];
    return [{ at, by: id === owner || id === ME ? "" : chat.who ?? keyOf(app, id), name: chat.who ? chat.name : m.sender?.name?.trim() || chat.name, text: m.content }];
  }), chat);
}
const all = (db: Database): { id: string; c: Contact }[] => (db.query("select k,v from local where k glob 'contact:*' and v!='null'").all() as { k: string; v: string }[]).map((r) => ({ id: r.k, c: JSON.parse(r.v) as Contact }));
const rank = (c: Contact) => (c.by === "maybe" ? 1 : 0);
const newest = (a: { c: Contact }, b: { c: Contact }) => rank(a.c) - rank(b.c) || b.c.at - a.c.at;
const kept = (db: Database, k: string, what: ContactWhat) => all(db).filter(({ c }) => !c.no && c.key === k && c.what === what).sort(newest);

export interface ContactShown { id: string; what: ContactWhat; text: string; sure: boolean; by: Contact["by"]; app: AppName; at: string; where?: string; group?: true; quote?: Contact["quote"]; /** Another one was given later. */ old?: true }
/** By account. What two people call their own is sure of neither; same: whether two accounts are one person's. */
export function contactsOf(db: Database, same: (a: string, b: string) => boolean = () => false): (keys: readonly string[]) => ContactShown[] {
  const list = all(db).filter(({ c }) => !c.no), by = new Map<string, Set<string>>(), of = Map.groupBy(list, ({ c }) => c.key);
  for (const { c } of list) if (c.by !== "maybe") { const n = c.what + norm(c.what, c.text); by.set(n, (by.get(n) ?? new Set()).add(c.key)); }
  const shared = (c: Contact) => c.by === "own" && [...(by.get(c.what + norm(c.what, c.text)) ?? [])].some((k) => k !== c.key && !same(k, c.key));
  return (keys) => CONTACT.flatMap((what) => {
    const seen = new Set<string>(), mine = keys.flatMap((k) => of.get(k) ?? []).filter(({ c }) => c.what === what).map((x) => (shared(x.c) ? { id: x.id, c: { ...x.c, by: "maybe" as const } } : x)).sort(newest).filter(({ c }) => { const n = norm(what, c.text); return !seen.has(n) && seen.add(n); });
    let maybes = 0, first = true;
    return mine.flatMap(({ id, c }) => {
      const sure = c.by !== "maybe", old = sure && !first;
      if (sure) first = false; else if (++maybes > 2) return [];
      return [{ id, what, text: c.text, sure, by: c.by, app: appOf(c.key), at: new Date(c.at).toISOString(), ...(c.where ? { where: c.where } : {}), ...(c.group ? { group: true as const } : {}), ...(c.quote?.length ? { quote: c.quote } : {}), ...(old ? { old: true as const } : {}) }];
    });
  });
}
/** The user's word: as it stands it is theirs, without text it goes and stays away, and anything else takes its place. */
export function setContact(desk: Store, id: string, text: string, now = Date.now()): void {
  const old = id.startsWith("contact:") ? desk.get<Contact | null>(id) : undefined;
  if (!old || old.no) throw Error("No such number");
  if (text !== "" && norm(old.what, text) === norm(old.what, old.text)) return desk.set(id, { ...old, by: "said" } satisfies Contact);
  if (text !== "") addContact(desk, old.key, old.name, old.what, text, now);
  desk.set(id, { key: old.key, name: "", what: old.what, text: "", at: now, by: old.by, no: true } satisfies Contact);
}
export function addContact(desk: Store, k: string, name: string, what: ContactWhat, value: string, now = Date.now()): void {
  const text = value.trim(), h = hits(text).find((x) => x.what === what);
  if (!h || h.raw.trim() !== text) throw Error(what === "phone" ? "Not a phone number" : "Not a mail address");
  desk.set(slot(k, what, text), { key: k, name, what, text: shown(what, text), at: now, by: "said" } satisfies Contact);
}

const words: Record<Locale, Record<ContactWhat, string> & { own: (d: string, app: string) => string; said: string; maybe: string; old: string }> = {
  zh: { phone: "手机", email: "邮箱", own: (d, a) => "本人 " + d + " 在" + a + "里说的", said: "用户说的", maybe: "可能是，没说是谁的，先跟用户确认", old: "以前的" },
  en: { phone: "Phone", email: "Mail", own: (d, a) => "they said so on " + a + ", " + d, said: "from the user", maybe: "maybe: they sent it without saying whose it is, so check with the user", old: "an earlier one" },
  ja: { phone: "電話", email: "メール", own: (d, a) => "本人が " + d + " に" + a + "で伝えたもの", said: "ユーザーの記録", maybe: "未確認。誰のものか書かれていないため、ユーザーに確認", old: "以前のもの" },
  es: { phone: "Teléfono", email: "Correo", own: (d, a) => "lo dijo en " + a + ", " + d, said: "lo dijo el usuario", maybe: "quizá: lo envió sin decir de quién es, confírmalo con el usuario", old: "uno anterior" },
};
export const contactText = (c: ContactShown, lang: Locale, app: (a: AppName) => string): string => { const w = words[lang]; return w[c.what] + (lang === "zh" || lang === "ja" ? "：" : ": ") + c.text + " (" + [c.old ? w.old : "", c.by === "said" ? w.said : c.sure ? w.own(c.at.slice(0, 10), app(c.app)) : w.maybe].filter(Boolean).join(", ") + ")"; };
